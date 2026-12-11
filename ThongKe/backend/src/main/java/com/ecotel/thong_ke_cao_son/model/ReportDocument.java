package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/** Chữ ngoài bảng + người ký của một báo cáo trong một tháng (JSON, giao diện quyết định các ô) — V27. */
@Entity
@Table(name = "report_documents")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ReportDocument {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "report_document_seq")
    @SequenceGenerator(name = "report_document_seq", sequenceName = "report_document_seq", allocationSize = 50)
    private Long id;

    @Column(name = "report_key", nullable = false, length = 60)
    private String reportKey;

    /** "yyyy-MM" */
    @Column(name = "period", nullable = false, length = 7)
    private String period;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "data", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> data = new LinkedHashMap<>();

    @Column(name = "updated_by_name")
    private String updatedByName;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;
}
