package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;

import java.time.LocalDate;
import java.util.List;
import java.util.Optional;

public interface ExcavationReportRepository extends JpaRepository<ExcavationReport, Long> {

    /** Phiếu có khai nhiên liệu và đã báo ít nhất một chuyến (bỏ phiếu còn nháp) — xem FuelUsageService. */
    @Query("""
        SELECT r.reportDate AS reportDate, r.shift.name AS shift, r.excavatorDevice.code AS code, r.fuelBeginning AS beginning, r.fuelReceived AS received, r.fuelEnding AS ending
        FROM ExcavationReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND (r.fuelBeginning IS NOT NULL OR r.fuelReceived IS NOT NULL OR r.fuelEnding IS NOT NULL)
          AND EXISTS (SELECT t.id FROM ExcavationReportTrip t WHERE t.excavationReport = r
                      AND t.status <> com.ecotel.thong_ke_cao_son.enums.ApprovalStatus.DRAFT)
        ORDER BY r.reportDate, r.id
        """)
    List<com.ecotel.thong_ke_cao_son.service.production.FuelUsageService.FuelReport> findFuelReports(
            @Param("fromDate") LocalDate fromDate, @Param("toDate") LocalDate toDate);

    // 2026-12-03 (chủ dự án): phiếu thuộc đơn vị NGƯỜI NHẬP chuyến; phiếu cũ chưa ghi người nhập → đơn vị của máy xúc.
    // Xem chú thích tương ứng ở TransportReportRepository.searchIds — cùng
    // lý do, cùng quyết định (Quality Gate lượt 3 của Codex, 2026-09-10):
    // CỐ Ý không có `OR ... department.id IS NULL`.
    @Query("""
        SELECT r FROM ExcavationReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
          AND (:excavatorIds IS NULL OR r.excavatorDevice.id IN :excavatorIds)
          AND (:receivingLocationIds IS NULL OR r.receivingLocation.id IN :receivingLocationIds)
          AND (:excavationFloors IS NULL OR r.excavationFloor IN :excavationFloors)
          AND (:departmentId IS NULL
               OR EXISTS (SELECT t.id FROM ExcavationReportTrip t
                          WHERE t.excavationReport = r AND t.createdBy.department.id = :departmentId)
               OR (r.excavatorDevice.department.id = :departmentId
                   AND NOT EXISTS (SELECT t2.id FROM ExcavationReportTrip t2
                                   WHERE t2.excavationReport = r AND t2.createdBy.department IS NOT NULL)))
        ORDER BY r.reportDate DESC, r.id DESC
        """)
    Page<ExcavationReport> search(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("excavatorIds") List<Long> excavatorIds,
            @Param("receivingLocationIds") List<Long> receivingLocationIds,
            @Param("excavationFloors") List<String> excavationFloors,
            @Param("departmentId") Long departmentId,
            Pageable pageable);

    /** Phạm vi "Dữ liệu của chính người dùng" (2026-12-08): phiếu có ít nhất 1 chuyến do {@code creatorId} nhập. */
    @Query("""
        SELECT r FROM ExcavationReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
          AND (:excavatorIds IS NULL OR r.excavatorDevice.id IN :excavatorIds)
          AND (:receivingLocationIds IS NULL OR r.receivingLocation.id IN :receivingLocationIds)
          AND (:excavationFloors IS NULL OR r.excavationFloor IN :excavationFloors)
          AND EXISTS (SELECT t.id FROM ExcavationReportTrip t WHERE t.excavationReport = r AND t.createdBy.id = :creatorId)
        ORDER BY r.reportDate DESC, r.id DESC
        """)
    Page<ExcavationReport> searchByCreator(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("excavatorIds") List<Long> excavatorIds,
            @Param("receivingLocationIds") List<Long> receivingLocationIds,
            @Param("excavationFloors") List<String> excavationFloors,
            @Param("creatorId") Long creatorId,
            Pageable pageable);

