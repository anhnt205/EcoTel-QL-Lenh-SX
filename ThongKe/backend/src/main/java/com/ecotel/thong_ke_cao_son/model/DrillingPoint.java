package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục VỊ TRÍ KHOAN (2026-12-09, chủ dự án: "thêm danh mục Vị trí khoan vào nhóm Vị trí, gồm Mã vị trí khoan,
 * Vị trí khoan, Ghi chú"). Cùng khuôn với Nơi chất tải / Nơi dỡ tải: mã duy nhất, tên, ghi chú.
 */
@Entity
@Table(
        name = "drilling_points",
        uniqueConstraints = @UniqueConstraint(name = "uk_drilling_point_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class DrillingPoint {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "drilling_point_seq")
    @SequenceGenerator(name = "drilling_point_seq", sequenceName = "drilling_point_seq", allocationSize = 50)
    private Long id;

    /** Mã vị trí khoan — duy nhất. */
    @NotBlank(message = "Mã vị trí khoan là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên vị trí khoan. */
    @NotBlank(message = "Tên vị trí khoan là bắt buộc")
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
