package com.ecotel.thong_ke_cao_son.service.production;

import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import lombok.Builder;
import lombok.Getter;

import java.math.BigDecimal;
import java.time.LocalDate;

/**
 * Kết quả LƯỢT 1 của một chuyến — các giá trị chưa áp hệ số trắc địa.
 *
 * <p>Vì sao phải tách riêng lượt 1: hệ số trắc địa được tính từ TỔNG của cả
 * kỳ chia cho số trắc địa, mà tổng ấy lại cộng từ chính các giá trị dưới đây.
 * Nên không thể tính xong một chuyến trong một lần — xem
 * {@code docs/RA_SOAT_CHUAN_HOA_DANH_MUC.md} mục 4.
 */
@Getter
@Builder(toBuilder = true)
public class TripBaseResult {

    private final TransportReportTrip trip;

    /** Ngày sản xuất của chuyến — mốc tra mọi tham số theo thời gian (QĐ-04). */
    private final LocalDate productionDate;

    /** Khoá ghép Nhóm vỉa + Máy xúc — khoá gộp khi tổng hợp và khi tra STD. */
    private final String seamGroupExcavatorKey;

    /** Sản phẩm nghiệm thu (cột AG) — quyết định nhánh tính và bảng STD nào. */
    private final String acceptanceProduct;

    /** Phân loại THAN hay không — quyết định nhánh trừ vơi. */
    private final boolean coal;

    /** Tỷ trọng (tấn/m3) đã dùng, sau khi ưu tiên giá trị tạm tính. */
    private final BigDecimal density;

    /** Mô hình (m3/chuyến) đã dùng, đã nhân Roda và làm tròn 3 chữ số. */
    private final BigDecimal model;

    /** AL — Tổng m3. */
    private final BigDecimal totalM3;

    /** AM — Tổng KLVC (tấn). */
    private final BigDecimal totalTon;

    /** AN — Tổng Tkm. */
    private final BigDecimal totalTkm;

    /** BT — Mã hoá hàng (chính là TTL CLH của chủng loại hàng). */
    private final String cargoCode;

    /** BU — Mã hàng TTL. */
    private final String cargoTtlCode;

    /** BV — Vỉa KPMB; rỗng nếu nhóm vỉa không kết thúc bằng KPMB. */
    private final String seamKpmb;
    /** Tổng tấn tính từ m³ chưa làm tròn — dòng DaXit.NK dùng số này để trừ đá khỏi than; dòng khác = Tổng tấn. */
    private final BigDecimal rockTonExact;

    /**
     * Hệ số "Than tke trừ đá" ({@code HS.THAN.TRUDA}) đã nhân vào {@link #totalTon} — chỉ có với
     * sản phẩm nghiệm thu {@code than_sx}, còn lại null.
     */
    private final BigDecimal coalCoefficient;

    // ── Nhóm TKE "ban đầu" / "không quy ẩm" (cột CC…CG) ─────────────────────

    /** CF — Tỷ trọng ban đầu: LUÔN lấy từ danh mục, bỏ qua giá trị tạm tính. */
    private final BigDecimal densityOriginal;

    /** CC — Tỷ trọng không quy ẩm. */
    private final BigDecimal densityNoMoisture;

    /** CG — Tổng KLVC TKE (m3) ban đầu (QĐ-02). */
    private final BigDecimal totalM3Original;

    /** CD — Tổng KLVC TKE (tấn, không quy ẩm). */
    private final BigDecimal totalTonNoMoisture;

    /** CE — Tổng TKE (tkm, không quy ẩm). */
    private final BigDecimal totalTkmNoMoisture;

    /** Đá thải (tấn) đã tính = giá trị tự nhập × Tổng KLVC TKE ban đầu chưa trừ đá (chỉ nhóm THANV, còn lại 0). */
    private final BigDecimal wasteRockTon;

    /** Đá thải (m3) = Đá thải (tấn) ÷ 2,625 (KC) / 2,617 (CS). */
    private final BigDecimal wasteRockM3;

    /** Tổng KLVC (tấn) trước khi nhân Hệ số than nhập kho (2026-12-24); = totalTon khi không nhân hệ số. */
    private final BigDecimal totalTonBeforeCoal;

    /** CK — Tổng KLVC TKE (tấn) ban đầu chưa trừ đá; null nếu chuyến chưa có Tỷ trọng (ban đầu) trong danh mục. */
    private final BigDecimal tonOriginalBeforeWaste;
}
