package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.CargoType;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface CargoTypeRepository extends JpaRepository<CargoType, Long> {

    @Query("""
        SELECT ct FROM CargoType ct
        WHERE :keyword IS NULL OR :keyword = ''
           OR LOWER(ct.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(ct.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
        """)
    Page<CargoType> search(@Param("keyword") String keyword, Pageable pageable);

    List<CargoType> findByCargoGroupId(Long cargoGroupId);

    Optional<CargoType> findByName(String name);

    /** Mọi mục mang tên này — nhập Excel chỉ nhận tên khi DUY NHẤT (2026-12-08, CatalogLookup). */
    java.util.List<CargoType> findAllByName(String name);

    Optional<CargoType> findByCode(String code);

    /** Nạp Excel: so mã không phân biệt hoa/thường, bỏ khoảng trắng và dấu chấm cuối, coi «Ð» (U+00D0) như «Đ» (U+0110). */
    @org.springframework.data.jpa.repository.Query(value = "select * from cargo_types x where lower(regexp_replace(regexp_replace(replace(replace(x.code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', '')) = lower(regexp_replace(regexp_replace(replace(replace(:code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', ''))", nativeQuery = true)
    java.util.List<CargoType> findAllByCodeIgnoreCase(@org.springframework.data.repository.query.Param("code") String code);

    boolean existsByCodeAndIdNot(String code, Long id);

}
