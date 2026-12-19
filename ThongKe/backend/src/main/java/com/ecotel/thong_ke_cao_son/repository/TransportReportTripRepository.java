package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.TransportReportTrip;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

public interface TransportReportTripRepository extends JpaRepository<TransportReportTrip, Long> {

    // ORDER BY bắt buộc — thiếu nó là lỗi thật đã tìm thấy qua Quality Gate
    // của Codex (lượt 2, 2026-09-10): ReconciliationService.search() ghép
    // cặp bằng Deque.poll() theo đúng THỨ TỰ trả về của truy vấn này; không
    // ORDER BY thì Postgres không đảm bảo thứ tự ổn định giữa các lần gọi,
    // khiến việc ghép cặp không xác định (không sai NGHIỆP VỤ — vẫn ghép
    // đúng khoá — nhưng "ai ghép với ai" trong số nhiều chuyến CÙNG khoá có
    // thể đổi qua lại giữa các lần tìm kiếm). Khớp đúng thứ tự
    // {@code ExcavationReportTripRepository.findForReconciliation} đã dùng.
    @Query("""
        SELECT t FROM TransportReportTrip t
        JOIN FETCH t.transportReport r
        JOIN FETCH r.shift
        LEFT JOIN FETCH r.employee
        JOIN FETCH r.vehicle
        JOIN FETCH t.excavationArea
        LEFT JOIN FETCH t.excavator
        JOIN FETCH t.loadingPoint
        JOIN FETCH t.unloadingPoint
        JOIN FETCH t.cargoType
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
          AND (:deviceIds IS NULL OR r.vehicle.id IN :deviceIds)
          AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT
        ORDER BY r.reportDate, t.id
        """)
    List<TransportReportTrip> findForReconciliation(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("deviceIds") List<Long> deviceIds);

    /**
     * Toàn bộ chuyến trong một khoảng ngày — đầu vào của engine tính sản lượng.
     *
     * <p>Nạp sẵn (JOIN FETCH) mọi quan hệ mà công thức đụng tới. Không nạp sẵn
     * thì mỗi chuyến sinh thêm cả chục truy vấn con; một kỳ vài nghìn chuyến
     * sẽ thành hàng chục nghìn truy vấn.
     *
     * <p>{@code LEFT JOIN} với {@code vehicle} và {@code cargoGroup} vì thiếu
     * chúng là lỗi nghiệp vụ cần báo rõ, không phải lý do để bỏ sót chuyến
     * khỏi kết quả tính.
     */
    @Query("""
        SELECT t FROM TransportReportTrip t
        JOIN FETCH t.transportReport r
        LEFT JOIN FETCH r.vehicle v
        LEFT JOIN FETCH v.fuelClass
        LEFT JOIN FETCH v.vehicleType
        LEFT JOIN FETCH v.vehicleRank
        LEFT JOIN FETCH t.excavationArea
        LEFT JOIN FETCH t.excavator
        LEFT JOIN FETCH t.loadingPoint
        LEFT JOIN FETCH t.unloadingPoint
        LEFT JOIN FETCH t.cargoType ct
        LEFT JOIN FETCH ct.cargoGroup
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
        ORDER BY r.reportDate, t.id
        """)
    List<TransportReportTrip> findByReportDateBetween(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate);

    /**
     * Tổng số chuyến Vận tải trong khoảng ngày (mọi trạng thái) — để màn Báo
     * cáo biết kỳ "tính phần đã duyệt" còn bao nhiêu chuyến nằm ngoài số liệu
     * (QĐ-25). Chỉ đếm, không nạp chuyến.
     */
    @Query("""
        SELECT COUNT(t) FROM TransportReportTrip t
        WHERE t.transportReport.reportDate BETWEEN :fromDate AND :toDate
        """)
    long countByReportDateBetween(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate);

    /** Các ngày có chuyến Vận tải ĐÃ DUYỆT — dùng cho lượt tính bù sản lượng lúc khởi động (2026-11-27). */
    @Query("""
        SELECT DISTINCT t.transportReport.reportDate FROM TransportReportTrip t
        WHERE t.status = com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.APPROVED
        """)
    List<LocalDate> findDistinctApprovedReportDates();

    /** Các ngày có chuyến Vận tải ĐÃ BÁO, chưa duyệt (PENDING) — phạm vi tự duyệt cặp khớp (2026-11-30). */
    @Query("""
        SELECT DISTINCT t.transportReport.reportDate FROM TransportReportTrip t
        WHERE t.status = com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.PENDING
        """)
    List<LocalDate> findDistinctPendingReportDates();

    /** Chuyến thuộc nhóm GỘP CHUYẾN (người dùng gộp ở Đối chiếu, 2026-12-04). */
    List<TransportReportTrip> findByMergeGroup(String mergeGroup);

    /** Mọi chuyến đang thuộc một nhóm gộp — kiểm tra nhóm còn hợp lệ sau mỗi thay đổi. */
    List<TransportReportTrip> findByMergeGroupIsNotNull();

    /** Ngày gần nhất (≤ {@code date}) đã có chuyến Vận tải không nháp — Bảng điều hành nhảy tới khi hôm nay chưa ai nhập (2026-12-19). */
    @Query("""
        SELECT max(r.reportDate) FROM TransportReport r
        WHERE r.reportDate <= :date
          AND EXISTS (SELECT 1 FROM TransportReportTrip t WHERE t.transportReport = r
                      AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT)
        """)
    LocalDate findLatestReportDateUpTo(@Param("date") LocalDate date);
}
