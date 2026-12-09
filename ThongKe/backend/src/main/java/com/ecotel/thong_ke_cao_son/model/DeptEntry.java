package com.ecotel.thong_ke_cao_son.model;

import com.ecotel.thong_ke_cao_son.enums.DeptEntryKind;
import jakarta.persistence.*;
import lombok.*;
import org.hibernate.annotations.JdbcTypeCode;
import org.hibernate.type.SqlTypes;

import java.time.LocalDate;
import java.time.LocalDateTime;
import java.util.LinkedHashMap;
import java.util.Map;

/**
 * Một dòng Nhập liệu phân xưởng (Sàng tuyển tiêu thụ / Khoan / Cơ khí cầu đường) — xem V23__dept_entries.sql.
 * Các trường nghiệp vụ nằm trong {@link #data} (JSON) để đổi danh sách trường không cần migration.
 */
@Entity
@Table(name = "dept_entries")
@Getter
@Setter
@NoArgsConstructor
@AllArgsConstructor
public class DeptEntry {

    @Id
    @GeneratedValue(strategy = GenerationType.SEQUENCE, generator = "dept_entry_seq")
    @SequenceGenerator(name = "dept_entry_seq", sequenceName = "dept_entry_seq", allocationSize = 50)
    private Long id;

    @Enumerated(EnumType.STRING)
    @Column(name = "kind", nullable = false, length = 30)
    private DeptEntryKind kind;

    @Column(name = "report_date", nullable = false)
    private LocalDate reportDate;

    @ManyToOne(fetch = FetchType.LAZY)
    @JoinColumn(name = "shift_id")
    private Shift shift;

    @Column(name = "note", columnDefinition = "TEXT")
    private String note;

    @JdbcTypeCode(SqlTypes.JSON)
    @Column(name = "data", nullable = false, columnDefinition = "jsonb")
    private Map<String, Object> data = new LinkedHashMap<>();

    /** Người nhập (id tài khoản Thống kê) — null nếu không xác định được. */
    @Column(name = "created_by_id")
    private Long createdById;

    /** Nhãn "thẻ lương - Tên" của người nhập, chụp lúc nhập. */
    @Column(name = "created_by_name")
    private String createdByName;

    @Column(name = "created_at", updatable = false)
    private LocalDateTime createdAt;

    @Column(name = "updated_at")
    private LocalDateTime updatedAt;

    // Không dùng Spring Data auditing (ứng dụng không bật @EnableJpaAuditing) — tự đặt mốc thời gian lúc ghi.
    @PrePersist
    void onCreate() {
        LocalDateTime now = LocalDateTime.now();
        if (createdAt == null) createdAt = now;
        updatedAt = now;
    }

    @PreUpdate
    void onUpdate() {
        updatedAt = LocalDateTime.now();
    }
}
