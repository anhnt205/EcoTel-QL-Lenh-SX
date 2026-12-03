package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;

public interface ExcavationReportTripRepository extends JpaRepository<ExcavationReportTrip, Long> {

    @Query("""
            SELECT t FROM ExcavationReportTrip t
            JOIN FETCH t.excavationReport r
            JOIN FETCH r.shift
            JOIN FETCH t.vehicle
            JOIN FETCH r.excavatorDevice
            LEFT JOIN FETCH r.employee
            JOIN FETCH t.cargoType
            LEFT JOIN FETCH t.cargoGroup
            WHERE r.reportDate BETWEEN :fromDate AND :toDate
              AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
              AND (:deviceIds IS NULL OR t.vehicle.id IN :deviceIds)
              AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT
            ORDER BY r.reportDate, t.id
            """)
    List<ExcavationReportTrip> findForReconciliation(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("deviceIds") List<Long> deviceIds);

    /** Các ngày có chuyến Khai thác ĐÃ BÁO, chưa duyệt (PENDING) — phạm vi tự duyệt cặp khớp (2026-11-30). */
    @Query("""
        SELECT DISTINCT t.excavationReport.reportDate FROM ExcavationReportTrip t
        WHERE t.status = com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.PENDING
        """)
    List<LocalDate> findDistinctPendingReportDates();

    /** Chuyến thuộc nhóm GỘP CHUYẾN (người dùng gộp ở Đối chiếu, 2026-12-04). */
    List<ExcavationReportTrip> findByMergeGroup(String mergeGroup);

    /** Mọi chuyến đang thuộc một nhóm gộp — kiểm tra nhóm còn hợp lệ sau mỗi thay đổi. */
    List<ExcavationReportTrip> findByMergeGroupIsNotNull();
}
