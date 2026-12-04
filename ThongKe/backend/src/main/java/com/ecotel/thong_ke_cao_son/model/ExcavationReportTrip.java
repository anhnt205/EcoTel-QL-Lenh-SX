package com.ecotel.thong_ke_cao_son.model;

import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import jakarta.persistence.*;
import lombok.Getter;
import lombok.Setter;
import lombok.NoArgsConstructor;
import lombok.AllArgsConstructor;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;

import java.time.LocalDateTime;

@Entity
@Table(
        name = "excavation_report_trips",
        uniqueConstraints = {
                @UniqueConstraint(name = "uk_excavation_trip_dedup",
                        columnNames = {
                                "excavation_report_id", "vehicle_device_id", "cargo_type_id", "trip_count",
                                "load_level_type", "load_level_custom_value",
                                "excavation_area_id", "receiving_point_id", "unloading_point_id"
                        })
        }
)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class ExcavationReportTrip {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "excavation_report_trip_seq")
    @SequenceGenerator(name = "excavation_report_trip_seq", sequenceName = "excavation_report_trip_seq", allocationSize = 50)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "excavation_report_id", nullable = false)
    private ExcavationReport excavationReport;

    // "Số xe" — Đơn vị quản lý thiết bị / Chủng loại xe derive từ đây ở tầng response
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vehicle_device_id", nullable = false)
    private Device vehicle;

    @Column(name = "trip_count")
    private Integer tripCount;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cargo_type_id", nullable = false)
    private CargoType cargoType;

    // Nhóm hàng — tự động lấy theo cargoType.cargoGroup, không nhận từ request
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "cargo_group_id", nullable = false)
    private CargoGroup cargoGroup;

    @Embedded
    private LoadLevel loadLevel = new LoadLevel();

    // ── 2026-11-30 (chủ dự án): form Nhập liệu Khai thác theo Phân loại (Than/Đất), cột khối lượng TỰ TÍNH ──
    // (xem ExcavationTripMetricsService + docs/_source/khai-thac-book3-formulas.md)

    /** Người nhập chuyến (2026-12-03, V12) — tài khoản đã tạo chuyến; chỉ người này/ADMIN được sửa/xoá (xem TripOwnership).
     *  Chuyến cũ để trống. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "created_by_id")
    private User createdBy;

    /** "Phân loại" (danh mục Phân loại: THAN → form Than, còn lại → form Đất). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "classification_id")
    private Classification classification;

    /** "Khu vực xúc" — để tra danh mục Mô hình / Tỷ trọng / Hệ số đá thải. */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "excavation_area_id")
    private ExcavationArea excavationArea;

    /** "Nơi dỡ tải (vỉa/kho)" — danh mục Nơi nhận tải (Vỉa xúc + ghi chú ở sheet Excel). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "receiving_point_id")
    private ReceivingPoint receivingPoint;

    /** "Nơi chuyển đến" — danh mục Nơi dỡ tải (vd STTT1/STTT2 → cột Than xít ST1/ST2). */
    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "unloading_point_id")
    private UnloadingPoint unloadingPoint;

    /** "Hệ số TĐ" (Than). Trống = 1. */
    @Column(name = "survey_factor", precision = 19, scale = 6)
    private java.math.BigDecimal surveyFactor;

    /** "Hệ số TĐ đất" (Đất). */
    @Column(name = "survey_factor_soil", precision = 19, scale = 6)
    private java.math.BigDecimal surveyFactorSoil;

    /** "Hệ số TĐ bùn" (Đất). */
    @Column(name = "survey_factor_mud", precision = 19, scale = 6)
    private java.math.BigDecimal surveyFactorMud;

    /** "Trừ vơi" (tấn, chỉ dòng Than) — 2026-12-05, V17. */
    @Column(name = "deduction_amount", precision = 19, scale = 6)
    private java.math.BigDecimal deductionAmount;

    @Enumerated(EnumType.STRING)
    @Column(name = "status", nullable = false, length = 30)
    private ApprovalStatus status = ApprovalStatus.PENDING;

    /** Mã nhóm GỘP CHUYẾN do người dùng gộp ở Đối chiếu (V14, 2026-12-04); null = không thuộc nhóm nào. */
    @Column(name = "merge_group", length = 40)
    private String mergeGroup;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
