package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục CHỦNG LOẠI MÁY XÚC (thêm 2026-11-24): mã duy nhất + tên + Gầu xúc (dung tích gầu, m³) + ghi chú.
 * Gán cho MÁY ở cột "Chủng loại máy xúc" của danh mục Máy ({@code Device.excavatorType}); cột "Gầu xúc (m³)" của máy chỉ đọc,
 * lấy theo chủng loại máy xúc ({@code Device.bucketCapacity} được ghi lại khi gán/đổi chủng loại).
 */
@Entity
@Table(
        name = "excavator_types",
        uniqueConstraints = @UniqueConstraint(name = "uk_excavator_type_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ExcavatorType {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "excavator_type_seq")
    @SequenceGenerator(name = "excavator_type_seq", sequenceName = "excavator_type_seq", allocationSize = 50)
    private Long id;

    /** Mã chủng loại máy xúc — duy nhất. */
    @NotBlank(message = "Mã chủng loại máy xúc là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên chủng loại máy xúc. */
    @NotBlank(message = "Tên chủng loại máy xúc là bắt buộc")
    @Column(name = "name", nullable = false)
    private String name;

    /** Gầu xúc — dung tích gầu (m³), không bắt buộc. */
    @Column(name = "bucket_capacity", precision = 19, scale = 6)
    private java.math.BigDecimal bucketCapacity;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
