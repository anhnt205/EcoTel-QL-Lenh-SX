package com.ecotel.thong_ke_cao_son.service.grid;

import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportTripResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;

import java.math.BigDecimal;
import java.math.RoundingMode;
import java.text.DecimalFormat;
import java.text.DecimalFormatSymbols;
import java.time.LocalDate;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * CHỮ HIỂN THỊ từng cột của bảng Nhập liệu Vận tải / Khai thác — chép ĐÚNG quy tắc ở giao diện (2026-12-08, chuyển phân trang /
 * lọc về máy chủ): `transportTripsColumns.tsx`, `transportFuelColumns.tsx`, `miningTripsColumns.tsx` + phần ghép dòng ở
 * `TransportEntryPage` / `MiningEntryPage`. Khoá cột (id) giữ nguyên như giao diện. Đổi quy tắc hiển thị → sửa Ở ĐÂY.
 */
public final class TripGridText {

    private TripGridText() {
    }

    public static final String LOAD_FULL = "Đủ tải";
    public static final String LOAD_RODA = "Roda(2/3T)";

    // ── định dạng số kiểu vi-VN: 1.234,5 (giống Number.toLocaleString("vi-VN", { maximumFractionDigits })) ──
    private static final DecimalFormatSymbols VI_SYMBOLS = new DecimalFormatSymbols();

    static {
        VI_SYMBOLS.setGroupingSeparator('.');
        VI_SYMBOLS.setDecimalSeparator(',');
        VI_SYMBOLS.setMinusSign('-');
    }

    public static String num(Number v, int digits) {
        if (v == null) return "";
        DecimalFormat f = new DecimalFormat("#,##0" + (digits > 0 ? "." + "#".repeat(digits) : ""), VI_SYMBOLS);
        f.setRoundingMode(RoundingMode.HALF_UP);
        String s = f.format(v instanceof BigDecimal b ? b : new BigDecimal(v.toString()));
        return "-0".equals(s) ? "0" : s;
    }

    public static String num(Number v) {
        return num(v, 3);
    }

    static String str(Object v) {
        return v == null ? "" : String.valueOf(v);
    }

    /** a || b || … kiểu JS: lấy chuỗi KHÁC RỖNG đầu tiên. */
    static String or(String... vs) {
        for (String v : vs) if (v != null && !v.isEmpty()) return v;
        return "";
    }

    public static String enteredBy(String salaryCode, String fullName) {
        String code = salaryCode == null ? "" : salaryCode.trim();
        String name = fullName == null ? "" : fullName.trim();
        return !code.isEmpty() && !name.isEmpty() ? code + " - " + name : or(code, name);
    }

    static String yesNo(Boolean b) {
        return Boolean.TRUE.equals(b) ? "Có" : "Không";
    }

    public static int dayKey(LocalDate d) {
        return d == null ? 0 : d.getYear() * 10000 + d.getMonthValue() * 100 + d.getDayOfMonth();
    }

    /** Số ca trong chữ ("Ca 2" → 2); không có số → 99 (giống shiftKeyOf ở giao diện). */
    public static int shiftKey(String shift) {
        String digits = shift == null ? "" : shift.replaceAll("\\D+", " ").trim();
        if (digits.isEmpty()) return 99;
        try {
            return Integer.parseInt(digits.split(" ")[0]);
        } catch (NumberFormatException e) {
            return 99;
        }
    }

    private static void ymd(Map<String, String> c, LocalDate d) {
        c.put("year", d == null ? "" : String.valueOf(d.getYear()));
        c.put("month", d == null ? "" : String.valueOf(d.getMonthValue()));
        c.put("day", d == null ? "" : String.valueOf(d.getDayOfMonth()));
    }

    // ═════════════════════════════ VẬN TẢI ═════════════════════════════

    /** Ca ở bảng Vận tải: "Ca 1" → "1". */
    public static String transportShift(TransportReportResponse r) {
        String raw = r.getShiftName() != null && r.getShiftName() != 0 ? String.valueOf(r.getShiftName())
                : r.getShiftId() != null && r.getShiftId() != 0 ? String.valueOf(r.getShiftId()) : "";
        return raw.replaceFirst("(?i)^ca\\s+", "").trim();
    }

    public static String transportVehicleNo(TransportReportResponse r) {
        return or(r.getVehicleCode(), r.getVehicleName());
    }

    static String transportLoad(TransportReportTripResponse t) {
        if (t.getLoadLevelType() == null) return LOAD_FULL;
        return switch (t.getLoadLevelType().name()) {
            case "OTHER" -> "Khác" + (t.getLoadLevelCustomValue() != null && !t.getLoadLevelCustomValue().isEmpty()
                    ? " (" + t.getLoadLevelCustomValue() + ")" : "");
            case "RODA_2_3" -> LOAD_RODA;
            default -> LOAD_FULL;
        };
    }

