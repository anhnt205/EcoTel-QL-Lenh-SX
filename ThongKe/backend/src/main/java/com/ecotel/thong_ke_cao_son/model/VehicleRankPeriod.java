package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import jakarta.validation.constraints.NotNull;
import lombok.*;
import org.springframework.data.annotation.CreatedDate;
import org.springframework.data.annotation.LastModifiedDate;
import org.springframework.data.jpa.domain.support.AuditingEntityListener;
import java.time.LocalDate;
import java.time.LocalDateTime;

/**
 * Danh mục HẠNG XE THEO THỜI GIAN (chủ dự án 2026-12-24: "Hạng xe bạn cho user nhập theo Từ ngày- Đến ngày", "Cho 1 danh mục riêng đi, chỗ
 * màn Xe chỉ để hiển thị thôi", "Sẽ có Thời gian chung - Thời gian riêng Số xe- Hạng xe (logic giống màn Tỷ trọng ấy)").
 *
 * <p>Mỗi dòng: một xe có một Hạng xe/máy trong khoảng NGÀY [Từ ngày, Đến ngày] (bao gồm hai đầu). Thời gian chung là khoảng của cả lượt
 * nhập (một dòng ở màn danh sách); Thời gian riêng của từng dòng nằm trong Thời gian chung. Cùng một xe thì các khoảng không chồng ngày
 * (kể cả khác lượt) — mỗi ngày tra ra đúng một hạng. Ngày không thuộc khoảng nào → lùi về Hạng xe đang lưu trên xe (dữ liệu trước đây).
 */
@Entity
@Table(name = "vehicle_rank_periods", indexes = @Index(name = "idx_vehicle_rank_period_device", columnList = "device_id, effective_from"))
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
@EntityListeners(AuditingEntityListener.class)
public class VehicleRankPeriod {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "vehicle_rank_period_seq")
    @SequenceGenerator(name = "vehicle_rank_period_seq", sequenceName = "vehicle_rank_period_seq", allocationSize = 50)
    private Long id;

    /** Thời gian chung — ngày đầu của lượt nhập. */
    @NotNull
    @Column(name = "group_from", nullable = false)
    private LocalDate groupFrom;

    /** Thời gian chung — ngày cuối của lượt nhập (bao gồm). */
    @NotNull
    @Column(name = "group_to", nullable = false)
    private LocalDate groupTo;

    @NotNull(message = "Số xe là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "device_id", nullable = false)
    private Device device;

    @NotNull(message = "Hạng xe là bắt buộc")
    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "vehicle_rank_id", nullable = false)
    private VehicleRank vehicleRank;

    /** Thời gian riêng — Từ ngày. */
    @NotNull(message = "Từ ngày là bắt buộc")
    @Column(name = "effective_from", nullable = false)
    private LocalDate effectiveFrom;

    /** Thời gian riêng — Đến ngày (bao gồm). */
    @NotNull(message = "Đến ngày là bắt buộc")
    @Column(name = "effective_to", nullable = false)
    private LocalDate effectiveTo;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @CreatedDate
    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @LastModifiedDate
    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
