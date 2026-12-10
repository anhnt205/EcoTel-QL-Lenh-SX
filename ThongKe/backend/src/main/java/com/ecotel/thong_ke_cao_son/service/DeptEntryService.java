package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeptEntryRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.DeptEntryResponse;
import com.ecotel.thong_ke_cao_son.dto.response.DeptQuickProductionResponse;
import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.DeptEntry;
import com.ecotel.thong_ke_cao_son.model.Shift;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryGridRepository;
import com.ecotel.thong_ke_cao_son.repository.DeptEntryRepository;
import com.ecotel.thong_ke_cao_son.repository.ShiftRepository;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryGridSql;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryText;
import com.ecotel.thong_ke_cao_son.service.deptentry.DeptEntryValidator;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine;
import com.ecotel.thong_ke_cao_son.service.grid.GridEngine.Request;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.*;

/**
 * Nhập liệu phân xưởng — Sàng tuyển tiêu thụ / Khoan / Cơ khí cầu đường (2026-12-09): MỘT bảng {@code dept_entries}, dữ liệu từng
 * trường trong cột JSON. Đọc bảng = PHÂN TRANG / LỌC / SẮP TẠI MÁY CHỦ bằng SQL (không tải cả khoảng ngày), cùng hình dạng trả về
 * {@link GridEngine.Page} như {@code /transport-reports/grid/trips} để giao diện dùng chung {@code useServerGrid}.
 *
 * <p>KHÔNG phát sự kiện realtime: tín hiệu hiện có ({@link ReconciliationEventPublisher}) là của Đối chiếu — phát ra sẽ làm mọi màn
 * Đối chiếu đang mở tải lại và kích lượt tự duyệt quét toàn bộ, trong khi dữ liệu phân xưởng không đi vào Đối chiếu. Giao diện tự tải
 * lại sau khi lưu / xoá.
 */
@Service
@RequiredArgsConstructor
public class DeptEntryService {

    private final DeptEntryRepository repository;
    private final DeptEntryGridRepository gridRepository;
    private final ShiftRepository shiftRepository;
    private final TripOwnership tripOwnership;

    // ═════════════════════════════ đọc (bảng) ═════════════════════════════

    @Transactional(readOnly = true)
    public GridEngine.Page grid(DeptEntryKind kind, Request r) {
        long total = gridRepository.count(kind, r);
        long offset = (long) r.pageOr0() * r.sizeOrDefault();
        List<GridEngine.RowOut> rows = new ArrayList<>();
        List<Object> reports = new ArrayList<>();
        if (offset < total) {
            for (DeptEntryGridRepository.RawRow raw : gridRepository.page(kind, r)) {
                Map<String, Object> data = DeptEntryText.parseData(raw.dataJson());
                Map<String, String> cells = DeptEntryText.cells(raw.reportDate(), raw.shiftName(), raw.note(), data);
                cells.put("enteredBy", raw.createdByName() == null ? "" : raw.createdByName()); // Người nhập chuyến (2026-12-11)
                rows.add(new GridEngine.RowOut("e_" + raw.id(), raw.id(), null, true, cells));
                reports.add(DeptEntryResponse.builder().id(raw.id()).kind(kind.name()).reportDate(raw.reportDate())
                        .shiftId(raw.shiftId()).shiftName(raw.shiftName()).note(raw.note()).data(data)
                        .createdAt(raw.createdAt()).updatedAt(raw.updatedAt()).createdByName(raw.createdByName()).build());
            }
        }
        return new GridEngine.Page(rows, reports, total, r.pageOr0(), r.sizeOrDefault());
    }

    /** Số dòng tối đa của tab Sản lượng một lần (93 ngày × số dòng nhập/ngày) — quá thì bắt thu hẹp khoảng ngày thay vì tải chậm. */
    static final int MAX_QUICK_ROWS = 50_000;