    /** Ô bảng BÁO CHUYẾN Vận tải (transportTripsColumns). */
    public static Map<String, String> transportTripCells(TransportReportResponse r, TransportReportTripResponse t) {
        Map<String, String> c = new LinkedHashMap<>();
        ymd(c, r.getReportDate());
        c.put("shift", transportShift(r));
        c.put("excavationArea", or(t.getExcavationAreaCode(), t.getExcavationAreaName()));
        c.put("excavatorEquipment", or(t.getExcavatorDeviceCode(), t.getExcavatorDeviceName()));
        c.put("pickupLocation", or(t.getLoadingPointCode(), t.getLoadingPointName()));
        c.put("pickupBench", str(t.getReceivingFloor()));
        c.put("unloadBench", or(t.getUnloadingFloor()));
        c.put("fullRouteDistance", num(zero(t.getTotalRouteDistanceKm())));
        c.put("fullRouteElevate", num(zero(t.getTotalRouteLiftM())));
        c.put("localSlopeDist", num(zero(t.getLocalSlopeDistanceKm())));
        c.put("localSlopeDegree", num(zero(t.getLocalSlopeM())));
        c.put("unloadLocationName", or(t.getUnloadingPointCode(), t.getUnloadingPointName()));
        c.put("cargoType", or(t.getCargoTypeCode(), t.getCargoTypeName()));
        c.put("vehicleNo", transportVehicleNo(r));
        // 2026-12-20: số chuyến để trống lưu 0 (chủ dự án) — hiện đúng 0, không đổi thành 1; chuyến cũ chưa có số (null) vẫn hiện 1
        c.put("tripCount", String.valueOf(t.getTripCount() == null ? 1 : t.getTripCount()));
        c.put("averageLift", num(t.getAverageLift()));
        c.put("weighedWeightTon", num(t.getWeighedWeightTon()));
        c.put("loadStatus", or(transportLoad(t), LOAD_FULL));
        c.put("provisionalModel", num(t.getProvisionalModel(), 6));
        c.put("provisionalDensity", num(t.getProvisionalDensity(), 6));
        c.put("deductionAmount", num(t.getDeductionAmount(), 6)); // khớp ô hiện 6 số lẻ (2026-12-24: Trừ vơi không làm tròn)
        c.put("vehicleShift", str(t.getVehicleShift()));
        c.put("isTraineeVehicle", yesNo(t.getSupplementaryVehicle()));
        c.put("isRainyDay", yesNo(t.getRainyDay()));
        c.put("ctnbDeviationCoefficient", num(t.getCtnbDeviationCoefficient(), 6)); // Hệ số chênh lệch CTNB (2026-12-24)
        c.put("operatorBadgeNo", or(r.getEmployeeSalaryCode()));
        c.put("operatorName", or(r.getEmployeeFullName()));
        c.put("operatorUnit", or(r.getVehicleDepartmentCode(), r.getVehicleDepartmentName()));
        c.put("equipmentUnit", or(t.getExcavatorDepartmentName()));
        // mã đơn vị quản lý máy xúc (chưa có mã thì tên) — cho Đối chiếu Vận tải ↔ Sàng tuyển (2026-12-22); ô `equipmentUnit` giữ nguyên để Nhập liệu không đổi
        c.put("equipmentUnitCode", or(t.getExcavatorDepartmentCode(), t.getExcavatorDepartmentName()));
        c.put("pickupBenchGroup", str(t.getReceivingFloorGroup()));
        c.put("vehicleType", or(r.getVehicleTypeName(), r.getVehicleMaterialName()));
        c.put("seamGroup", or(t.getSeamGroupName()));
        c.put("cargoGroup", or(t.getCargoGroupName()));
        c.put("enteredBy", enteredBy(t.getCreatedBySalaryCode(), t.getCreatedByFullName()));
        return c;
    }

    /** Ô bảng BÁO NHIÊN LIỆU Vận tải (transportFuelColumns) — dòng = chuyến đầu tiên của ngày + ca + số xe. */
    public static Map<String, String> transportFuelCells(TransportReportResponse r, TransportReportTripResponse firstTrip) {
        Map<String, String> c = new LinkedHashMap<>();
        ymd(c, r.getReportDate());
        c.put("shift", transportShift(r));
        c.put("vehicleNo", transportVehicleNo(r));
        double b = r.getFuelBeginning() == null ? 0 : r.getFuelBeginning();
        double rc = r.getFuelReceived() == null ? 0 : r.getFuelReceived();
        double e = r.getFuelEnding() == null ? 0 : r.getFuelEnding();
        c.put("initialFuel", num(b));
        c.put("finalFuel", num(e));
        c.put("receivedFuel", num(rc));
        c.put("fuelConsumption", num(r.getFuelUsed() != null ? r.getFuelUsed() : Math.max(0, b + rc - e)));
        c.put("operatorBadgeNo", or(r.getEmployeeSalaryCode()));
        String createdBy = or(r.getEmployeeFullName(), r.getEmployeeSalaryCode());
        c.put("operatorName", or(r.getEmployeeFullName(), createdBy));
        c.put("operatorUnit", or(r.getVehicleDepartmentCode(), r.getVehicleDepartmentName()));
        c.put("equipmentUnit", firstTrip == null ? "" : or(firstTrip.getExcavatorDepartmentName()));
        c.put("vehicleType", or(r.getVehicleTypeName(), r.getVehicleMaterialName()));
        c.put("enteredBy", firstTrip == null ? "" : enteredBy(firstTrip.getCreatedBySalaryCode(), firstTrip.getCreatedByFullName()));
        return c;
    }

