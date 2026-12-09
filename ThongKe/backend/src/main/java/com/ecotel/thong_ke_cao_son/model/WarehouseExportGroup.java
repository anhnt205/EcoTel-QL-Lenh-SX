package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục NHÓM KHO XUẤT (2026-12-09, chủ dự án: "thêm danh mục Nhóm kho xuất ... giống Nhóm vỉa").
 *
 * <p>Cùng khuôn {@link SeamGroup}: mã duy nhất, tên, ghi chú. Được chọn ở danh mục Nơi nhận tải
 * ({@link ReceivingPoint#getWarehouseExportGroup()}).
 */
@Entity
@Table(
        name = "warehouse_export_groups",
        uniqueConstraints = @UniqueConstraint(name = "uk_warehouse_export_group_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class WarehouseExportGroup {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "warehouse_export_group_seq")
    @SequenceGenerator(name = "warehouse_export_group_seq", sequenceName = "warehouse_export_group_seq", allocationSize = 50)
    private Long id;

    /** Mã nhóm kho xuất — duy nhất. */
    @NotBlank(message = "Mã nhóm kho xuất là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên nhóm kho xuất. */
    @NotBlank(message = "Tên nhóm kho xuất là bắt buộc")
    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
