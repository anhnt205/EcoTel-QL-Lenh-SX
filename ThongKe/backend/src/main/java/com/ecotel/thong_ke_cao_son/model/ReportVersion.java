package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/** Một phiên bản báo cáo đã lưu (Ver.01, 02… theo thứ tự tạo trong tháng) — V30. */
@Entity
@Table(name = "report_versions")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ReportVersion {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "report_version_seq")
    @SequenceGenerator(name = "report_version_seq", sequenceName = "report_version_seq", allocationSize = 50)
    private Long id;

    @Column(name = "report_key", nullable = false, length = 60)
    private String reportKey;

    /** "yyyy-MM" */
    @Column(name = "period", nullable = false, length = 7)
    private String period;

    @Column(name = "version", nullable = false)
    private int version;

    /** Chữ + người ký (cùng dạng với {@link ReportDocument#getData()}). */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "data", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> data = new LinkedHashMap<>();

    /** Ảnh chụp lúc lưu: số liệu từng dòng + bộ lọc — để Xem lại đúng như đã lưu dù số Vận tải sau đó đổi. */
    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "snapshot", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> snapshot = new LinkedHashMap<>();

    @Column(name = "created_by_name")
    private String createdByName;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
