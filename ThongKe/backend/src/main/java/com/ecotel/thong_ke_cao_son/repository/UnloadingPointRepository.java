package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.EntityGraph;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface UnloadingPointRepository extends JpaRepository<UnloadingPoint, Long> {

    Optional<UnloadingPoint> findByCode(String code);

    java.util.List<UnloadingPoint> findAllByCodeIgnoreCase(String code);

    /** Dùng khi nhập Excel — file chỉ có TÊN, không có id. */
    Optional<UnloadingPoint> findByName(String name);

    /** Mọi mục mang tên này — nhập Excel chỉ nhận tên khi DUY NHẤT (2026-12-08, CatalogLookup). */
    java.util.List<UnloadingPoint> findAllByName(String name);

    boolean existsByCodeAndIdNot(String code, Long id);

    // EntityGraph: nạp sẵn nhóm kho nhập / tầng nhập của cả trang bằng 1 truy vấn (tránh N+1 khi map tên).
    @EntityGraph(attributePaths = {"warehouseImportGroup", "importFloor"})
    @Query("""
        SELECT a FROM UnloadingPoint a
        LEFT JOIN a.warehouseImportGroup wig
        LEFT JOIN a.importFloor ifl
        WHERE :keyword IS NULL OR :keyword = ''
           OR LOWER(a.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(a.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(COALESCE(wig.name, '')) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(COALESCE(ifl.name, '')) LIKE LOWER(CONCAT('%', :keyword, '%'))
        """)
    Page<UnloadingPoint> search(@Param("keyword") String keyword, Pageable pageable);
}
