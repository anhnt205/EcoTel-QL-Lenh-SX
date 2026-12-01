package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.DdltCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public interface DdltCoefficientRepository extends JpaRepository<DdltCoefficient, Long> {

    @Query("""
        SELECT c FROM DdltCoefficient c
        WHERE c.cargoType.id = :cargoTypeId
          AND c.effectiveFrom <= :monthStart AND c.effectiveTo >= :monthStart
        ORDER BY c.effectiveFrom DESC
        """)
    List<DdltCoefficient> findCovering(@Param("cargoTypeId") Long cargoTypeId, @Param("monthStart") LocalDate monthStart);

    @Query("""
        SELECT c FROM DdltCoefficient c
        WHERE c.cargoType.id = :cargoTypeId
          AND c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<DdltCoefficient> findOverlapping(@Param("cargoTypeId") Long cargoTypeId, @Param("from") LocalDate from,
                                          @Param("to") LocalDate to, @Param("excludeId") Long excludeId);
}
