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
 * Danh mục HỆ SỐ TẤN DDLT (đất đá lẫn than) — 2026-11-30, thay hằng số sheet ĐẤT của Book3.xlsx: ô T1/T2 = 2,282 (Tấn DDLT =
 * Tổng m3 × hệ số) và U1/U2 = 2,284 (TD.Tấn ĐLT = Td.Tổng m3 × hệ số), Excel áp cho Chủng loại hàng "KC.SPNT" và "SPNT".
 * Mỗi dòng: Thời gian (khoảng tháng) + Chủng loại hàng + hai hệ số; chủng loại hàng không có dòng thì hai cột này = 0 (như
 * Excel). Cùng chủng loại hàng thì các dòng không chồng lấn thời gian.
 */
@Entity
@Table(name = "ddlt_coefficients")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class DdltCoefficient {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "ddlt_coefficient_seq")
    @SequenceGenerator(name = "ddlt_coefficient_seq", sequenceName = "ddlt_coefficient_seq", allocationSize = 50)
    private Long id;

    @NotNull
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @NotNull
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cargo_type_id", nullable = false)
    private CargoType cargoType;

    /** Hệ số Tấn DDLT (Excel T1 = 2,282). */
    @NotNull
    @Column(name = "ton_factor", nullable = false, precision = 19, scale = 6)
    private BigDecimal tonFactor;

    /** Hệ số TD.Tấn ĐLT (Excel U1 = 2,284). */
    @NotNull
    @Column(name = "survey_ton_factor", nullable = false, precision = 19, scale = 6)
    private BigDecimal surveyTonFactor;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
