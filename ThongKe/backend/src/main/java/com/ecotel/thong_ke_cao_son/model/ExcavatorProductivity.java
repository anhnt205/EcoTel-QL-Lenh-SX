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
 * Danh mục NĂNG SUẤT XÚC (966) — 2026-12-27 (chủ dự án, theo bảng Excel): mỗi dòng một Chủng loại máy xúc (kèm Gầu xúc m³) với
 * năng suất theo từng Hạng máy A / B / C (m³/ca) và Đơn giá tương ứng DG_A / DG_B / DG_C (đồng/m³). Theo thời gian (khoảng tháng);
 * cùng chủng loại máy xúc thì các dòng không chồng lấn thời gian. Chỉ là danh mục tra cứu — engine tính sản lượng chưa đọc.
 */
@Entity
@Table(name = "excavator_productivities")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ExcavatorProductivity {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "excavator_productivity_seq")
    @SequenceGenerator(name = "excavator_productivity_seq", sequenceName = "excavator_productivity_seq", allocationSize = 50)
    private Long id;

    @NotNull
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @NotNull
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @NotNull
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "excavator_type_id", nullable = false)
    private ExcavatorType excavatorType;

    /** Gầu xúc (m³) — chép từ chủng loại máy xúc lúc lưu. */
    @Column(name = "bucket_capacity", precision = 19, scale = 6)
    private BigDecimal bucketCapacity;

    @Column(name = "productivity_a", precision = 19, scale = 6)
    private BigDecimal productivityA;
    @Column(name = "productivity_b", precision = 19, scale = 6)
    private BigDecimal productivityB;
    @Column(name = "productivity_c", precision = 19, scale = 6)
    private BigDecimal productivityC;

    @Column(name = "price_a", precision = 19, scale = 6)
    private BigDecimal priceA;
    @Column(name = "price_b", precision = 19, scale = 6)
    private BigDecimal priceB;
    @Column(name = "price_c", precision = 19, scale = 6)
    private BigDecimal priceC;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
