package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.TransportReport;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface TransportReportRepository extends JpaRepository<TransportReport, Long> {

    /** Phiếu có khai nhiên liệu và đã báo ít nhất một chuyến (bỏ phiếu còn nháp) — xem FuelUsageService. */
    @Query("""
        SELECT r.reportDate AS reportDate, r.shift.name AS shift, r.vehicle.code AS code, r.fuelBeginning AS beginning, r.fuelReceived AS received, r.fuelEnding AS ending
        FROM TransportReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND r.outsourced = false
          AND (r.fuelBeginning IS NOT NULL OR r.fuelReceived IS NOT NULL OR r.fuelEnding IS NOT NULL)
          AND EXISTS (SELECT t.id FROM TransportReportTrip t WHERE t.transportReport = r
                      AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT)
        ORDER BY r.reportDate, r.id
        """)
    List<com.ecotel.thong_ke_cao_son.service.production.FuelUsageService.FuelReport> findFuelReports(
            @Param("fromDate") LocalDate fromDate, @Param("toDate") LocalDate toDate);

    // 2026-12-03 (chủ dự án: "lấy theo đơn vị của người nhập nhé, lái xe và người nhập thường thuộc 1 đơn vị"):
    // phiếu thuộc đơn vị NGƯỜI NHẬP chuyến; phiếu cũ chưa ghi người nhập (hoặc người nhập chưa gán đơn vị) vẫn theo
    // đơn vị của xe như trước.
    // `:departmentId` NULL = tài khoản full-scope, không lọc. Tài khoản
    // scoped luôn có departmentId thật (currentScopeDepartmentId() ở
    // TransportReportService fail-closed trước khi gọi query này nếu tài
    // khoản chưa gán đơn vị) — CỐ Ý KHÔNG có `OR r.vehicle.department.id IS
    // NULL` (đã bỏ qua Quality Gate lượt 3 của Codex, 2026-09-10): xe chưa
    // gán đơn vị bị "cách ly" khỏi mọi tài khoản scoped, chỉ full-scope mới
    // thấy — xem javadoc AppUserDetails.canAccessDepartment.
    @Query("""
    SELECT r.id FROM TransportReport r
    WHERE r.reportDate BETWEEN :fromDate AND :toDate
      AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
      AND (:deviceIds IS NULL OR r.vehicle.id IN :deviceIds)
      AND (:departmentId IS NULL
           OR EXISTS (SELECT t.id FROM TransportReportTrip t
                      WHERE t.transportReport = r AND t.createdBy.department.id = :departmentId)
           OR (r.vehicle.department.id = :departmentId
               AND NOT EXISTS (SELECT t2.id FROM TransportReportTrip t2
                               WHERE t2.transportReport = r AND t2.createdBy.department IS NOT NULL)))
      AND r.outsourced = :outsourced
    ORDER BY r.reportDate DESC, r.id DESC
    """)
    Page<Long> searchIdsIn(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("deviceIds") List<Long> deviceIds,
            @Param("departmentId") Long departmentId,
            @Param("outsourced") boolean outsourced,
            Pageable pageable);

    /** Theo kênh Nội bộ / Thuê ngoài của yêu cầu đang chạy (TransportChannel). */
    default Page<Long> searchIds(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds,
                                 Long departmentId, Pageable pageable) {
        return searchIdsIn(fromDate, toDate, shiftIds, deviceIds, departmentId, com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced(), pageable);
    }

    /** Phạm vi "Dữ liệu của chính người dùng" (2026-12-08): phiếu có ít nhất 1 chuyến do {@code creatorId} nhập. */
    @Query("""
    SELECT r.id FROM TransportReport r
    WHERE r.reportDate BETWEEN :fromDate AND :toDate
      AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
      AND (:deviceIds IS NULL OR r.vehicle.id IN :deviceIds)
      AND EXISTS (SELECT t.id FROM TransportReportTrip t WHERE t.transportReport = r AND t.createdBy.id = :creatorId)
      AND r.outsourced = :outsourced
    ORDER BY r.reportDate DESC, r.id DESC
    """)
    Page<Long> searchIdsByCreatorIn(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("deviceIds") List<Long> deviceIds,
            @Param("creatorId") Long creatorId,
            @Param("outsourced") boolean outsourced,
            Pageable pageable);

    default Page<Long> searchIdsByCreator(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds,
                                          Long creatorId, Pageable pageable) {
        return searchIdsByCreatorIn(fromDate, toDate, shiftIds, deviceIds, creatorId, com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced(), pageable);
    }

    @Query("""
        SELECT r FROM TransportReport r
        JOIN FETCH r.shift
        LEFT JOIN FETCH r.employee
        JOIN FETCH r.vehicle
        WHERE r.id IN :ids
        ORDER BY r.reportDate DESC, r.id DESC
        """)
    List<TransportReport> findAllByIdWithDetails(@Param("ids") List<Long> ids);

    Optional<TransportReport> findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNullAndOutsourced(
            LocalDate reportDate, Long shiftId, Long vehicleId, boolean outsourced);

    Optional<TransportReport> findByReportDateAndShiftIdAndVehicleIdAndEmployeeIdAndOutsourced(
            LocalDate reportDate, Long shiftId, Long vehicleId, Long employeeId, boolean outsourced);

    /** Phiếu CHƯA gán thẻ lương (employee_id NULL) của (ngày, ca, xe) trong kênh đang chạy — chỉ có một (chỉ mục V76). */
    default Optional<TransportReport> findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(LocalDate reportDate, Long shiftId, Long vehicleId) {
        return findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNullAndOutsourced(reportDate, shiftId, vehicleId, com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced());
    }

    default Optional<TransportReport> findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(
            LocalDate reportDate, Long shiftId, Long vehicleId, Long employeeId) {
        return findByReportDateAndShiftIdAndVehicleIdAndEmployeeIdAndOutsourced(reportDate, shiftId, vehicleId, employeeId, com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced());
    }

    /** Phiếu Vận tải NỘI BỘ của xe trong ca (mọi Thẻ lương) — bổ sung chuyến từ Đối chiếu lấy lái xe theo phiếu đã có (2026-12-04). */
    @Query("SELECT r FROM TransportReport r WHERE r.reportDate = :reportDate AND r.shift.id = :shiftId AND r.vehicle.id = :vehicleId AND r.outsourced = false")
    List<TransportReport> findByReportDateAndShiftIdAndVehicleId(
            @Param("reportDate") LocalDate reportDate, @Param("shiftId") Long shiftId, @Param("vehicleId") Long vehicleId);

    @Query("""
    SELECT r.id FROM TransportReport r
    WHERE r.reportDate BETWEEN :fromDate AND :toDate
      AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
      AND (:deviceIds IS NULL OR r.vehicle.id IN :deviceIds)
      AND (:departmentId IS NULL
           OR EXISTS (SELECT t.id FROM TransportReportTrip t
                      WHERE t.transportReport = r AND t.createdBy.department.id = :departmentId)
           OR (r.vehicle.department.id = :departmentId
               AND NOT EXISTS (SELECT t2.id FROM TransportReportTrip t2
                               WHERE t2.transportReport = r AND t2.createdBy.department IS NOT NULL)))
      AND r.outsourced = :outsourced
    ORDER BY r.reportDate DESC, r.id DESC
    """)
    List<Long> searchAllIdsIn(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("deviceIds") List<Long> deviceIds,
            @Param("departmentId") Long departmentId,
            @Param("outsourced") boolean outsourced);

    default List<Long> searchAllIds(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds, Long departmentId) {
        return searchAllIdsIn(fromDate, toDate, shiftIds, deviceIds, departmentId, com.ecotel.thong_ke_cao_son.security.TransportChannel.outsourced());
    }
}
