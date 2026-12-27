package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;

import java.time.LocalDateTime;

/** Một chỗ ký của một lần trình ký (V71). Trạng thái: PENDING, SIGNED, REJECTED. {@code ord} = chỗ ký đánh dấu trong tờ báo cáo. */
@Entity
@Table(name = "report_sign_tasks")
@Getter
@Setter
@NoArgsConstructor
public class ReportSignTask {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "report_sign_task_seq")
    @SequenceGenerator(name = "report_sign_task_seq", sequenceName = "report_sign_task_seq", allocationSize = 50)
    private Long id;

    @ManyToOne(fetch = FetchType.LAZY, optional = false)
    @JoinColumn(name = "request_id", nullable = false)
    private ReportSignRequest request;

    @Column(name = "ord", nullable = false)
    private int ord;

    @Column(name = "title", length = 300)
    private String title;

    @Column(name = "signer_sub", nullable = false)
    private long signerSub;

    @Column(name = "signer_name", nullable = false, length = 200)
    private String signerName;

    @Column(name = "signer_position", length = 200)
    private String signerPosition;

    @Column(name = "status", nullable = false, length = 20)
    private String status;

    @Column(name = "acted_at")
    private LocalDateTime actedAt;

    @Column(name = "note", length = 500)
    private String note;

    /** Ảnh chữ ký chụp lại lúc ký — đổi chữ ký về sau không làm đổi biên bản đã ký. */
    @Column(name = "signature", columnDefinition = "text")
    private String signature;
}