    /** Tab "Sản lượng" của Sàng tuyển tiêu thụ: mỗi dòng nhập = một dòng số liệu (giao diện lọc / gom / cộng). Khoảng ngày tối đa {@link DateRangeGuard#MAX_LIST_DAYS}. */
    @Transactional(readOnly = true)
    public DeptQuickProductionResponse quickProduction(DeptEntryKind kind, java.time.LocalDate from, java.time.LocalDate to) {
        DateRangeGuard.requireOrdered(from, to);
        List<DeptEntryGridRepository.QuickRaw> raws = gridRepository.quickRows(kind, from, to, MAX_QUICK_ROWS + 1);
        if (raws.size() > MAX_QUICK_ROWS) {
            throw new BadRequestException("Có hơn " + MAX_QUICK_ROWS + " dòng trong khoảng ngày này — thu hẹp Từ ngày / Đến ngày.");
        }
        List<DeptQuickProductionResponse.Row> rows = new ArrayList<>(raws.size());
        for (DeptEntryGridRepository.QuickRaw raw : raws) rows.add(toQuickRow(raw));
        return new DeptQuickProductionResponse(rows, List.of(), 0);
    }

    static DeptQuickProductionResponse.Row toQuickRow(DeptEntryGridRepository.QuickRaw raw) {
        Map<String, Object> d = DeptEntryText.parseData(raw.dataJson());
        return new DeptQuickProductionResponse.Row(raw.id(), raw.reportDate(), raw.shiftName() == null ? null : String.valueOf(raw.shiftName()),
                text(d, "entryType"), text(d, "excavator"), text(d, "excavatorDept"), text(d, "vehicleDept"), text(d, "vehicleNo"),
                text(d, "vehicleType"), text(d, "excavationArea"), text(d, "cargoType"), text(d, "fromPoint"), text(d, "toPoint"),
                number(d, "tripCount"), number(d, "totalM3"), number(d, "totalTonQa"), number(d, "tonTt"));
    }

    private static String text(Map<String, Object> d, String key) {
        Object v = d == null ? null : d.get(key);
        return v == null || String.valueOf(v).isBlank() ? null : String.valueOf(v).trim();
    }

    private static java.math.BigDecimal number(Map<String, Object> d, String key) {
        String t = text(d, key);
        if (t == null) return null;
        try {
            return new java.math.BigDecimal(t.replace(',', '.'));
        } catch (NumberFormatException e) {
            return null;
        }
    }

    @Transactional(readOnly = true)
    public GridEngine.Values values(DeptEntryKind kind, Request r) {
        List<String> distinct = new ArrayList<>(gridRepository.values(kind, r, r.column()));
        boolean truncated = distinct.size() > DeptEntryGridSql.MAX_VALUES;
        List<String> list = new ArrayList<>(truncated ? distinct.subList(0, DeptEntryGridSql.MAX_VALUES) : distinct);
        list.sort(GridEngine::naturalCompare);
        return new GridEngine.Values(list, truncated);
    }

    @Transactional(readOnly = true)
    public DeptEntryResponse get(DeptEntryKind kind, Long id) {
        return toResponse(find(kind, id));
    }

    // ═════════════════════════════ ghi ═════════════════════════════

    /** Nhiều dòng MỘT giao dịch (một lần lưu = một giao dịch, không N yêu cầu). */
    @Transactional
    public List<DeptEntryResponse> bulkCreate(DeptEntryKind kind, List<DeptEntryRequest> requests) {
        if (requests == null || requests.isEmpty()) throw new BadRequestException("Danh sách dòng không được rỗng");
        if (requests.size() > DeptEntryValidator.MAX_BULK) {
            throw new BadRequestException("Mỗi lần lưu tối đa " + DeptEntryValidator.MAX_BULK + " dòng");
        }
        Map<Long, Shift> shifts = loadShifts(requests);
        User me = tripOwnership.currentUser();
        Long creatorId = me == null ? null : me.getId();
        String creatorName = creatorName(me);
        List<DeptEntry> entities = new ArrayList<>(requests.size());
        for (DeptEntryRequest req : requests) {
            if (req == null) throw new BadRequestException("Dòng không hợp lệ");
            DeptEntry e = new DeptEntry();
            e.setKind(kind);
            apply(e, req, shifts);
            e.setCreatedById(creatorId);
            e.setCreatedByName(creatorName);
            entities.add(e);
        }
        repository.saveAll(entities);
        repository.flush();
        return entities.stream().map(this::toResponse).toList();
    }

