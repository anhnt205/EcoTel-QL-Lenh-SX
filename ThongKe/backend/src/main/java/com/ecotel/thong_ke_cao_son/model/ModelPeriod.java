package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/**
 * Danh mục MÔ HÌNH (m3/chuyến) — theo Chủng loại hàng × Chủng loại xe.
 *
 * <p>Khác với Tỷ trọng (2 giá trị cố định), một dòng Mô hình cần NHIỀU giá
 * trị theo Chủng loại xe chọn được — xem {@link ModelPeriodValue}. Mỗi
 * dòng (một chủng loại hàng) có khoảng hiệu lực RIÊNG, tách nhỏ được —
 * đúng yêu cầu chủ dự án, khác với lưới {@code MatrixDefinition} dùng
 * chung cho DMNL/Năng suất xe/Hệ số điều chỉnh NLDM (một phiên bản = một
 * khoảng thời gian cho MỌI dòng).
 *
 * <p>Lưu PHẲNG như Tỷ trọng — không có tầng "phiếu"/"lô" nào lưu thêm.
 */
@Entity
@Table(
        name = "model_periods",
        indexes = {
                @Index(name = "ix_model_period_area_lookup",
                        columnList = "cargo_type_id, excavation_area_id, effective_from, effective_to")
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ModelPeriod {

    /** Mô hình m3/chuyến (với hàng bùn: chính là Bùn nguyên khối m3/chuyến). */
    public static final String KIND_MODEL = "MO_HINH";
    /** Bùn khối rời m3/chuyến theo chủng loại xe (thay danh mục "Hệ số tách bùn theo xe"). */
    public static final String KIND_MUD_LOOSE = "BUN_KR";

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "model_period_seq")
    @SequenceGenerator(name = "model_period_seq", sequenceName = "model_period_seq", allocationSize = 50)
    private Long id;

    @NotNull(message = "Chủng loại hàng là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cargo_type_id", nullable = false)
    private CargoType cargoType;

    /** Để trống = áp cho MỌI khu vực xúc (bản ghi cũ trước khi có cột này đều là "mọi khu vực"). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "excavation_area_id")
    private ExcavationArea excavationArea;

    @NotNull(message = "Từ ngày là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    @NotNull(message = "Đến ngày là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    /** Loại giá trị (2026-12-03, gộp Hệ số tách bùn vào Mô hình): {@link #KIND_MODEL} (mặc định) hoặc {@link #KIND_MUD_LOOSE}. */
    @Column(name = "value_kind", nullable = false, length = 20)
    private String valueKind = KIND_MODEL;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @OneToMany(mappedBy = "modelPeriod", cascade = CascadeType.ALL, orphanRemoval = true, fetch = FetchType.LAZY)
    private List<ModelPeriodValue> values = new ArrayList<>();

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
