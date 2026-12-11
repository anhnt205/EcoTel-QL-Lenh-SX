package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ReportDocument;
import org.springframework.data.jpa.repository.JpaRepository;

import java.util.Optional;

public interface ReportDocumentRepository extends JpaRepository<ReportDocument, Long> {

    /** Bản của đúng tháng đó, chưa có thì tháng gần nhất TRƯỚC nó (để mang chữ và người ký sang tháng mới). */
    Optional<ReportDocument> findFirstByReportKeyAndPeriodLessThanEqualOrderByPeriodDesc(String reportKey, String period);

    Optional<ReportDocument> findByReportKeyAndPeriod(String reportKey, String period);
}
