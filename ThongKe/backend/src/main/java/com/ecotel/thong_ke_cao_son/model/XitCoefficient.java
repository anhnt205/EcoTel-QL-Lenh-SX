package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.math.BigDecimal;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Danh mục HỆ SỐ XÍT (chủ dự án 2026-11-30: "cho khai theo tháng trong danh mục") — thay hằng số trên sheet THAN của
 * Book3.xlsx: ô U1 = 1245,06/15624,06 (xít ở Sàng tuyển 1) và V1 = 645/6730 (xít ở Sàng tuyển 2).
 *
 * <p>Mỗi dòng: Thời gian (khoảng tháng) + Nơi chuyển đến (danh mục Nơi dỡ tải, vd STTT1) + Cột (ST1 hoặc ST2) +
 * Xít (tấn) + Than xít (tấn); hệ số = Xít (tấn) ÷ Than xít (tấn). Khi nhập liệu than: nếu Nơi chuyển đến của dòng có
 * hệ số trong tháng thì Than xít của dòng vào cột "Than xít ST1"/"Than xít ST2" tương ứng và
 * {@code Xít (tấn STx) = Than xít STx × hệ số}. Cùng nơi chuyển đến thì các dòng không chồng lấn thời gian.
 * (Ô S4 = 2,617 chia ra Xít (m3) KHÔNG nằm ở đây — dùng danh mục Hệ số đá thải theo Khu vực xúc.)
 */
@Entity
@Table(name = "xit_coefficients")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class XitCoefficient {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "xit_coefficient_seq")
    @SequenceGenerator(name = "xit_coefficient_seq", sequenceName = "xit_coefficient_seq", allocationSize = 50)
    private Long id;

    /** Ngày đầu tháng của tháng bắt đầu hiệu lực (cột "Thời gian"). */
    @NotNull(message = "Thời gian bắt đầu là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Ngày đầu tháng của tháng cuối cùng còn hiệu lực (bao gồm). */
    @NotNull(message = "Thời gian kết thúc là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @NotNull(message = "Nơi chuyển đến là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "unloading_point_id", nullable = false)
    private UnloadingPoint unloadingPoint;

    /** "ST1" hoặc "ST2" — cột Than xít ST1/ST2 của form. */
    @NotNull(message = "Cột ST1/ST2 là bắt buộc")
    @Column(name = "slot", nullable = false, length = 3)
    private String slot;

    @NotNull(message = "Xít (tấn) là bắt buộc")
    @Column(name = "xit_ton", nullable = false, precision = 19, scale = 6)
    private BigDecimal xitTon;

    @NotNull(message = "Than xít (tấn) là bắt buộc")
    @Column(name = "coal_xit_ton", nullable = false, precision = 19, scale = 6)
    private BigDecimal coalXitTon;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
