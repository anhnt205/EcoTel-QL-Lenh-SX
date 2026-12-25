-- 2026-12-26 (chủ dự án: "thêm tab sinh token" cho Điều phối): token LIÊN THÔNG chỉ-đọc để một Điều phối ở máy khác
-- (bản thật chưa có Thống kê cùng máy) gọi 2 API đọc của Thống kê. Chỉ lưu BĂM SHA-256 của token — token rõ chỉ hiện
-- một lần lúc sinh. Có hạn dùng, thu hồi được, ghi ai sinh lúc nào. Xem IntegrationTokenService / IntegrationTokenFilter.
CREATE TABLE IF NOT EXISTS integration_tokens (
    id           bigserial PRIMARY KEY,
    name         varchar(150) NOT NULL,
    token_hash   char(64)     NOT NULL,
    token_prefix varchar(16)  NOT NULL,
    created_at   timestamp    NOT NULL,
    created_by   varchar(150),
    expires_at   timestamp    NOT NULL,
    revoked_at   timestamp,
    revoked_by   varchar(150),
    last_used_at timestamp
);

CREATE UNIQUE INDEX IF NOT EXISTS ux_integration_tokens_hash ON integration_tokens (token_hash);
