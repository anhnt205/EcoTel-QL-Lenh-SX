package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ReportHead;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ReportHeadRepository extends JpaRepository<ReportHead, Long> {

    Optional<ReportHead> findByCode(String code);

    /** Dùng khi nhập Excel — file chỉ có TÊN, không có id. */
    Optional<ReportHead> findByName(String name);

    boolean existsByCodeAndIdNot(String code, Long id);

    @Query("""
        SELECT g FROM ReportHead g
        WHERE :keyword IS NULL OR :keyword = ''
           OR LOWER(g.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(g.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(g.groupName) LIKE LOWER(CONCAT('%', :keyword, '%'))
        """)
    Page<ReportHead> search(@Param("keyword") String keyword, Pageable pageable);
}
