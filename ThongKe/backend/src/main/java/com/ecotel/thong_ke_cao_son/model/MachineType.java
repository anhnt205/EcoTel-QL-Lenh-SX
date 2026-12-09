package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục CHỦNG LOẠI MÁY (thêm 2026-11-24) — tương tự danh mục Chủng loại xe ({@link VehicleType}): mã duy nhất + tên + ghi chú.
 * Gán cho MÁY ở cột "Chủng loại máy" của danh mục Máy ({@code Device.machineType}); không gắn với ma trận tính sản lượng nào.
 */
@Entity
@Table(
        name = "machine_types",
        uniqueConstraints = @UniqueConstraint(name = "uk_machine_type_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class MachineType {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "machine_type_seq")
    @SequenceGenerator(name = "machine_type_seq", sequenceName = "machine_type_seq", allocationSize = 50)
    private Long id;

    /** Mã chủng loại máy — duy nhất. */
    @NotBlank(message = "Mã chủng loại máy là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên chủng loại máy. */
    @NotBlank(message = "Tên chủng loại máy là bắt buộc")
    @Column(name = "name", nullable = false)
    private String name;

    /** Hệ số định mức nhiên liệu (2026-12-09, chủ dự án: "với chủng loại máy khoan thêm trường nhập Hệ số định mức nhiên liệu") — nhập cho chủng loại máy khoan; trống = chưa khai. */
    @Column(name = "fuel_norm_factor", precision = 19, scale = 6)
    private java.math.BigDecimal fuelNormFactor;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
