package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.RockDeductionCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.List;

@Repository
public interface RockDeductionCoefficientRepository extends JpaRepository<RockDeductionCoefficient, Long> {

    /** Dòng có khoảng thời gian chứa ngày đầu tháng {@code monthStart}. */
    @Query("""
        SELECT c FROM RockDeductionCoefficient c
        WHERE c.effectiveFrom <= :monthStart AND c.effectiveTo >= :monthStart
        ORDER BY c.effectiveFrom DESC
        """)
    List<RockDeductionCoefficient> findCovering(@Param("monthStart") LocalDate monthStart);

    /** Các dòng có khoảng thời gian chồng lấn [from, to], loại trừ {@code excludeId} (null = không loại trừ). */
    @Query("""
        SELECT c FROM RockDeductionCoefficient c
        WHERE c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<RockDeductionCoefficient> findOverlapping(@Param("from") LocalDate from, @Param("to") LocalDate to,
                                                   @Param("excludeId") Long excludeId);

    /**
     * Tổng hợp kết quả sản lượng của một chủng loại hàng trong khoảng ngày sản xuất, gộp theo (năm, tháng, nhóm khu vực khai báo, mã khu
     * vực, có phải than_sx): [năm, tháng, area_group, area_code, than_sx, SUM(Tổng KLVC tấn CHƯA nhân Hệ số than nhập kho — 2026-12-24), SUM(Đá thải tấn của dòng có Tổng KLVC)].
     * Một truy vấn gộp — không tải từng chuyến (PERFORMANCE_CONVENTIONS).
     */
    @Query(value = """
        SELECT CAST(EXTRACT(YEAR FROM pr.production_date) AS int), CAST(EXTRACT(MONTH FROM pr.production_date) AS int),
               ea.area_group, ea.code, (LOWER(COALESCE(pr.acceptance_product, '')) = 'than_sx'),
               SUM(COALESCE(pr.total_ton_before_coal, pr.total_ton)), SUM(CASE WHEN pr.total_ton IS NOT NULL THEN COALESCE(pr.waste_rock_ton, 0) ELSE 0 END)
        FROM production_results pr
        JOIN transport_report_trips t ON t.id = pr.transport_trip_id
        JOIN cargo_types ct ON ct.id = t.cargo_type_id
        LEFT JOIN excavation_areas ea ON ea.id = t.excavation_area_id
        WHERE pr.production_date BETWEEN :from AND :to
          AND LOWER(TRIM(ct.code)) = LOWER(:cargoCode)
        GROUP BY 1, 2, 3, 4, 5
        """, nativeQuery = true)
    List<Object[]> sumTonByMonth(@Param("cargoCode") String cargoCode, @Param("from") LocalDate from, @Param("to") LocalDate to);
}
