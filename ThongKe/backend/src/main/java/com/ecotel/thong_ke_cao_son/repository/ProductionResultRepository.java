package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ProductionResult;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface ProductionResultRepository extends JpaRepository<ProductionResult, Long> {

    /**
     * Tổng TĐ.tanL1 (= TĐ.Tổng m3 × Thể trọng TĐ) và TĐ.tkmL1 (= TĐ.tanL1 × Cung độ toàn tuyến) theo (khoá, sản phẩm nghiệm thu)
     * trong khoảng ngày — mẫu số của HS.Tdia.Tan / HS.Tdia.Tkm ở báo cáo Thống kê sản lượng. Trả [khoá, SPNT, Σ tanL1, Σ tkmL1].
     */
    @Query(value = """
        SELECT p.seam_group_excavator_key, p.acceptance_product,
               SUM(COALESCE(p.survey_m3, 0) * COALESCE(p.bulk_density_used, 0)),
               SUM(COALESCE(p.survey_m3, 0) * COALESCE(p.bulk_density_used, 0) * COALESCE(t.total_route_distance_km, 0))
        FROM production_results p
        JOIN transport_report_trips t ON t.id = p.transport_trip_id
        WHERE p.production_date BETWEEN :from AND :to
        GROUP BY p.seam_group_excavator_key, p.acceptance_product
        """, nativeQuery = true)
    List<Object[]> sumTdL1ByKey(@Param("from") java.time.LocalDate from, @Param("to") java.time.LocalDate to);

    @Query("""
        SELECT r FROM ProductionResult r
        WHERE r.reportPeriod.id = :periodId
          AND (:keyword IS NULL OR :keyword = ''
               OR LOWER(r.seamGroupExcavatorKey) LIKE LOWER(CONCAT('%', :keyword, '%'))
               OR LOWER(COALESCE(r.acceptanceProduct, '')) LIKE LOWER(CONCAT('%', :keyword, '%')))
        """)
    Page<ProductionResult> search(@Param("periodId") Long periodId,
                                  @Param("keyword") String keyword,
                                  Pageable pageable);

    /**
     * Toàn bộ dòng của một kỳ, nạp sẵn ngữ cảnh chuyến.
     *
     * <p>Màn báo cáo hiện tên xe / máy xúc / khu vực chứ không hiện id, nên
     * không JOIN FETCH thì mỗi dòng sinh thêm cả chục truy vấn con.
     */
    @Query("""
        SELECT r FROM ProductionResult r
        JOIN FETCH r.transportTrip t
        JOIN FETCH t.transportReport rep
        LEFT JOIN FETCH rep.shift
        LEFT JOIN FETCH rep.vehicle
        LEFT JOIN FETCH t.excavator
        LEFT JOIN FETCH t.excavationArea
        LEFT JOIN FETCH t.loadingPoint
        LEFT JOIN FETCH t.unloadingPoint
        LEFT JOIN FETCH t.cargoType
        LEFT JOIN FETCH t.cargoGroup
        WHERE r.reportPeriod.id = :periodId
        ORDER BY r.productionDate, r.id
        """)
    List<ProductionResult> findAllByPeriod(@Param("periodId") Long periodId);

    /**
     * Toàn bộ dòng có ngày sản xuất trong khoảng — KHÔNG phụ thuộc kỳ. Cho màn xem Báo cáo thống kê
     * (bảng thống kê sau khi đã có số liệu); nạp sẵn ngữ cảnh chuyến như {@link #findAllByPeriod}.
     */
    @Query("""
        SELECT r FROM ProductionResult r
        JOIN FETCH r.transportTrip t
        JOIN FETCH t.transportReport rep
        LEFT JOIN FETCH rep.shift
        LEFT JOIN FETCH rep.vehicle
        LEFT JOIN FETCH t.excavator
        LEFT JOIN FETCH t.excavationArea
        LEFT JOIN FETCH t.loadingPoint lp
        LEFT JOIN FETCH lp.seamGroup
        LEFT JOIN FETCH t.unloadingPoint
        LEFT JOIN FETCH t.cargoType
        LEFT JOIN FETCH t.cargoGroup
        WHERE r.productionDate BETWEEN :fromDate AND :toDate
        ORDER BY r.productionDate, r.id
        """)
    List<ProductionResult> findAllByProductionDateBetween(@Param("fromDate") java.time.LocalDate fromDate,
                                                          @Param("toDate") java.time.LocalDate toDate);

    @Modifying
    @Query("DELETE FROM ProductionResult r WHERE r.reportPeriod.id = :periodId")
    int deleteByPeriod(@Param("periodId") Long periodId);

    /** Kỳ đã có kết quả sản lượng chưa. */
    boolean existsByReportPeriod_Id(Long periodId);

    /** Xoá MỌI kết quả có ngày sản xuất trong khoảng (gắn kỳ hay không) — trước khi tính lại theo tháng (2026-11-30). */
    @Modifying
    @Query("DELETE FROM ProductionResult r WHERE r.productionDate BETWEEN :fromDate AND :toDate")
    int deleteByProductionDateBetween(@Param("fromDate") java.time.LocalDate fromDate,
                                      @Param("toDate") java.time.LocalDate toDate);

    /**
     * Khoảng ngày đã có kết quả tính THEO THÁNG (không gắn kỳ) chưa — lượt tính bù lúc khởi động tính tháng CHƯA có,
     * kể cả tháng chỉ có kết quả cũ gắn kỳ (chuyển sang theo tháng để xoá kỳ không làm mất sản lượng) (2026-11-30).
     */
    boolean existsByProductionDateBetweenAndReportPeriodIsNull(java.time.LocalDate fromDate, java.time.LocalDate toDate);
}
