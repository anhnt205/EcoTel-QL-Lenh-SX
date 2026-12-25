package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.GeneratedValue;
import jakarta.persistence.GenerationType;
import jakarta.persistence.Id;
import jakarta.persistence.Table;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.time.LocalDateTime;

/**
 * Token LIÊN THÔNG chỉ-đọc cấp cho Điều phối (2026-12-26) — xem V64__integration_tokens.sql, {@code IntegrationTokenService}.
 * KHÔNG lưu token rõ: chỉ {@link #tokenHash} (SHA-256 hex) và {@link #tokenPrefix} (vài ký tự đầu để nhận ra token nào).
 */
@Entity
@Table(name = "integration_tokens")
@Getter
@Setter
@NoArgsConstructor
public class IntegrationToken {

    @Id
    @GeneratedValue(strategy = GenerationType.IDENTITY)
    private Long id;

    @Column(name = "name", nullable = false, length = 150)
    private String name;

    @Column(name = "token_hash", nullable = false, length = 64, unique = true)
    private String tokenHash;

    @Column(name = "token_prefix", nullable = false, length = 16)
    private String tokenPrefix;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "created_by", length = 150)
    private String createdBy;

    @Column(name = "expires_at", nullable = false)
    private LocalDateTime expiresAt;

    @Column(name = "revoked_at")
    private LocalDateTime revokedAt;

    @Column(name = "revoked_by", length = 150)
    private String revokedBy;

    @Column(name = "last_used_at")
    private LocalDateTime lastUsedAt;
}
