package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.CoalWarehouseCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;
import java.time.LocalDate;
import java.util.List;

@Repository
public interface CoalWarehouseCoefficientRepository extends JpaRepository<CoalWarehouseCoefficient, Long> {

    /** Các dòng có khoảng thời gian chồng lấn [from, to], loại trừ {@code excludeId} (null = không loại trừ). */
    @Query("""
        SELECT c FROM CoalWarehouseCoefficient c
        WHERE c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<CoalWarehouseCoefficient> findOverlapping(@Param("from") LocalDate from, @Param("to") LocalDate to,
                                                   @Param("excludeId") Long excludeId);
}
