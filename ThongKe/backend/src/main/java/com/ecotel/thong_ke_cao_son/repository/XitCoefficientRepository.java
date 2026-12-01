package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.XitCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public interface XitCoefficientRepository extends JpaRepository<XitCoefficient, Long> {

    @Query("""
        SELECT c FROM XitCoefficient c
        WHERE c.unloadingPoint.id = :unloadingPointId
          AND c.effectiveFrom <= :monthStart AND c.effectiveTo >= :monthStart
        ORDER BY c.effectiveFrom DESC
        """)
    List<XitCoefficient> findCovering(@Param("unloadingPointId") Long unloadingPointId,
                                      @Param("monthStart") LocalDate monthStart);

    @Query("""
        SELECT c FROM XitCoefficient c
        WHERE c.unloadingPoint.id = :unloadingPointId
          AND c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<XitCoefficient> findOverlapping(@Param("unloadingPointId") Long unloadingPointId, @Param("from") LocalDate from,
                                         @Param("to") LocalDate to, @Param("excludeId") Long excludeId);
}
