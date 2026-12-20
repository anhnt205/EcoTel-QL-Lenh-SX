package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.SurveyStandard;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

@Repository
public interface SurveyStandardRepository extends JpaRepository<SurveyStandard, Long> {

    @Query("""
        SELECT s FROM SurveyStandard s
        WHERE (:catalogType IS NULL OR s.catalogType = :catalogType)
          AND (:keyword IS NULL OR :keyword = ''
               OR LOWER(s.seamGroupExcavatorKey) LIKE LOWER(CONCAT('%', :keyword, '%'))
               OR LOWER(COALESCE(s.earthAcceptanceProduct, '')) LIKE LOWER(CONCAT('%', :keyword, '%'))
               OR LOWER(COALESCE(s.coalAcceptanceProduct, '')) LIKE LOWER(CONCAT('%', :keyword, '%')))
        """)
    Page<SurveyStandard> search(@Param("catalogType") SurveyStandard.CatalogType catalogType,
                                @Param("keyword") String keyword,
                                Pageable pageable);

    /** Chồng khoảng hiệu lực trên cùng một {@code (catalogType, khoá)}. */
    @Query("""
        SELECT s FROM SurveyStandard s
        WHERE s.catalogType = :catalogType
          AND s.seamGroupExcavatorKey = :key
          AND s.effectiveFrom <= :toDate
          AND s.effectiveTo   >= :fromDate
          AND (:selfId IS NULL OR s.id <> :selfId)
        """)
    List<SurveyStandard> findOverlapping(
            @Param("catalogType") SurveyStandard.CatalogType catalogType,
            @Param("key") String key,
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("selfId") Long selfId);

    @Query("""
        SELECT s FROM SurveyStandard s
        WHERE s.catalogType = :catalogType
          AND s.seamGroupExcavatorKey = :key
          AND s.effectiveFrom <= :date
          AND s.effectiveTo   >= :date
        """)
    Optional<SurveyStandard> findEffective(
            @Param("catalogType") SurveyStandard.CatalogType catalogType,
            @Param("key") String key,
            @Param("date") LocalDate date);

    /** Các khoá đã khai báo — dùng cho gợi ý khi nhập dòng mới. */
    @Query("""
        SELECT DISTINCT s.seamGroupExcavatorKey FROM SurveyStandard s
        ORDER BY s.seamGroupExcavatorKey
        """)
    List<String> findDistinctKeys();

    /** STD hiệu lực trong một tháng (hiệu lực giao với [monthStart, monthEnd]) — các dòng của báo cáo Áp Trắc Địa. */
    List<SurveyStandard> findByEffectiveFromLessThanEqualAndEffectiveToGreaterThanEqual(LocalDate monthEnd, LocalDate monthStart);

    /** Tra "Máy xúc" hiển thị theo khoá — dùng cho báo cáo Áp Trắc Địa. */
    List<SurveyStandard> findBySeamGroupExcavatorKeyIn(List<String> keys);

    /**
     * Mọi dạng của khoá khi dấu chấm cuối đoạn có / không (2026-12-21, chủ dự án: "thể trọng có rồi đây"): chuyến Vận tải ghi máy xúc
     * "P19." nên khoá là "11._-180_P19._CS", còn STD khai "11._-180_P19_CS" — không khớp thì HSTĐ, Thể trọng của cả khoá để trống.
     * Dùng với {@link #findBySeamGroupExcavatorKeyIn} khi tra đúng khoá không ra. Khoá quá nhiều đoạn thì chỉ trả chính nó.
     */
    static java.util.Set<String> keyVariants(String key) {
        java.util.Set<String> out = new java.util.LinkedHashSet<>();
        if (key == null) return out;
        String[] parts = key.replace("._", "_").split("_", -1);
        if (parts.length > 12) {
            out.add(key);
            return out;
        }
        for (int mask = 0; mask < (1 << (parts.length - 1)); mask++) {
            StringBuilder sb = new StringBuilder(parts[0]);
            for (int i = 1; i < parts.length; i++) {
                if ((mask & (1 << (i - 1))) != 0) sb.append('.');
                sb.append('_').append(parts[i]);
            }
            out.add(sb.toString());
        }
        return out;
    }
}
