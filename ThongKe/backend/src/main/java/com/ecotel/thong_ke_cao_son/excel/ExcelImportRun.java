package com.ecotel.thong_ke_cao_son.excel;

import com.ecotel.thong_ke_cao_son.dto.response.ExcelImportResultResponse;
import com.ecotel.thong_ke_cao_son.excel.ExcelImportSupport.Line;
import jakarta.persistence.EntityManager;
import org.springframework.dao.DataIntegrityViolationException;
import org.springframework.transaction.PlatformTransactionManager;
import org.springframework.transaction.support.TransactionTemplate;

import java.util.*;
import java.util.function.Consumer;
import java.util.function.Function;
import java.util.stream.Collectors;

/** Một lượt nhập Excel (dùng chung VT + KT): mỗi phiếu một giao dịch, đếm kết quả, gom dòng lỗi. */
final class ExcelImportRun {

    /** Việc của một phiếu: trả {thêm, cập nhật, bỏ qua}; {@code currentLine} = dòng đang xử lý (để báo lỗi đúng dòng). */
    interface Work {
        int[] run(int[] currentLine);
    }

    private final TransactionTemplate tx;
    private final EntityManager entityManager;
    private final List<String> errors = new ArrayList<>();
    private int reports, added, updated, skipped, errorRows, deleted;
    private String deleteNote;

    ExcelImportRun(PlatformTransactionManager transactionManager, EntityManager entityManager) {
        this.tx = new TransactionTemplate(transactionManager);
        this.entityManager = entityManager;
    }

    void report(List<Line> group, String notDone, Work work) {
        int[] current = {group.get(0).number()};
        try {
            int[] counts = tx.execute(status -> work.run(current));
            added += counts[0];
            updated += counts[1];
            skipped += counts[2];
            reports++;
        } catch (RuntimeException e) {
            String reason = e instanceof DataIntegrityViolationException
                    ? "trùng với một chuyến khác đã có trong cùng phiếu" : e.getMessage();
            fail(group.size(), "Dòng " + current[0] + ": " + reason
                    + (group.size() > 1 ? " (cả " + group.size() + " dòng của phiếu " + notDone + ")" : ""));
        } finally {
            // máy chủ giữ bộ nhớ phiên suốt yêu cầu (open-in-view): dọn sau MỖI phiếu để phiếu lỗi (đã huỷ giao dịch) không bị
            // ghi lẫn ở lần lưu sau, và file lớn không chậm dần
            entityManager.clear();
        }
    }

    /** Xoá các chuyến đã bị bỏ dòng, MỘT giao dịch. File còn dòng lỗi thì không xoá gì (dòng lỗi có thể là dòng thay thế). */
    void delete(List<Long> ids, Consumer<List<Long>> delete) {
        if (ids.isEmpty()) return;
        if (errorRows > 0) {
            deleteNote = "Chưa xoá chuyến nào vì file còn dòng lỗi — sửa rồi tải lên lại để xoá " + ids.size() + " chuyến đã bỏ dòng.";
            return;
        }
        try {
            tx.executeWithoutResult(status -> delete.accept(ids));
            deleted = ids.size();
        } catch (RuntimeException e) {
            deleteNote = "Chưa xoá chuyến nào: " + e.getMessage();
        } finally {
            entityManager.clear();
        }
    }

    /** Chế độ HỎI: chưa ghi gì, trả các chuyến sẽ bị xoá ({@code blocked} khác null = người này không xoá được). */
    static ExcelImportResultResponse askFirst(int totalRows, int count, List<String> descriptions, String blocked) {
        return ExcelImportResultResponse.builder()
                .totalRows(totalRows)
                .pendingDeleteCount(count)
                .pendingDeletes(descriptions)
                .deleteNote(blocked)
                .errors(List.of())
                .build();
    }

    private void fail(int rows, String message) {
        errorRows += rows;
        errors.add(message);
    }

    /**
     * Gom các dòng có Mã chuyến theo phiếu đang chứa chuyến. Mã lặp trong file / mã sai / chuyến không còn → báo lỗi, không đụng gì.
     */
    Collection<List<Line>> byCurrentReport(List<Line> coded, Function<Long, Optional<Long>> reportIdOfTrip) {
        Map<Long, List<Line>> byCode = new LinkedHashMap<>();
        for (Line line : coded) {
            try {
                byCode.computeIfAbsent(ExcelImportSupport.tripCode(line), k -> new ArrayList<>()).add(line);
            } catch (IllegalArgumentException e) {
                fail(1, "Dòng " + line.number() + ": " + e.getMessage());
            }
        }
        Map<Long, List<Line>> byReport = new LinkedHashMap<>();
        byCode.forEach((code, lines) -> {
            if (lines.size() > 1) {
                fail(lines.size(), "Dòng " + lines.stream().map(l -> String.valueOf(l.number())).collect(Collectors.joining(", "))
                        + ": cùng Mã chuyến " + code + " — để trống ô mã ở dòng muốn thêm thành chuyến mới");
                return;
            }
            Optional<Long> reportId = tx.execute(status -> reportIdOfTrip.apply(code));
            if (reportId.isEmpty()) {
                fail(1, "Dòng " + lines.get(0).number() + ": Mã chuyến " + code
                        + " không còn trong hệ thống (đã xoá hoặc phiếu đã sửa sau khi tải file) — tải lại file mới");
                return;
            }
            byReport.computeIfAbsent(reportId.get(), k -> new ArrayList<>()).add(lines.get(0));
        });
        entityManager.clear();
        return byReport.values();
    }

    /** Mọi mã chuyến có trong file — các chuyến này đã "có dòng riêng", không dùng để so trùng cho dòng mới. */
    static Set<Long> codesOf(List<Line> coded) {
        Set<Long> codes = new HashSet<>();
        for (Line line : coded) {
            String raw = line.get(ExcelImportSupport.TRIP_CODE);
            if (raw.matches("\\d{1,18}")) codes.add(Long.parseLong(raw));
        }
        return codes;
    }

    /** Nhiều dòng của cùng một phiếu đích không được sửa một ô nhiên liệu thành hai số khác nhau. */
    static void sameFuel(Map<String, Double> seen, String target, String label, Double value) {
        if (value == null) return;
        Double previous = seen.put(target + "|" + label, value);
        if (previous != null && !ExcelImportSupport.same(previous, value)) {
            throw new IllegalArgumentException(label + " của cùng một phiếu bị sửa thành hai số khác nhau");
        }
    }

    ExcelImportResultResponse result(int totalRows) {
        return ExcelImportResultResponse.builder()
                .totalRows(totalRows)
                .successReportCount(reports)
                .addedTripCount(added)
                .updatedTripCount(updated)
                .skippedTripCount(skipped)
                .errorRowCount(errorRows)
                .deletedTripCount(deleted)
                .deleteNote(deleteNote)
                .pendingDeletes(List.of())
                .errors(errors)
                .build();
    }
}
