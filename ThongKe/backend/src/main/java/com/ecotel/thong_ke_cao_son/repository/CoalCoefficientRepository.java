package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.CoalCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface CoalCoefficientRepository extends JpaRepository<CoalCoefficient, Long> {

    /** Dòng của loại {@code type} có khoảng thời gian chứa ngày đầu tháng {@code monthStart}. */
    Optional<CoalCoefficient> findFirstByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqualOrderByEffectiveFromDesc(
            String type, LocalDate monthStart, LocalDate sameMonthStart);

    /** Các dòng CÙNG LOẠI khác {@code id} có khoảng thời gian chồng lấn [from, to]. */
    List<CoalCoefficient> findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqualAndIdNot(
            String type, LocalDate to, LocalDate from, Long id);

    /** Như trên nhưng không loại trừ dòng nào (thêm mới). */
    List<CoalCoefficient> findByTypeAndEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(
            String type, LocalDate to, LocalDate from);

    /** Các (năm, tháng, area_group, area_code) có kết quả sản lượng của chủng loại hàng trong khoảng ngày — để tự tạo dòng theo tháng (2026-12-24). */
    @org.springframework.data.jpa.repository.Query(value = """
        SELECT DISTINCT CAST(EXTRACT(YEAR FROM pr.production_date) AS int), CAST(EXTRACT(MONTH FROM pr.production_date) AS int), ea.area_group, ea.code
        FROM production_results pr
        JOIN transport_report_trips t ON t.id = pr.transport_trip_id
        JOIN cargo_types ct ON ct.id = t.cargo_type_id
        LEFT JOIN excavation_areas ea ON ea.id = t.excavation_area_id
        WHERE pr.production_date BETWEEN :from AND :to
          AND LOWER(TRIM(ct.code)) = LOWER(:cargoCode)
        """, nativeQuery = true)
    List<Object[]> monthAreas(@org.springframework.data.repository.query.Param("cargoCode") String cargoCode,
                              @org.springframework.data.repository.query.Param("from") LocalDate from,
                              @org.springframework.data.repository.query.Param("to") LocalDate to);

    /**
     * Khối lượng than SAU KHI TRỪ ĐÁ (2026-12-24, chủ dự án: "tke trừ đá = Khối lượng than sau khi trừ đá" — lấy ở Tổng KLVC (tấn) NKSXLĐ, tab Sản
     * lượng thống kê sau trừ đá) trong [from, to], CHƯA nhân Hệ số than nhập kho, gộp theo nhóm khu vực xúc: [area_group, area_code, SUM]. Kết quả
     * tính trước 2026-12-24 chưa có cột total_ton_before_coal thì lấy Tổng KLVC (tấn). Một truy vấn gộp (PERFORMANCE_CONVENTIONS).
     */
    @org.springframework.data.jpa.repository.Query(value = """
        SELECT ea.area_group, ea.code, SUM(COALESCE(pr.total_ton_before_coal, pr.total_ton))
        FROM production_results pr
        JOIN transport_report_trips t ON t.id = pr.transport_trip_id
        JOIN cargo_types ct ON ct.id = t.cargo_type_id
        LEFT JOIN excavation_areas ea ON ea.id = t.excavation_area_id
        WHERE pr.production_date BETWEEN :from AND :to
          AND LOWER(TRIM(ct.code)) = LOWER(:cargoCode)
        GROUP BY 1, 2
        """, nativeQuery = true)
    List<Object[]> sumAfterRockTon(@org.springframework.data.repository.query.Param("cargoCode") String cargoCode,
                                   @org.springframework.data.repository.query.Param("from") LocalDate from,
                                   @org.springframework.data.repository.query.Param("to") LocalDate to);
}