    @Transactional
    public DeptEntryResponse update(DeptEntryKind kind, Long id, DeptEntryRequest req) {
        if (req == null) throw new BadRequestException("Thiếu dữ liệu");
        DeptEntry e = find(kind, id);
        apply(e, req, loadShifts(List.of(req)));
        repository.flush();
        return toResponse(e);
    }

    /** Xoá THẬT (bảng nhập liệu giao dịch, không có dữ liệu dẫn xuất); id của loại khác hoặc không tồn tại bị bỏ qua. */
    @Transactional
    public BulkDeleteResponse bulkDelete(DeptEntryKind kind, List<Long> ids) {
        if (ids == null || ids.isEmpty()) throw new BadRequestException("Danh sách ID không được rỗng");
        if (ids.size() > DeptEntryValidator.MAX_DELETE_IDS) {
            throw new BadRequestException("Mỗi lần xoá tối đa " + DeptEntryValidator.MAX_DELETE_IDS + " dòng");
        }
        Set<Long> distinct = new LinkedHashSet<>();
        for (Long id : ids) if (id != null) distinct.add(id);
        if (distinct.isEmpty()) throw new BadRequestException("Danh sách ID không được rỗng");
        int deleted = repository.deleteByKindAndIds(kind, distinct);
        return BulkDeleteResponse.builder().requestedCount(distinct.size()).deletedCount(deleted).build();
    }

    // ═════════════════════════════ nội bộ ═════════════════════════════

    private DeptEntry find(DeptEntryKind kind, Long id) {
        return repository.findByIdAndKind(id, kind)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dòng nhập liệu #" + id));
    }

    private Map<Long, Shift> loadShifts(List<DeptEntryRequest> requests) {
        Set<Long> ids = new HashSet<>();
        for (DeptEntryRequest r : requests) if (r != null && r.getShiftId() != null) ids.add(r.getShiftId());
        Map<Long, Shift> out = new HashMap<>();
        if (!ids.isEmpty()) shiftRepository.findAllById(ids).forEach(s -> out.put(s.getId(), s));
        return out;
    }

    /** Kiểm tra + ghi các trường người dùng được sửa (ngày, ca, ghi chú, data) lên entity. */
    private void apply(DeptEntry e, DeptEntryRequest req, Map<Long, Shift> shifts) {
        DeptEntryValidator.requireDate(req.getReportDate());
        Shift shift = null;
        if (req.getShiftId() != null) {
            shift = shifts.get(req.getShiftId());
            if (shift == null) throw new BadRequestException("Ca không tồn tại: " + req.getShiftId());
        }
        e.setReportDate(req.getReportDate());
        e.setShift(shift);
        e.setNote(DeptEntryValidator.cleanNote(req.getNote()));
        e.setData(DeptEntryValidator.cleanData(req.getData()));
    }

    private DeptEntryResponse toResponse(DeptEntry e) {
        Shift s = e.getShift();
        return DeptEntryResponse.builder().id(e.getId()).kind(e.getKind().name()).reportDate(e.getReportDate())
                .shiftId(s == null ? null : s.getId()).shiftName(s == null ? null : s.getName()).note(e.getNote())
                .data(DeptEntryText.normalize(e.getData())).createdAt(e.getCreatedAt()).updatedAt(e.getUpdatedAt())
                .createdByName(e.getCreatedByName()).build();
    }

    /** Nhãn người nhập: "thẻ lương - Tên" (như chuyến Vận tải); không tra được tài khoản Thống kê thì dùng tên trong token. */
    static String creatorName(User me) {
        String label = TripOwnership.label(me);
        if (label != null && !label.isBlank()) return label;
        AppUserDetails u = SecurityUtils.currentUser();
        if (u == null) return null;
        return u.getFullName() != null && !u.getFullName().isBlank() ? u.getFullName() : u.getUsername();
    }
}
