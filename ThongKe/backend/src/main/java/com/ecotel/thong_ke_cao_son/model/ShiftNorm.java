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
 * Danh mục ĐỊNH MỨC CA THEO MÁY XÚC (chủ dự án 2026-11-30) — cột "Định mức ca" của form Nhập liệu Khai thác phân loại
 * Đất tra theo Máy xúc của dòng (Book3.xlsx sheet ĐẤT: {@code VLOOKUP(Máy xúc, $BA$25:$BB$190, 2, 0)}).
 * Mỗi dòng: Thời gian (khoảng tháng) + Máy xúc + Định mức ca; cùng máy xúc thì các dòng không chồng lấn thời gian.
 */
@Entity
@Table(name = "shift_norms")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ShiftNorm {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "shift_norm_seq")
    @SequenceGenerator(name = "shift_norm_seq", sequenceName = "shift_norm_seq", allocationSize = 50)
    private Long id;

    /** Ngày đầu tháng của tháng bắt đầu hiệu lực (cột "Thời gian"). */
    @NotNull(message = "Thời gian bắt đầu là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Ngày đầu tháng của tháng cuối cùng còn hiệu lực (bao gồm). */
    @NotNull(message = "Thời gian kết thúc là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @NotNull(message = "Máy xúc là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "excavator_device_id", nullable = false)
    private Device excavator;

    @NotNull(message = "Định mức ca là bắt buộc")
    @Column(name = "norm", nullable = false, precision = 19, scale = 6)
    private BigDecimal norm;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
