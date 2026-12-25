package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotBlank;
import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

@Entity
@Table(name = "cargo_groups")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class CargoGroup {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "cargo_group_seq")
    @SequenceGenerator(name = "cargo_group_seq", sequenceName = "cargo_group_seq", allocationSize = 50)
    private Long id;

    @NotBlank(message = "Tên nhóm hàng là bắt buộc")
    @Column(name = "name", nullable = false)
    private String name;

    @Column(name = "code")
    private String code;

    @Column(name = "description")
    private String description;

    /** Phân loại của nhóm chủng loại hàng — tuỳ chọn (danh mục Phân loại, QĐ-26). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "classification_id")
    private Classification classification;

    /** Hậu tố nối vào khoá "Nhóm vỉa + Máy xúc" (2026-12-25); trống = dùng quy tắc cố định. */
    @Column(name = "suffix", length = 30)
    private String suffix;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
