package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.IntegrationToken;
import com.ecotel.thong_ke_cao_son.repository.IntegrationTokenRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.nio.charset.StandardCharsets;
import java.security.MessageDigest;
import java.security.NoSuchAlgorithmException;
import java.security.SecureRandom;
import java.time.Duration;
import java.time.LocalDateTime;
import java.util.Base64;
import java.util.HexFormat;
import java.util.List;
import java.util.Optional;

/**
 * Token LIÊN THÔNG chỉ-đọc cấp cho Điều phối (2026-12-26, chủ dự án: "thêm tab sinh token" — giống cách Quản lý tài sản cấp
 * token cho Điều phối). Điều phối ở máy khác dán token này để gọi 2 API đọc của Thống kê (xem {@code IntegrationTokenFilter}).
 *
 * <ul>
 *   <li>Định dạng: {@code tkx_} + 43 ký tự base64url (32 byte ngẫu nhiên, 256 bit).</li>
 *   <li>Chỉ lưu SHA-256 của token (đủ an toàn vì token ngẫu nhiên entropy cao); token rõ chỉ trả MỘT lần lúc sinh.</li>
 *   <li>Có hạn dùng (mặc định {@value #DEFAULT_DAYS} ngày, tối đa {@value #MAX_DAYS}); thu hồi được; ghi ai sinh/thu hồi lúc nào.</li>
 * </ul>
 */
@Service
@RequiredArgsConstructor
public class IntegrationTokenService {

    public static final String PREFIX = "tkx_";
    public static final int DEFAULT_DAYS = 365;
    public static final int MAX_DAYS = 730;
    /** Chỉ ghi "dùng lần cuối" khi lần ghi trước đã quá khoảng này — tránh 1 lần ghi DB cho mỗi request. */
    private static final Duration TOUCH_EVERY = Duration.ofMinutes(5);

    private static final SecureRandom RANDOM = new SecureRandom();

    private final IntegrationTokenRepository repository;

    /** Kết quả sinh token: {@code token} là bản rõ DUY NHẤT, không lấy lại được. */
    public record Generated(IntegrationToken entity, String token) {
    }

    @Transactional
    public Generated generate(String name, Integer expiresInDays, boolean revokeOthers, String actor) {
        String label = name == null ? "" : name.trim();
        if (label.isEmpty()) throw new BadRequestException("Nhập tên gợi nhớ cho token (vd: Điều phối bản thật).");
        if (label.length() > 150) throw new BadRequestException("Tên gợi nhớ tối đa 150 ký tự.");
        int days = expiresInDays == null ? DEFAULT_DAYS : expiresInDays;
        if (days < 1 || days > MAX_DAYS) {
            throw new BadRequestException("Thời hạn phải từ 1 đến " + MAX_DAYS + " ngày.");
        }
        LocalDateTime now = LocalDateTime.now();
        if (revokeOthers) {
            for (IntegrationToken t : repository.findActive(now)) {
                t.setRevokedAt(now);
                t.setRevokedBy(actor);
            }
        }
        byte[] bytes = new byte[32];
        RANDOM.nextBytes(bytes);
        String token = PREFIX + Base64.getUrlEncoder().withoutPadding().encodeToString(bytes);

        IntegrationToken e = new IntegrationToken();
        e.setName(label);
        e.setTokenHash(hash(token));
        e.setTokenPrefix(token.substring(0, PREFIX.length() + 4));
        e.setCreatedAt(now);
        e.setCreatedBy(actor);
        e.setExpiresAt(now.plusDays(days));
        return new Generated(repository.save(e), token);
    }

    @Transactional
    public IntegrationToken revoke(Long id, String actor) {
        IntegrationToken e = repository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy token"));
        if (e.getRevokedAt() == null) {
            e.setRevokedAt(LocalDateTime.now());
            e.setRevokedBy(actor);
        }
        return e;
    }

    @Transactional(readOnly = true)
    public List<IntegrationToken> list() {
        return repository.findAllByOrderByCreatedAtDescIdDesc();
    }

    /** Token rõ → bản ghi còn hiệu lực (chưa thu hồi, chưa hết hạn); không khớp/hết hạn/thu hồi → rỗng. */
    @Transactional
    public Optional<IntegrationToken> authenticate(String rawToken) {
        if (rawToken == null || !rawToken.startsWith(PREFIX) || rawToken.length() > 200) return Optional.empty();
        Optional<IntegrationToken> found = repository.findByTokenHash(hash(rawToken));
        if (found.isEmpty()) return Optional.empty();
        IntegrationToken t = found.get();
        LocalDateTime now = LocalDateTime.now();
        if (!isActive(t, now)) return Optional.empty();
        if (t.getLastUsedAt() == null || t.getLastUsedAt().isBefore(now.minus(TOUCH_EVERY))) {
            repository.touch(t.getId(), now);
        }
        return found;
    }

    public static boolean isActive(IntegrationToken t, LocalDateTime now) {
        return t.getRevokedAt() == null && t.getExpiresAt() != null && t.getExpiresAt().isAfter(now);
    }

    /** ACTIVE / EXPIRED / REVOKED — thu hồi ưu tiên hơn hết hạn. */
    public static String status(IntegrationToken t, LocalDateTime now) {
        if (t.getRevokedAt() != null) return "REVOKED";
        return isActive(t, now) ? "ACTIVE" : "EXPIRED";
    }

    static String hash(String token) {
        try {
            byte[] d = MessageDigest.getInstance("SHA-256").digest(token.getBytes(StandardCharsets.UTF_8));
            return HexFormat.of().formatHex(d);
        } catch (NoSuchAlgorithmException e) {
            throw new IllegalStateException(e);
        }
    }
}
