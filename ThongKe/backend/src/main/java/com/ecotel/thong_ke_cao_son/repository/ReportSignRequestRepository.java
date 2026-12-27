package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ReportSignRequest;
import jakarta.persistence.LockModeType;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Lock;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.util.List;
import java.util.Optional;

public interface ReportSignRequestRepository extends JpaRepository<ReportSignRequest, Long> {

    /** Khoá dòng khi ký / từ chối / huỷ: hai người ký cuối cùng bấm cùng lúc vẫn chốt đúng trạng thái. */
    @Lock(LockModeType.PESSIMISTIC_WRITE)
    @Query("select r from ReportSignRequest r where r.id = :id")
    Optional<ReportSignRequest> lockById(@Param("id") Long id);

    List<ReportSignRequest> findByCreatedBySubOrderByCreatedAtDescIdDesc(long createdBySub, Pageable pageable);

    @Query("select r from ReportSignRequest r where exists (select 1 from ReportSignTask t where t.request = r and t.signerSub = :sub) "
            + "order by r.createdAt desc, r.id desc")
    List<ReportSignRequest> findForSigner(@Param("sub") long sub, Pageable pageable);
}
