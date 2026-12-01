package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.MudSplitCoefficient;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public interface MudSplitCoefficientRepository extends JpaRepository<MudSplitCoefficient, Long> {

    @Query("""
        SELECT c FROM MudSplitCoefficient c
        WHERE c.vehicle.id = :vehicleId AND c.cargoType.id = :cargoTypeId
          AND c.effectiveFrom <= :monthStart AND c.effectiveTo >= :monthStart
        ORDER BY c.effectiveFrom DESC
        """)
    List<MudSplitCoefficient> findCovering(@Param("vehicleId") Long vehicleId, @Param("cargoTypeId") Long cargoTypeId,
                                           @Param("monthStart") LocalDate monthStart);

    @Query("""
        SELECT c FROM MudSplitCoefficient c
        WHERE c.vehicle.id = :vehicleId AND c.cargoType.id = :cargoTypeId
          AND c.effectiveFrom <= :to AND c.effectiveTo >= :from
          AND (:excludeId IS NULL OR c.id <> :excludeId)
        """)
    List<MudSplitCoefficient> findOverlapping(@Param("vehicleId") Long vehicleId, @Param("cargoTypeId") Long cargoTypeId,
                                              @Param("from") LocalDate from, @Param("to") LocalDate to,
                                              @Param("excludeId") Long excludeId);
}
