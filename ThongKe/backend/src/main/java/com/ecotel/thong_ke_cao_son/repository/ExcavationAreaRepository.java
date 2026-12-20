package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface ExcavationAreaRepository extends JpaRepository<ExcavationArea, Long> {

    Optional<ExcavationArea> findByCode(String code);

    /** Nạp Excel: so mã không phân biệt hoa/thường, bỏ khoảng trắng và dấu chấm cuối, coi «Ð» (U+00D0) như «Đ» (U+0110). */
    @org.springframework.data.jpa.repository.Query(value = "select * from excavation_areas x where lower(regexp_replace(regexp_replace(replace(replace(x.code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', '')) = lower(regexp_replace(regexp_replace(replace(replace(:code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', ''))", nativeQuery = true)
    java.util.List<ExcavationArea> findAllByCodeIgnoreCase(@org.springframework.data.repository.query.Param("code") String code);

    /** Dùng khi nhập Excel — file chỉ có TÊN, không có id. */
    Optional<ExcavationArea> findByName(String name);

    /** Mọi mục mang tên này — nhập Excel chỉ nhận tên khi DUY NHẤT (2026-12-08, CatalogLookup). */
    java.util.List<ExcavationArea> findAllByName(String name);

    boolean existsByCodeAndIdNot(String code, Long id);

    @Query("""
        SELECT a FROM ExcavationArea a
        WHERE :keyword IS NULL OR :keyword = ''
           OR LOWER(a.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(a.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
        """)
    Page<ExcavationArea> search(@Param("keyword") String keyword, Pageable pageable);
}
