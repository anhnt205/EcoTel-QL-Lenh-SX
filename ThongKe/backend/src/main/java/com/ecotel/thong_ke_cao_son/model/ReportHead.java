package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

/** ĐẦU BÁO CÁO — người dùng tự tạo ở menu Báo cáo (2026-12-11); nội dung từng báo cáo làm sau. */
@Entity
@Table(
        name = "report_heads",
        uniqueConstraints = @UniqueConstraint(name = "uk_report_head_code", columnNames = "code")
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ReportHead {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "report_head_seq")
    @SequenceGenerator(name = "report_head_seq", sequenceName = "report_head_seq", allocationSize = 50)
    private Long id;

    /** Mã đầu báo cáo — duy nhất. */
    @NotBlank(message = "Mã đầu báo cáo là bắt buộc")
    @Column(name = "code", nullable = false)
    private String code;

    /** Tên đầu báo cáo. */
    @NotBlank(message = "Tên đầu báo cáo là bắt buộc")
    @Column(name = "name", nullable = false)
    private String name;

    /** Nhóm báo cáo (tên file mẫu) — dòng cha của cây báo cáo bên trái; trống = chưa xếp nhóm. */
    @Column(name = "group_name")
    private String groupName;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
