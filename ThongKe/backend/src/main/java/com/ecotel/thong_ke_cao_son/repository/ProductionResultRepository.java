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

    /** Màn "Áp Tkm": {khoá, SPNT, Σ Tổng m3, Σ TĐ.tanL1, Σ TĐ.tkmL1} của tháng — gom ngay ở CSDL (một tháng hàng chục nghìn dòng). */
    @Query("""
            SELECT r.seamGroupExcavatorKey, r.acceptanceProduct, SUM(r.totalM3), SUM(r.tdTonL1), SUM(r.tdTkmL1)
            FROM ProductionResult r
            WHERE r.reportPeriod IS NULL AND r.productionDate BETWEEN :fromDate AND :toDate
            GROUP BY r.seamGroupExcavatorKey, r.acceptanceProduct
            """)
    List<Object[]> sumL1ByKey(@Param("fromDate") java.time.LocalDate fromDate, @Param("toDate") java.time.LocalDate toDate);

    /** Còn dòng tính theo công thức trắc địa cũ (có TĐ.Tổng m3 nhưng chưa lưu TĐ.tanL1 — trước 2026-12-23) trong khoảng ngày. */
    boolean existsByProductionDateBetweenAndSurveyM3IsNotNullAndTdTonL1IsNull(java.time.LocalDate fromDate, java.time.LocalDate toDate);

    /** Còn dòng chưa lưu Tổng KLVC (tấn) trước khi nhân Hệ số than nhập kho (tính trước 2026-12-24) trong khoảng ngày. */
    boolean existsByProductionDateBetweenAndTotalTonIsNotNullAndTotalTonBeforeCoalIsNull(java.time.LocalDate fromDate, java.time.LocalDate toDate);

    /** Còn dòng có TĐ.Tổng m3 chưa làm tròn 3 chữ số thập phân (tính trước 2026-12-23 chiều) trong khoảng ngày. */
    @Query(value = """
            SELECT EXISTS (SELECT 1 FROM production_results r
                           WHERE r.production_date BETWEEN :fromDate AND :toDate
                             AND r.survey_m3 IS NOT NULL AND r.survey_m3 <> ROUND(r.survey_m3, 3))
            """, nativeQuery = true)
    boolean existsUnroundedSurveyM3(@Param("fromDate") java.time.LocalDate fromDate,
                                    @Param("toDate") java.time.LocalDate toDate);

    /** Còn dòng có Tổng m3 lẻ hơn 3 chữ số (dòng DaXit.NK tính trước 2026-12-28) trong khoảng ngày. */
    @Query(value = """
            SELECT EXISTS (SELECT 1 FROM production_results r
                           WHERE r.production_date BETWEEN :fromDate AND :toDate
                             AND r.total_m3 IS NOT NULL AND r.total_m3 <> ROUND(r.total_m3, 3))
            """, nativeQuery = true)
    boolean existsUnroundedTotalM3(@Param("fromDate") java.time.LocalDate fromDate,
                                   @Param("toDate") java.time.LocalDate toDate);
}
