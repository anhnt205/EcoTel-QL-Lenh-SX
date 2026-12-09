package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/**
 * Danh mục TẦNG NHẬP (2026-12-09, chủ dự án: "thêm ... danh mục Tầng nhập").
 *
 * <p>Cùng khuôn {@link SeamGroup}: mã duy nhất, tên, ghi chú. Được chọn ở danh mục Nơi dỡ tải
 * ({@link UnloadingPoint#getImportFloor()}).
 */
@Entity
@Table(
        name = "import_floors",
        uniqueConstraints = @UniqueConstraint(name = "uk_import_floor_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ImportFloor {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "import_floor_seq")
    @SequenceGenerator(name = "import_floor_seq", sequenceName = "import_floor_seq", allocationSize = 50)
    private Long id;

    /** Mã tầng nhập — duy nhất. */
    @NotBlank(message = "Mã tầng nhập là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên tầng nhập. */
    @NotBlank(message = "Tên tầng nhập là bắt buộc")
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
