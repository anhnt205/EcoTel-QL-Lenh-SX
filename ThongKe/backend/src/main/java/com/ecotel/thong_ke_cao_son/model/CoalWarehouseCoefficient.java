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
 * Danh mục HỆ SỐ THAN NHẬP KHO (chủ dự án 2026-12-24: "Hệ số than nhập kho = Tổng KLVC (tấn) của chủng loại hàng NKSXLĐ (Sản lượng thống kê sau
 * trừ đá) / Khối lượng than nhập kho (tự nhập)"; thay chỗ danh mục "Hệ số Than TKE trừ đá / KCS" trên menu). Mỗi dòng: Thời gian (khoảng tháng) +
 * Khối lượng than nhập kho. Tổng tấn NKSXLĐ sau trừ đá và hệ số KHÔNG lưu — tính lúc xem từ bảng kết quả sản lượng
 * (xem {@code CoalWarehouseCoefficientService}). Các dòng không chồng lấn thời gian. Chỉ để xem — không nhân vào sản lượng.
 */
@Entity
@Table(name = "coal_warehouse_coefficients")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class CoalWarehouseCoefficient {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "coal_warehouse_coefficient_seq")
    @SequenceGenerator(name = "coal_warehouse_coefficient_seq", sequenceName = "coal_warehouse_coefficient_seq", allocationSize = 50)
    private Long id;

    /** Ngày đầu tháng của tháng bắt đầu hiệu lực (cột "Thời gian"). */
    @NotNull(message = "Thời gian bắt đầu là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Ngày đầu tháng của tháng cuối cùng còn hiệu lực (bao gồm). */
    @NotNull(message = "Thời gian kết thúc là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    /** Khối lượng than nhập kho (tấn, tự nhập) — mẫu số của hệ số. */
    @NotNull(message = "Khối lượng than nhập kho là bắt buộc")
    @Column(name = "warehouse_ton", nullable = false, precision = 19, scale = 6)
    private BigDecimal warehouseTon;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
