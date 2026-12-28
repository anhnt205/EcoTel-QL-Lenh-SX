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
    // 2026-12-22: BỎ dòng DaXit.NK (đá tách tự động) — không ghép Đối chiếu, chỉ hiện ở bảng Thống kê sản lượng (chủ dự án).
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
          AND r.outsourced = false
          AND UPPER(TRIM(t.cargoType.code)) <> 'DAXIT.NK'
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
          AND r.outsourced = false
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
          AND t.transportReport.outsourced = false
        """)
    long countByReportDateBetween(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate);

    /**
     * Ngày có kết quả sản lượng NKSXLĐ CHƯA trừ đá (Đá thải tấn = 0) trong khi cùng phiếu có dòng DaXit.NK đi kèm (cùng khu vực / máy xúc /
     * điểm nhận / điểm đổ / cung độ) đã nhập Trừ vơi (Ca xe không còn trong tiêu chí ghép, 2026-12-27) — kết quả tính trước khi trừ đá áp mọi tháng (2026-12-22); tính lại các ngày này.
     */
    @Query(value = """
        SELECT DISTINCT r.report_date FROM production_results pr
        JOIN transport_report_trips t ON t.id = pr.transport_trip_id
        JOIN cargo_types c ON c.id = t.cargo_type_id
        JOIN transport_reports r ON r.id = t.transport_report_id
        WHERE c.code = 'NKSXLĐ' AND COALESCE(pr.waste_rock_ton, 0) = 0
          AND EXISTS (SELECT 1 FROM transport_report_trips d JOIN cargo_types dc ON dc.id = d.cargo_type_id
                      WHERE d.transport_report_id = t.transport_report_id AND dc.code = 'DaXit.NK'
                        AND COALESCE(d.deduction_amount, 0) <> 0
                        AND d.excavation_area_id IS NOT DISTINCT FROM t.excavation_area_id
                        AND d.excavator_device_id IS NOT DISTINCT FROM t.excavator_device_id
                        AND d.loading_point_id IS NOT DISTINCT FROM t.loading_point_id
                        AND d.unloading_point_id IS NOT DISTINCT FROM t.unloading_point_id
                        AND d.total_route_distance_km IS NOT DISTINCT FROM t.total_route_distance_km)
        """, nativeQuery = true)
    List<Object> findDatesWithCoalNotNetOfRock(); // java.sql.Date hoặc LocalDate tuỳ Hibernate

    /** Các ngày có chuyến Vận tải ĐÃ DUYỆT — dùng cho lượt tính bù sản lượng lúc khởi động (2026-11-27). */
    @Query("""
        SELECT DISTINCT t.transportReport.reportDate FROM TransportReportTrip t
        WHERE t.status = com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.APPROVED AND t.transportReport.outsourced = false
        """)
    List<LocalDate> findDistinctApprovedReportDates();

    /** Các ngày có chuyến Vận tải ĐÃ BÁO, chưa duyệt (PENDING) — phạm vi tự duyệt cặp khớp (2026-11-30). */
    @Query("""
        SELECT DISTINCT t.transportReport.reportDate FROM TransportReportTrip t LEFT JOIN t.cargoType ct
        WHERE t.status = com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.PENDING AND t.transportReport.outsourced = false
          AND (ct IS NULL OR UPPER(TRIM(ct.code)) <> 'DAXIT.NK')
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
          AND r.outsourced = false
          AND EXISTS (SELECT 1 FROM TransportReportTrip t WHERE t.transportReport = r
                      AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT)
        """)
    LocalDate findLatestReportDateUpTo(@Param("date") LocalDate date);
}
