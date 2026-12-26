package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ExcavatorProductivity;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;

@Repository
public interface ExcavatorProductivityRepository extends JpaRepository<ExcavatorProductivity, Long> {

    @Query("""
        SELECT p FROM ExcavatorProductivity p
        WHERE p.excavatorType.id = :typeId
          AND p.effectiveFrom <= :to AND p.effectiveTo >= :from
          AND (:excludeId IS NULL OR p.id <> :excludeId)
        """)
    List<ExcavatorProductivity> findOverlapping(@Param("typeId") Long typeId, @Param("from") LocalDate from,
                                                @Param("to") LocalDate to, @Param("excludeId") Long excludeId);
}
