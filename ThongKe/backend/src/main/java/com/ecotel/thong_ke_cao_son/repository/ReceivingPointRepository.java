package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ReceivingPoint;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface ReceivingPointRepository extends JpaRepository<ReceivingPoint, Long> {

    Optional<ReceivingPoint> findByCode(String code);

    java.util.List<ReceivingPoint> findAllByCodeIgnoreCase(String code);

    /** Dùng khi nhập Excel — file chỉ có TÊN, không có id. */
    Optional<ReceivingPoint> findByName(String name);

    /** Mọi mục mang tên này — nhập Excel chỉ nhận tên khi DUY NHẤT (2026-12-08, CatalogLookup). */
    java.util.List<ReceivingPoint> findAllByName(String name);

    boolean existsByCodeAndIdNot(String code, Long id);

    // EntityGraph: nạp sẵn nhóm vỉa / nhóm kho xuất của cả trang bằng 1 truy vấn (tránh N+1 khi map tên).
    @EntityGraph(attributePaths = {"seamGroup", "warehouseExportGroup"})
    @Query("""
        SELECT p FROM ReceivingPoint p
        LEFT JOIN p.seamGroup sg
        LEFT JOIN p.warehouseExportGroup weg
        WHERE :keyword IS NULL OR :keyword = ''
           OR LOWER(p.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(p.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(COALESCE(sg.name, '')) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(COALESCE(weg.name, '')) LIKE LOWER(CONCAT('%', :keyword, '%'))
        """)
    Page<ReceivingPoint> search(@Param("keyword") String keyword, Pageable pageable);
}
