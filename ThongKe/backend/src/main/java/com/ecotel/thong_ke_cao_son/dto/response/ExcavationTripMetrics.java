package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.Getter;
import lombok.Setter;

import java.math.BigDecimal;
import java.util.ArrayList;
import java.util.List;

/**
 * Các cột TỰ TÍNH của một dòng Nhập liệu Khai thác (chủ dự án 2026-11-30, công thức sheet THAN/ĐẤT của Book3.xlsx —
 * xem {@code docs/_source/khai-thac-book3-formulas.md} và {@code docs/KHAI_THAC_TU_TINH.md}). Không lưu CSDL: tính lại mỗi
 * lần đọc từ danh mục đang hiệu lực ("tạm tính"). Ô trống (null) = thiếu danh mục, lý do nằm trong {@link #warnings}.
 */
@Getter
@Setter
public class ExcavationTripMetrics {
    /** "THAN" hoặc "DAT" — form đã dùng; null = chuyến cũ chưa chọn Phân loại (chỉ có cột chung). */
    private String kind;

    // ── chung ──
    private String vehicleUnit;      // Đơn vị QLTB
    private String vehicleType;      // Chủng loại xe
    private Integer floorGroup;      // Nhóm tầng
    private BigDecimal model;        // Mô hình (tạm tính) — đã nhân hệ số Roda

    // ── THAN ──
    private BigDecimal density;      // Tỷ trọng (tạm tính)
    private BigDecimal coalXit;      // Than xít
    private BigDecimal coalXitSt1;   // Than xít ST1
    private BigDecimal coalXitSt2;   // Than xít ST2
    private BigDecimal xitM3;        // Xít (m3)
    private BigDecimal xitTon;       // Xít (tấn)
    private BigDecimal xitTonSt1;    // Xít (tấn ST1)
    private BigDecimal xitTonSt2;    // Xít (tấn ST2)
    private BigDecimal coal;         // Than
    private BigDecimal coalSurvey;   // Than TĐ

    // ── ĐẤT ──
    private BigDecimal totalM3;      // Tổng m3 = Mô hình × Số chuyến − Trừ vơi — chỉ Đất
    private BigDecimal totalTon;     // Tổng tấn = Mô hình × Số chuyến × Tỷ trọng − Trừ vơi — chỉ Than (= Than xít), 2026-12-05
    private BigDecimal soilBlockM3;  // Đất nguyên khối (m3)
    private BigDecimal mudBlockM3;   // Bùn nguyên khối (m3)
    private BigDecimal mudLooseM3;   // Bùn khối rời
    private BigDecimal shiftNorm;    // Định mức ca
    // ĐẤT — thêm theo Book3 (chủ dự án 2026-11-30: "dựa theo book3 để lấy các trường")
    private String seamGroup;        // Gộp vỉa (Nhóm vỉa của Nơi nhận tải)
    private BigDecimal ddltTon;      // Tấn DDLT = Tổng m3 × Hệ số tấn DDLT
    private BigDecimal ddltSurveyTon; // TD.Tấn ĐLT = Td.Tổng m3 × Hệ số TD.Tấn ĐLT
    private BigDecimal totalSurveyM3; // Td.Tổng m3 = TD.Đất NK + TD.Bùn NK
    private BigDecimal soilBlockSurveyM3; // TD.Đất nguyên khối (m3) = Hệ số TĐ đất × Đất NK
    private BigDecimal mudBlockSurveyM3;  // TD.Bùn nguyên khối (m3) = Bùn NK × Hệ số TĐ bùn
    private BigDecimal mudLooseSurveyM3;  // TD.Bùn khối rời (m3) = Bùn KR × Hệ số TĐ bùn

    private List<String> warnings = new ArrayList<>();
}
