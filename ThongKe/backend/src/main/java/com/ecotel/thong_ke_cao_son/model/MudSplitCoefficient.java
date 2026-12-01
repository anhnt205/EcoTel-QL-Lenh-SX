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
 * Danh mục HỆ SỐ TÁCH BÙN THEO XE (chủ dự án 2026-11-30) — dùng cho form Nhập liệu Khai thác phân loại Đất.
 *
 * <p>Mỗi dòng: Thời gian (khoảng tháng) + Số xe + Chủng loại hàng (loại bùn: BùnƯ, BùnC, BùnTrộn, BCĐ…) + hai giá trị
 * m3/chuyến: Bùn nguyên khối và Bùn khối rời. Khi nhập liệu:
 * {@code Bùn nguyên khối (m3) = Bùn nguyên khối (m3/ch) × Số chuyến × hệ số Roda}, tương tự Bùn khối rời.
 * Thay cho bảng theo từng số xe ở sheet ĐẤT của Book3.xlsx (cột AD..AZ) — xem
 * {@code docs/_source/khai-thac-book3-formulas.md}. Cùng xe + chủng loại hàng thì các dòng không chồng lấn thời gian.
 */
@Entity
@Table(name = "mud_split_coefficients")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class MudSplitCoefficient {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "mud_split_coefficient_seq")
    @SequenceGenerator(name = "mud_split_coefficient_seq", sequenceName = "mud_split_coefficient_seq", allocationSize = 50)
    private Long id;

    /** Ngày đầu tháng của tháng bắt đầu hiệu lực (cột "Thời gian"). */
    @NotNull(message = "Thời gian bắt đầu là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Ngày đầu tháng của tháng cuối cùng còn hiệu lực (bao gồm). */
    @NotNull(message = "Thời gian kết thúc là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @NotNull(message = "Số xe là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vehicle_device_id", nullable = false)
    private Device vehicle;

    @NotNull(message = "Chủng loại hàng là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cargo_type_id", nullable = false)
    private CargoType cargoType;

    /** Bùn nguyên khối (m3/chuyến). */
    @Column(name = "mud_block", precision = 19, scale = 6)
    private BigDecimal mudBlock;

    /** Bùn khối rời (m3/chuyến). */
    @Column(name = "mud_loose", precision = 19, scale = 6)
    private BigDecimal mudLoose;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
