package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.math.BigDecimal;
import java.time.LocalDateTime;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class CoalCoefficientResponse {
    Long id;
    /** Cột "Thời gian": {@code MM/yyyy - MM/yyyy}, vd {@code 09/2026 - 12/2026}. */
    String period;
    /** Loại: "1" = khu vực xúc CS, "2" = khu vực xúc KC. */
    String type;
    BigDecimal thanTkeTruDa;
    BigDecimal kcs;
    /** Hệ số nhân thật sự dùng khi tính tấn than = KCS ÷ TKE trừ đá (6 số lẻ); null khi TKE trừ đá trống/0. Chỉ để hiển thị. */
    BigDecimal ratio;
    String note;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
}