    /** Chuỗi tìm kiếm Vận tải: mọi ô bảng chuyến + bảng nhiên liệu + người tạo / nhân viên / thẻ lương (như ô Tìm kiếm cũ). */
    public static String transportSearch(Map<String, String> tripCells, Map<String, String> fuelCells, TransportReportResponse r) {
        StringBuilder sb = new StringBuilder();
        tripCells.values().forEach(v -> append(sb, v));
        fuelCells.values().forEach(v -> append(sb, v));
        append(sb, or(r.getEmployeeFullName(), r.getEmployeeSalaryCode()));
        append(sb, or(r.getEmployeeFullName()));
        append(sb, or(r.getEmployeeSalaryCode()));
        return sb.toString().toLowerCase(java.util.Locale.ROOT);
    }

    private static Double zero(Double v) {
        return v == null ? 0.0 : v;
    }

    private static void append(StringBuilder sb, String v) {
        if (v != null && !v.isEmpty()) {
            if (!sb.isEmpty()) sb.append(" | ");
            sb.append(v);
        }
    }

    // ═════════════════════════════ KHAI THÁC ═════════════════════════════

    public static String miningShift(ExcavationReportResponse r) {
        return r.getShiftName() != null && r.getShiftName() != 0 ? String.valueOf(r.getShiftName()) : String.valueOf(r.getShiftId());
    }

    static String miningLoad(ExcavationReportTripResponse t) {
        if (t.getLoadLevelType() == null) return LOAD_FULL;
        return switch (t.getLoadLevelType().name()) {
            case "OTHER" -> or(t.getLoadLevelCustomValue(), "Khác");
            case "RODA_2_3" -> LOAD_RODA;
            default -> LOAD_FULL;
        };
    }

    /** Ô bảng chuyến Khai thác (miningTripsColumns). */
    public static Map<String, String> miningTripCells(ExcavationReportResponse r, ExcavationReportTripResponse t) {
        Map<String, String> c = new LinkedHashMap<>();
        ExcavationTripMetrics m = t.getMetrics();
        ymd(c, r.getReportDate());
        c.put("shift", miningShift(r));
        c.put("mineCode", or(r.getExcavatorDeviceCode(), r.getExcavatorDeviceName(), str(r.getExcavatorDeviceId())));
        c.put("excavationAreaName", or(t.getExcavationAreaCode(), t.getExcavationAreaName()));
        c.put("receivingPointName", or(t.getReceivingPointCode(), t.getReceivingPointName()));
        c.put("excavationBench", or(r.getExcavationFloor()));
        c.put("floorGroup", m == null ? "" : str(m.getFloorGroup()));
        c.put("transportVehicleNo", or(t.getVehicleCode(), t.getVehicleName(), t.getVehicleId() != null && t.getVehicleId() != 0 ? String.valueOf(t.getVehicleId()) : ""));
        c.put("tripCount", String.valueOf(t.getTripCount() == null || t.getTripCount() == 0 ? 1 : t.getTripCount()));
        c.put("loadStatus", miningLoad(t));
        c.put("material", or(t.getCargoTypeCode(), t.getCargoTypeName(), str(t.getCargoTypeId())));
        c.put("deductionAmount", num(t.getDeductionAmount(), 6)); // khớp ô hiện 6 số lẻ (2026-12-24: Trừ vơi không làm tròn)
        String kind = m == null ? null : m.getKind();
        c.put("classificationName", "THAN".equals(kind) ? "Than" : "DAT".equals(kind) ? "Đất" : or(t.getClassificationName(), t.getClassificationCode()));
        c.put("m_model", num(m == null ? null : m.getModel(), 4));
        c.put("m_density", num(m == null ? null : m.getDensity(), 4));
        c.put("m_totalM3", num(m == null ? null : m.getTotalM3()));
        c.put("m_totalTon", num(m == null ? null : m.getTotalTon()));
        c.put("vehicleTypeCode", m == null ? "" : or(m.getVehicleType()));
        c.put("vehicleManagementUnit", or(m == null ? null : m.getVehicleUnit(), t.getVehicleDepartmentName()));
        c.put("excavatorManagementUnit", or(r.getExcavatorDeviceDepartmentCode(), r.getExcavatorDeviceDepartmentName()));
        c.put("enteredBy", enteredBy(t.getCreatedBySalaryCode(), t.getCreatedByFullName()));
        return c;
    }

    /** Chuỗi tìm kiếm Khai thác: mọi ô bảng + thẻ lương / nhân viên / đơn vị nhân viên (như ô Tìm kiếm cũ). */
    public static String miningSearch(Map<String, String> cells, ExcavationReportResponse r) {
        StringBuilder sb = new StringBuilder();
        cells.values().forEach(v -> append(sb, v));
        append(sb, or(r.getEmployeeSalaryCode()));
        append(sb, or(r.getEmployeeFullName()));
        return sb.toString().toLowerCase(java.util.Locale.ROOT);
    }
}
