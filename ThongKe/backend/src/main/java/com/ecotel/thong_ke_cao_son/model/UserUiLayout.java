package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.Column;
import jakarta.persistence.Entity;
import jakarta.persistence.Id;
import jakarta.persistence.IdClass;
import jakarta.persistence.Table;
import lombok.AllArgsConstructor;
import lombok.EqualsAndHashCode;
import lombok.Getter;
import lombok.NoArgsConstructor;
import lombok.Setter;

import java.io.Serializable;
import java.time.LocalDateTime;

/** Bố cục giao diện (vd thứ tự cột bảng nhập liệu) của MỘT tài khoản — xem V16__user_ui_layouts.sql (2026-12-04). */
@Entity
@Table(name = "user_ui_layouts")
@IdClass(UserUiLayout.Key.class)
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class UserUiLayout {

    @Id
    @Column(name = "user_id", length = 100)
    private String userId;

    @Id
    @Column(name = "layout_key", length = 100)
    private String layoutKey;

    @Column(name = "layout_value", columnDefinition = "text")
    private String value;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    @Getter
    @Setter
    @NoArgsConstructor
    @AllArgsConstructor
    @EqualsAndHashCode
    public static class Key implements Serializable {
        private String userId;
        private String layoutKey;
    }
}
