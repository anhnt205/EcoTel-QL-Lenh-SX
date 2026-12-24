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
 * sản lượng (trước trừ đá)"; 2026-12-24: số tự nhập = Khối lượng KCS, hệ số thay KCS ÷ TKE). Mỗi dòng: Thời gian (khoảng tháng) + Khối lượng KCS. Tổng tấn NKSXLĐ trước trừ đá và hệ số KHÔNG lưu — tính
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

    /**
     * Khối lượng KCS (tấn, tự nhập) — tử số của hệ số (2026-12-24, chủ dự án đổi định nghĩa: "Hệ số trừ đá (thay KCS:TKE) = Khối lượng KCS (tự
     * nhập) / Tổng KLVC (tấn) ... NKSXLĐ (trước trừ đá)"). Cột DB giữ tên cũ {@code rock_ton} (ddl-auto không đổi tên cột được).
     */
    // trống = dòng phần mềm tự tạo theo tháng, user chưa nhập → tháng đó chưa có hệ số (2026-12-24)
    @Column(name = "rock_ton", precision = 19, scale = 6)
    private BigDecimal kcsTon;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
