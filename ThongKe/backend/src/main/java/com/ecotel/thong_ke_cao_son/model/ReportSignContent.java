package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;

/** Tờ báo cáo (HTML tĩnh) lúc trình ký (V71). */
@Entity
@Table(name = "report_sign_contents")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class ReportSignContent {

    @Id
    @Column(name = "request_id")
    private Long requestId;

    @Column(name = "html", nullable = false, columnDefinition = "text")
    private String html;
}
