package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import com.ecotel.thong_ke_cao_son.model.DeptEntry;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Collection;
import java.util.Optional;

/** CRUD của Nhập liệu phân xưởng. Truy vấn LỌC / SẮP / PHÂN TRANG nằm ở {@link DeptEntryGridRepository} (SQL, theo cột JSON). */
@Repository
public interface DeptEntryRepository extends JpaRepository<DeptEntry, Long> {

    Optional<DeptEntry> findByIdAndKind(Long id, DeptEntryKind kind);

    /** Xoá THẬT, chỉ các dòng đúng {@code kind} (id của loại khác bị bỏ qua). Trả số dòng đã xoá. */
    @Modifying(flushAutomatically = true, clearAutomatically = true)
    @Query("delete from DeptEntry e where e.kind = :kind and e.id in :ids")
    int deleteByKindAndIds(@Param("kind") DeptEntryKind kind, @Param("ids") Collection<Long> ids);
}
