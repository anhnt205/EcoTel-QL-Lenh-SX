package com.ecotel.thong_ke_cao_son.dto.response;

import lombok.AccessLevel;
import lombok.Builder;
import lombok.Getter;
import lombok.experimental.FieldDefaults;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.Map;

@Getter
@Builder
@FieldDefaults(level = AccessLevel.PRIVATE)
public class DeptEntryResponse {
    Long id;
    /** SANG_TUYEN | KHOAN | CO_KHI | THE_KHO. */
    String kind;
    LocalDate reportDate;
    Long shiftId;
    /** Tên ca (số ca). */
    Integer shiftName;
    String note;
    Map<String, Object> data;
    LocalDateTime createdAt;
    LocalDateTime updatedAt;
    String createdByName;
}