    /**
     * BẢNG BÁO NHIÊN LIỆU (2026-12-18, chủ dự án: "ở đây là dữ liệu độc lập do 1 người khác nhập", "đã có ai nhập đâu, để dữ liệu
     * trắng"): CHỈ phiếu đã có số nhiên liệu — không phải mỗi phiếu chuyến một dòng. Phạm vi: "của chính người dùng" = người NHẬP
     * NHIÊN LIỆU; theo đơn vị = đơn vị của máy xúc.
     */
    @Query("""
        SELECT r FROM ExcavationReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND (:shiftIds IS NULL OR r.shift.id IN :shiftIds)
          AND (:excavatorIds IS NULL OR r.excavatorDevice.id IN :excavatorIds)
          AND (r.fuelBeginning IS NOT NULL OR r.fuelReceived IS NOT NULL OR r.fuelEnding IS NOT NULL)
          AND (:creatorId IS NULL OR r.fuelEnteredBy.id = :creatorId)
          AND (:departmentId IS NULL OR r.excavatorDevice.department.id = :departmentId)
        ORDER BY r.reportDate DESC, r.id DESC
        """)
    Page<ExcavationReport> searchFuel(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("shiftIds") List<Long> shiftIds,
            @Param("excavatorIds") List<Long> excavatorIds,
            @Param("creatorId") Long creatorId,
            @Param("departmentId") Long departmentId,
            Pageable pageable);

    Optional<ExcavationReport> findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
            LocalDate reportDate, Long shiftId, Long excavatorDeviceId, Long employeeId);

    /** Phiếu máy xúc chưa ghi Thẻ lương (form chuyến mới không có Thẻ lương) — để gắn nhiên liệu báo riêng (2026-12-04). */
    List<ExcavationReport> findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(
            LocalDate reportDate, Long shiftId, Long excavatorDeviceId);

    /**
     * Toàn bộ giá trị Tầng xúc khác rỗng trong khoảng ngày — KHÔNG phân
     * trang, KHÔNG lọc theo ca/máy xúc/nơi nhận tải/chính tầng xúc.
     *
     * <p>"Tầng xúc" là chuỗi tự do, không có danh mục riêng — màn nhập liệu
     * phải tự gom giá trị từ dữ liệu để làm tuỳ chọn lọc. Trước đây gom từ
     * kết quả TRANG ĐANG XEM của {@link #search}, nên tầng chỉ xuất hiện ở
     * trang sau (hoặc bị chính bộ lọc khác giấu đi) không bao giờ chọn được.
     * Truy vấn này ĐỘC LẬP với {@code Pageable} và mọi bộ lọc khác — chỉ còn
     * phụ thuộc khoảng ngày, khớp đúng cách {@code knownBenches} phía
     * frontend reset khi đổi khoảng ngày.
     *
     * <p><b>Thêm {@code departmentId} (Quality Gate lượt 3 của Codex,
     * 2026-09-10):</b> trước đây bỏ sót — tài khoản 1 đơn vị nhận được toàn
     * bộ giá trị Tầng xúc gom từ MỌI đơn vị, rò rỉ tên tầng xúc của đơn vị
     * khác qua bộ lọc phụ trợ dù dữ liệu chính (search/export) đã lọc đúng.
     */
    @Query("""
        SELECT DISTINCT r.excavationFloor FROM ExcavationReport r
        WHERE r.reportDate BETWEEN :fromDate AND :toDate
          AND r.excavationFloor IS NOT NULL AND r.excavationFloor <> ''
          AND (:departmentId IS NULL
               OR EXISTS (SELECT t.id FROM ExcavationReportTrip t
                          WHERE t.excavationReport = r AND t.createdBy.department.id = :departmentId)
               OR (r.excavatorDevice.department.id = :departmentId
                   AND NOT EXISTS (SELECT t2.id FROM ExcavationReportTrip t2
                                   WHERE t2.excavationReport = r AND t2.createdBy.department IS NOT NULL)))
        ORDER BY r.excavationFloor
        """)
    List<String> findDistinctExcavationFloors(
            @Param("fromDate") LocalDate fromDate,
            @Param("toDate") LocalDate toDate,
            @Param("departmentId") Long departmentId);
}
