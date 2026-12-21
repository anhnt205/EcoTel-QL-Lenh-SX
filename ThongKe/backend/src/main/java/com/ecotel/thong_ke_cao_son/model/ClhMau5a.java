package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục CLH mẫu 5a.
 *
 * <p>Mã / tên chủng loại hàng theo cách gom của biểu mẫu 5a (2026-12-21, chủ dự án: "thêm danh mục CLH mẫu 5a, CLH mẫu 4a").
 */
@Entity
@Table(
        name = "clh_mau_5a_items",
        uniqueConstraints = @UniqueConstraint(name = "uk_clh_mau_5a_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ClhMau5a {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "clh_mau_5a_seq")
    @SequenceGenerator(name = "clh_mau_5a_seq", sequenceName = "clh_mau_5a_seq", allocationSize = 50)
    private Long id;

    /** Mã CLH mẫu 5a — duy nhất. */
    @NotBlank(message = "Mã CLH mẫu 5a là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên CLH mẫu 5a. */
    @NotBlank(message = "Tên CLH mẫu 5a là bắt buộc")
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
