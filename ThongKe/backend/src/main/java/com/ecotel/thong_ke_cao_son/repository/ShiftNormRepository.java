package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ShiftNorm;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public interface ShiftNormRepository extends JpaRepository<ShiftNorm, Long> {

    @Query("""
        SELECT c FROM ShiftNorm c
        WHERE c.excavator.id = :excavatorId
          AND c.effectiveFrom <= :monthStart AND c.effectiveTo >= :monthStart
        ORDER BY c.effectiveFrom DESC
        """)
    List<ShiftNorm> findCovering(@Param("excavatorId") Long excavatorId, @Param("monthStart") LocalDate monthStart);

    @Query("""
        SELECT c FROM ShiftNorm c
        WHERE c.excavator.id = :excavatorId
          AND c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<ShiftNorm> findOverlapping(@Param("excavatorId") Long excavatorId, @Param("from") LocalDate from,
                                    @Param("to") LocalDate to, @Param("excludeId") Long excludeId);
}
