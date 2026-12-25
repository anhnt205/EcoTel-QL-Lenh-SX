package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.IntegrationToken;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Modifying;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDateTime;
import java.util.List;
import java.util.Optional;

@Repository
public interface IntegrationTokenRepository extends JpaRepository<IntegrationToken, Long> {

    Optional<IntegrationToken> findByTokenHash(String tokenHash);

    List<IntegrationToken> findAllByOrderByCreatedAtDescIdDesc();

    /** Token còn hiệu lực (chưa thu hồi, chưa hết hạn) — dùng khi "Sinh lại" thu hồi hết token cũ. */
    @Query("select t from IntegrationToken t where t.revokedAt is null and t.expiresAt > :now")
    List<IntegrationToken> findActive(@Param("now") LocalDateTime now);

    /** Ghi "dùng lần cuối" bằng 1 câu lệnh nhẹ (không đọc-sửa-ghi cả dòng); gọi thưa — xem IntegrationTokenService. */
    @Modifying
    @Query("update IntegrationToken t set t.lastUsedAt = :at where t.id = :id")
    int touch(@Param("id") Long id, @Param("at") LocalDateTime at);
}
