package com.ecotel.thong_ke_cao_son.service.grid;

import java.text.Collator;
import java.time.LocalDate;
import java.util.*;

/**
 * PHÂN TRANG / LỌC / SẮP / GIÁ TRỊ LỌC ⋮ TẠI MÁY CHỦ cho bảng Nhập liệu (2026-12-08, chủ dự án: "Đổi như bảng lệnh. Đảm bảo luôn
 * nhanh" → "Làm ngay"). Mẫu: bảng Lệnh sản xuất (`GET /orders` + `/orders/column-values`). Trình duyệt chỉ nhận đúng trang đang
 * xem (15 dòng mặc định) thay vì cả tháng.
 *
 * <p>Mỗi dòng mang sẵn CHỮ HIỂN THỊ của từng cột ({@link Row#cells}) do máy chủ tính MỘT nơi (xem {@code TripGridText}) — giao diện
 * hiện đúng chữ đó, nên chữ hiển thị = chữ lọc = chữ tìm kiếm, không lệch nhau.
 */
public final class GridEngine {

    private GridEngine() {
    }

    /** Một dòng bảng: chữ từng cột + khoá sắp xếp mặc định + chuỗi tìm kiếm. */
    public record Row(String id, Long reportId, Long tripId, int dayKey, int shiftKey, long entryKey,
                      Map<String, String> cells, String search, Long creatorId) {
    }

    /** Thân yêu cầu (POST, vì bộ lọc có thể dài). */
    public record Request(LocalDate fromDate, LocalDate toDate,
                          List<Long> shiftIds, List<Long> deviceIds,
                          List<Long> receivingLocationIds, List<String> excavationFloors,
                          String q, Map<String, List<String>> filters,
                          String sortCol, Boolean sortDesc, Boolean pageFiltered,
                          Integer page, Integer size, String column) {
        public int pageOr0() {
            return page == null || page < 0 ? 0 : page;
        }

        public int sizeOrDefault() {
            return size == null || size <= 0 ? 15 : Math.min(size, MAX_PAGE_SIZE);
        }
    }

    /** Dòng trả về: chỉ các trường giao diện cần + chữ các cột. */
    public record RowOut(String id, Long reportId, Long tripId, boolean canModify, Map<String, String> cells) {
    }

    /** Một trang: dòng + phiếu gốc của các dòng (để mở Sửa) + tổng số dòng sau lọc. */
    public record Page(List<RowOut> rows, List<Object> reports, long total, int page, int size) {
    }

    public record Values(List<String> values, boolean truncated) {
    }

    public static final int MAX_PAGE_SIZE = 500;
    public static final int MAX_VALUES = 2000;

    /** Thứ tự chưa lọc của bảng chuyến: ngày mới nhất trước, trong ngày theo thứ tự nhập (sortTripsDayDescEntryAsc). */
    public static final Comparator<Row> TRIPS_DEFAULT = Comparator.comparingInt(Row::dayKey).reversed()
            .thenComparingLong(Row::entryKey);
    /** Thứ tự chưa lọc của bảng nhiên liệu: ngày mới nhất, Ca 1→3, thứ tự nhập (sortFuelDayDescShiftAsc). */
    public static final Comparator<Row> FUEL_DEFAULT = Comparator.comparingInt(Row::dayKey).reversed()
            .thenComparingInt(Row::shiftKey).thenComparingLong(Row::entryKey);
    /** Đang lọc: sớm → muộn (sortDayShiftAsc). */
    public static final Comparator<Row> FILTERED = Comparator.comparingInt(Row::dayKey)
            .thenComparingInt(Row::shiftKey).thenComparingLong(Row::entryKey);

    public static boolean isFiltered(Request r) {
        return Boolean.TRUE.equals(r.pageFiltered()) || (r.q() != null && !r.q().isBlank())
                || (r.filters() != null && r.filters().values().stream().anyMatch(v -> v != null));
    }

