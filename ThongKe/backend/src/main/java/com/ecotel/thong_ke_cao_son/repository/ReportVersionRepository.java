package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ReportVersion;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;

import java.util.List;
import java.util.Optional;

public interface ReportVersionRepository extends JpaRepository<ReportVersion, Long> {

    List<ReportVersion> findByReportKeyOrderByCreatedAtDescIdDesc(String reportKey);

    List<ReportVersion> findByReportKeyAndPeriodOrderByVersionDesc(String reportKey, String period);

    Optional<ReportVersion> findByIdAndReportKey(Long id, String reportKey);

    /** Số phiên bản lớn nhất đang có của báo cáo trong tháng (0 nếu chưa có) — bản mới = số này + 1. */
    @Query("select coalesce(max(v.version), 0) from ReportVersion v where v.reportKey = :key and v.period = :period")
    int maxVersion(String key, String period);
}
