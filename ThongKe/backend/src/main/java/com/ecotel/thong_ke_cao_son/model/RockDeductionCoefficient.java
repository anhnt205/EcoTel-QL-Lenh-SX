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
 * Danh mục HỆ SỐ TRỪ ĐÁ (chủ dự án 2026-12-23: "Hệ số trừ đá = 1 số tự nhập / tổng tấn của chủng loại hàng nksxlđ (tự lấy số từ Thống kê
 * sản lượng (trước trừ đá)"). Mỗi dòng: Thời gian (khoảng tháng) + số tự nhập (tấn đá). Tổng tấn NKSXLĐ trước trừ đá và hệ số KHÔNG lưu — tính
 * lúc xem từ bảng kết quả sản lượng (xem {@code RockDeductionCoefficientService}). Các dòng không chồng lấn thời gian.
 */
@Entity
@Table(name = "rock_deduction_coefficients")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class RockDeductionCoefficient {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "rock_deduction_coefficient_seq")
    @SequenceGenerator(name = "rock_deduction_coefficient_seq", sequenceName = "rock_deduction_coefficient_seq", allocationSize = 50)
    private Long id;

    /** Ngày đầu tháng của tháng bắt đầu hiệu lực (cột "Thời gian"). */
    @NotNull(message = "Thời gian bắt đầu là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Ngày đầu tháng của tháng cuối cùng còn hiệu lực (bao gồm). */
    @NotNull(message = "Thời gian kết thúc là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    /** Số tự nhập (tấn đá) — tử số của hệ số. */
    @NotNull(message = "Số tự nhập là bắt buộc")
    @Column(name = "rock_ton", nullable = false, precision = 19, scale = 6)
    private BigDecimal rockTon;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