    /** Lọc theo từ khoá + lọc ⋮ từng cột (bỏ qua bộ lọc của cột {@code exceptCol} — dùng khi lấy danh sách giá trị của cột đó). */
    public static List<Row> filter(List<Row> rows, String q, Map<String, List<String>> filters, String exceptCol) {
        String kw = q == null ? "" : q.trim().toLowerCase(Locale.ROOT);
        List<Map.Entry<String, Set<String>>> sets = new ArrayList<>();
        if (filters != null) {
            filters.forEach((col, vals) -> {
                if (vals != null && !col.equals(exceptCol)) sets.add(Map.entry(col, new HashSet<>(vals)));
            });
        }
        if (kw.isEmpty() && sets.isEmpty()) return rows;
        List<Row> out = new ArrayList<>();
        for (Row r : rows) {
            if (!kw.isEmpty() && !r.search().contains(kw)) continue;
            boolean ok = true;
            for (Map.Entry<String, Set<String>> s : sets) {
                if (!s.getValue().contains(r.cells().getOrDefault(s.getKey(), ""))) {
                    ok = false;
                    break;
                }
            }
            if (ok) out.add(r);
        }
        return out;
    }

    /** Thứ tự: mặc định / đang lọc, rồi (nếu bấm tiêu đề cột) sắp ổn định theo chữ của cột đó, số so theo số. */
    public static List<Row> order(List<Row> rows, Request r, Comparator<Row> unfiltered) {
        List<Row> out = new ArrayList<>(rows);
        out.sort(isFiltered(r) ? FILTERED : unfiltered);
        if (r.sortCol() != null && !r.sortCol().isBlank()) {
            Comparator<Row> byCol = (a, b) -> naturalCompare(a.cells().getOrDefault(r.sortCol(), ""), b.cells().getOrDefault(r.sortCol(), ""));
            out.sort(Boolean.TRUE.equals(r.sortDesc()) ? byCol.reversed() : byCol);
        }
        return out;
    }

    public static List<Row> slice(List<Row> rows, Request r) {
        int size = r.sizeOrDefault();
        int from = Math.min(r.pageOr0() * size, rows.size());
        return rows.subList(from, Math.min(from + size, rows.size()));
    }

    /** Giá trị cho hộp lọc ⋮ của cột: theo mọi bộ lọc KHÁC đang áp (như Excel), không trùng, xếp kiểu tiếng Việt + số. */
    public static Values values(List<Row> rows, Request r, String col) {
        Set<String> set = new HashSet<>();
        for (Row row : filter(rows, r.q(), r.filters(), col)) set.add(row.cells().getOrDefault(col, ""));
        List<String> list = new ArrayList<>(set);
        list.sort(GridEngine::naturalCompare);
        boolean truncated = list.size() > MAX_VALUES;
        return new Values(truncated ? list.subList(0, MAX_VALUES) : list, truncated);
    }

    private static final Collator VI = Collator.getInstance(Locale.forLanguageTag("vi"));

    static {
        VI.setStrength(Collator.SECONDARY);
    }

    /** So chữ kiểu tiếng Việt, đoạn số so theo GIÁ TRỊ ("2" &lt; "10"; "1.234,5" theo số) — giống compareViNumeric ở giao diện. */
    public static int naturalCompare(String a, String b) {
        Double na = asNumber(a), nb = asNumber(b);
        if (na != null && nb != null) return Double.compare(na, nb);
        int i = 0, j = 0;
        while (i < a.length() && j < b.length()) {
            char ca = a.charAt(i), cb = b.charAt(j);
            if (Character.isDigit(ca) && Character.isDigit(cb)) {
                int si = i, sj = j;
                while (i < a.length() && Character.isDigit(a.charAt(i))) i++;
                while (j < b.length() && Character.isDigit(b.charAt(j))) j++;
                int c = new java.math.BigInteger(a.substring(si, i)).compareTo(new java.math.BigInteger(b.substring(sj, j)));
                if (c != 0) return c;
            } else {
                int si = i, sj = j;
                while (i < a.length() && !Character.isDigit(a.charAt(i))) i++;
                while (j < b.length() && !Character.isDigit(b.charAt(j))) j++;
                int c = VI.compare(a.substring(si, i), b.substring(sj, j));
                if (c != 0) return c;
            }
        }
        return Integer.compare(a.length() - i, b.length() - j);
    }

    /** "1.234,5" (kiểu vi-VN) / "12" → số; chữ thường → null. */
    static Double asNumber(String s) {
        if (s == null || s.isBlank()) return null;
        String t = s.trim();
        if (!t.matches("-?\\d{1,3}(\\.\\d{3})*(,\\d+)?|-?\\d+(,\\d+)?")) return null;
        return Double.valueOf(t.replace(".", "").replace(",", "."));
    }
}
