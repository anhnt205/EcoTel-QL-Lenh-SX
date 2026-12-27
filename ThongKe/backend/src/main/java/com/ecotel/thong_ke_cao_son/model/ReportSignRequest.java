package com.ecotel.thong_ke_cao_son.model;

import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.BatchSize;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

/** Một lần trình ký báo cáo (V71). Trạng thái: PENDING, SIGNED, REJECTED, CANCELLED. */
@Entity
@Table(name = "report_sign_requests")
@Getter
@Setter
@NoArgsConstructor
public class ReportSignRequest {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "report_sign_request_seq")
    @SequenceGenerator(name = "report_sign_request_seq", sequenceName = "report_sign_request_seq", allocationSize = 50)
    private Long id;

    @Column(name = "title", nullable = false, length = 300)
    private String title;

    @Column(name = "status", nullable = false, length = 20)
    private String status;

    @Column(name = "created_by_sub", nullable = false)
    private long createdBySub;

    @Column(name = "created_by_name", length = 200)
    private String createdByName;

    @Column(name = "created_at", nullable = false)
    private LocalDateTime createdAt;

    @Column(name = "completed_at")
    private LocalDateTime completedAt;

    /** Ký theo thứ tự (V72): người trước ký xong thì người sau mới được ký. */
    @Column(name = "sequential", nullable = false)
    private boolean sequential;

    @OneToMany(mappedBy = "request", cascade = CascadeType.ALL, orphanRemoval = true)
    @OrderBy("ord")
    @BatchSize(size = 100)
    private List<ReportSignTask> tasks = new ArrayList<>();
}
