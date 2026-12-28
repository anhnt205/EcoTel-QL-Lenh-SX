package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.TransportReportBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TransportReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.TripBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.TransportReportTripResponse;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import com.ecotel.thong_ke_cao_son.security.TransportChannel;
import com.ecotel.thong_ke_cao_son.model.ExcavationArea;
import com.ecotel.thong_ke_cao_son.model.ReceivingPoint;
import com.ecotel.thong_ke_cao_son.repository.UnloadingPointRepository;
import com.ecotel.thong_ke_cao_son.model.UnloadingPoint;
import com.ecotel.thong_ke_cao_son.repository.ExcavationAreaRepository;
import com.ecotel.thong_ke_cao_son.repository.ReceivingPointRepository;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.mapper.TransportReportMapper;
import com.ecotel.thong_ke_cao_son.repository.*;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Lazy;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class TransportReportService {

    private final TransportReportRepository transportReportRepository;
    private final TransportReportTripRepository transportReportTripRepository;
    private final ReconciliationDecisionRepository reconciliationDecisionRepository;
    private final ShiftRepository shiftRepository;
    private final DeviceRepository deviceRepository;
    private final UserRepository userRepository;
    private final LocationRepository locationRepository;
    private final ExcavationAreaRepository excavationAreaRepository;
    private final ReceivingPointRepository receivingPointRepository;
    private final UnloadingPointRepository unloadingPointRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final ReceivingFloorGroupCalculator floorGroupCalculator;
    private final TransportReportMapper transportReportMapper;
    private final ReconciliationEventPublisher reconciliationEventPublisher;
    @Lazy
    private final ReconciliationService reconciliationService;
    /** Tách đá lẫn than nguyên khai: chuyến NKSXLĐ tự sinh dòng DaXit.NK (2026-12-22) */
    private final DaXitSplitService daXitSplitService;

    // ============ Phân quyền DỮ LIỆU theo đơn vị (Quality Gate lượt 2, 2026-09-10) ============
    //
    // Khác "permissions" (CRUD theo CHỨC NĂNG, đã có từ trước) — đây là lọc/
    // xác minh theo ĐƠN VỊ (Device.department của Số xe): tài khoản có đủ
    // quyền chức năng "transport-reports" vẫn KHÔNG được đọc/sửa/xoá báo cáo
    // của xe thuộc đơn vị khác qua API trực tiếp, trừ khi đơn vị của tài
    // khoản đó được đánh dấu "thấy toàn bộ" (Department.fullDataScope). Xem
    // AppUserDetails.canAccessDepartment.

    /** Chặn CỨNG (fail-closed) — dùng cho các thao tác đọc/sửa/xoá TRỰC TIẾP theo id (đúng lỗ hổng Codex nêu). */
    private void assertDepartmentAccess(Long targetDepartmentId) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user == null || !user.canAccessDepartment(targetDepartmentId)) {
            throw new ForbiddenException("Không có quyền truy cập dữ liệu Vận tải của đơn vị khác");
        }
    }

    /** Phiếu chỉ đọc/sửa/xoá được từ đúng màn của nó (Nội bộ / Thuê ngoài, 2026-12-28) — sai màn coi như không có. */
    private static void assertChannel(TransportReport report) {
        if (report.isOutsourced() != TransportChannel.outsourced()) {
            throw new ResourceNotFoundException("Không tìm thấy báo cáo: " + report.getId());
        }
    }

    /** 2026-12-03 (chủ dự án): đơn vị của chuyến = đơn vị NGƯỜI NHẬP; chuyến cũ chưa ghi người nhập → đơn vị của xe. */
    private void assertTripAccess(TransportReportTrip trip) {
        assertChannel(trip.getTransportReport());
        assertDepartmentAccess(TripOwnership.scopeDepartmentId(trip.getCreatedBy(),
                trip.getTransportReport().getVehicle().getDepartment()));
    }

    /** Phiếu thuộc đơn vị người nhập các chuyến của nó (chuyến đầu tiên có ghi người nhập); phiếu cũ → đơn vị của xe. */
    private void assertReportAccess(TransportReport report) {
        assertChannel(report);
        User creator = report.getTrips() == null ? null : report.getTrips().stream()
                .map(TransportReportTrip::getCreatedBy).filter(Objects::nonNull).findFirst().orElse(null);
        assertDepartmentAccess(TripOwnership.scopeDepartmentId(creator, report.getVehicle().getDepartment()));
    }

    /** Chặn XEM phiếu ngoài Phạm vi dữ liệu (2026-12-08): thấy được khi có ít nhất 1 chuyến trong phạm vi. */
    private void assertReportView(TransportReport report) {
        DataScope scope = DataScope.of(DataScope.TRANSPORT);
        var fallback = report.getVehicle().getDepartment();
        boolean ok = report.getTrips() == null || report.getTrips().isEmpty()
                ? scope.allows(null, fallback)
                : report.getTrips().stream().anyMatch(t -> scope.allows(t.getCreatedBy(), fallback));
        if (!ok) throw new ForbiddenException("Không có quyền xem dữ liệu Vận tải này (ngoài phạm vi dữ liệu của bạn)");
    }

    private void assertTripView(TransportReportTrip trip) {
        if (!DataScope.of(DataScope.TRANSPORT).allows(trip.getCreatedBy(), trip.getTransportReport().getVehicle().getDepartment())) {
            throw new ForbiddenException("Không có quyền xem chuyến Vận tải này (ngoài phạm vi dữ liệu của bạn)");
        }
    }

    /** Ids phiếu theo Phạm vi dữ liệu: "của tôi" lọc theo người nhập, "đơn vị" theo đơn vị người nhập. */
    private Page<Long> scopedIds(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds,
                                 DataScope scope, Pageable pageable) {
        return scope.creatorFilter() != null
                ? transportReportRepository.searchIdsByCreator(fromDate, toDate, shiftIds, deviceIds, scope.creatorFilter(), pageable)
                : transportReportRepository.searchIds(fromDate, toDate, shiftIds, deviceIds, scope.departmentFilter(), pageable);
    }

    /** Bỏ khỏi phiếu (bản trả về) các chuyến ngoài phạm vi — phiếu có chuyến của nhiều người nhập. */
    private static TransportReportResponse keepInScope(TransportReportResponse resp, TransportReport report, DataScope scope) {
        if (scope.isAll() || resp.getTrips() == null || report.getTrips() == null) return resp;
        Map<Long, User> creatorById = new HashMap<>();
        report.getTrips().forEach(t -> creatorById.put(t.getId(), t.getCreatedBy()));
        var fallback = report.getVehicle().getDepartment();
        resp.getTrips().removeIf(t -> !scope.allows(creatorById.get(t.getId()), fallback)); // MapStruct trả ArrayList
        return resp;
    }

    /** Id các chuyến trong Phạm vi dữ liệu của người đang đăng nhập (xuất Excel); null = phạm vi Toàn bộ, không cần lọc. */
    public java.util.Set<Long> tripIdsInScope(List<TransportReport> reports) {
        DataScope scope = DataScope.of(DataScope.TRANSPORT);
        if (scope.isAll()) return null;
        java.util.Set<Long> ids = new java.util.HashSet<>();
        for (TransportReport r : reports) {
            for (TransportReportTrip t : r.getTrips()) {
                if (scope.allows(t.getCreatedBy(), r.getVehicle().getDepartment())) ids.add(t.getId());
            }
        }
        return ids;
    }

    // Lọc XEM (tìm/bảng/xuất) theo DataScope — fail-closed như cũ (Quality Gate lượt 3 của Codex, 2026-09-10): tài khoản
    // không xác định / chưa gán đơn vị mà phạm vi là "đơn vị" → 403 ngay, không bao giờ "không lọc".

    /** Khoá sổ hằng tháng (2026-11-30) — tiêm qua setter để test đơn vị cũ không phải đổi; null thì bỏ qua. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private EditLockService editLockService;

    private void assertEditable(LocalDate... dates) {
        if (editLockService != null) editLockService.assertEditable(dates);
    }

    /** Người nhập chuyến (2026-12-03) — tiêm qua setter để test đơn vị cũ không phải đổi; null thì bỏ qua. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TripOwnership tripOwnership;

    private User currentCreator() {
        return tripOwnership != null ? tripOwnership.currentUser() : null;
    }

    /** "ai nhập thì người đó mới được phép chỉnh sửa" (chủ dự án 2026-12-03) — ADMIN và chuyến cũ chưa ghi người nhập được miễn. */
    private void assertOwnerAll(java.util.Collection<TransportReportTrip> trips, String action) {
        if (tripOwnership != null) {
            tripOwnership.assertCanModifyAll(trips.stream().map(TransportReportTrip::getCreatedBy).toList(), action);
        }
    }

    @Transactional
    public TransportReportResponse create(TransportReportRequest request) {
        assertEditable(request.getReportDate());
        // 2026-12-04 (lỗi thật: "Tạo mới thất bại: Data integrity violation" khi nhập 215 dòng — uk_transport_report_key
        // (Ngày, Ca, Số xe, Thẻ lương) đã có phiếu): phiếu cùng khoá ĐÃ CÓ (nhập lần trước, hoặc dòng trước trong cùng lô) →
        // THÊM CHUYẾN vào phiếu đó thay vì tạo phiếu mới; nhiên liệu chỉ ghi đè ô nào lần này có nhập.
        // 2026-12-20: không có thẻ lương → gộp vào phiếu CHƯA gán thẻ lương của (ngày, ca, xe) (chỉ mục V49)
        TransportReport existing = (request.getEmployeeId() == null
                ? transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(
                        request.getReportDate(), request.getShiftId(), request.getVehicleId())
                : transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(
                        request.getReportDate(), request.getShiftId(), request.getVehicleId(), request.getEmployeeId())).orElse(null);
        if (existing != null) {
            assertReportAccess(existing);
            if (request.getFuelBeginning() != null) existing.setFuelBeginning(request.getFuelBeginning());
            if (request.getFuelEnding() != null) existing.setFuelEnding(request.getFuelEnding());
            if (request.getFuelReceived() != null) existing.setFuelReceived(request.getFuelReceived());
            existing.recalculateFuelUsed();
            User creator = currentCreator();
            var oldCoal = daXitSplitService.coalSignatures(existing);
            for (TransportReportTripRequest tripReq : request.getTrips()) {
                TransportReportTrip trip = buildTrip(existing, tripReq);
                trip.setCreatedBy(creator);
                existing.getTrips().add(trip);
            }
            daXitSplitService.sync(existing, oldCoal);
            transportReportRepository.save(existing);
            reconciliationEventPublisher.publishChanged();
            return transportReportMapper.toResponse(existing);
        }
        TransportReport report = transportReportMapper.toEntity(request);
        applyRelations(report, request);
        report.recalculateFuelUsed();

        User creator = currentCreator(); // Người nhập chuyến (2026-12-03)
        for (TransportReportTripRequest tripReq : request.getTrips()) {
            TransportReportTrip trip = buildTrip(report, tripReq);
            trip.setCreatedBy(creator);
            report.getTrips().add(trip);
        }
        daXitSplitService.sync(report, java.util.Set.of());

        transportReportRepository.save(report);
        reconciliationEventPublisher.publishChanged();
        return transportReportMapper.toResponse(report);
    }

    @Transactional
    public TransportReportResponse update(Long id, TransportReportRequest request) {
        TransportReport report = transportReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));

        // Xác minh đơn vị của xe HIỆN TẠI (nguồn) NGAY SAU KHI load, TRƯỚC bất
        // kỳ mutation nào (Quality Gate lượt 4 của Codex, 2026-09-15) — lỗ
        // hổng thật: trước đây chỉ `applyRelations` kiểm tra xe ĐÍCH (xe mới
        // trong request), không hề kiểm tra xe NGUỒN (report đang có sẵn) —
        // tài khoản đơn vị A biết id báo cáo của đơn vị B vẫn update được
        // (miễn gửi vehicleId thuộc đơn vị A, xe ĐÍCH hợp lệ) — chiếm đoạt
        // báo cáo B sang A, đổi toàn bộ dữ liệu/chuyến. Kiểm tra CẢ HAI: xe
        // nguồn ở đây, xe đích vẫn ở applyRelations như cũ (không đổi).
        assertReportAccess(report);
        assertEditable(report.getReportDate(), request.getReportDate());
        assertOwnerAll(report.getTrips(), "sửa");
        // Sửa phiếu = thay toàn bộ chuyến → mỗi chuyến giữ đúng người nhập của nó (xem TripCreators)
        List<User> creators = TripCreators.keep(
                report.getTrips().stream().map(t -> new TripCreators.Key(java.util.Arrays.asList(
                        t.getExcavator() == null ? null : t.getExcavator().getId(),
                        t.getLoadingPoint() == null ? null : t.getLoadingPoint().getId(),
                        t.getUnloadingPoint() == null ? null : t.getUnloadingPoint().getId(),
                        t.getCargoType() == null ? null : t.getCargoType().getId()), t.getTripCount())).toList(),
                report.getTrips().stream().map(TransportReportTrip::getCreatedBy).toList(),
                request.getTrips().stream().map(t -> new TripCreators.Key(java.util.Arrays.asList(
                        t.getExcavatorDeviceId(), t.getLoadingPointId(), t.getUnloadingPointId(), t.getCargoTypeId()),
                        t.getTripCount())).toList(),
                this::currentCreator);

        transportReportMapper.updateEntity(request, report);
        applyRelations(report, request);
        report.recalculateFuelUsed();

        // Replace toàn bộ trips cũ — orphanRemoval=true tự xóa trip cũ khi flush. 2026-12-08: gỡ quyết định Đối chiếu của chuyến cũ
        // trước (cặp đã khớp thì mở lại bên kia), nếu không phiếu có chuyến đã khớp sửa lỗi "Data integrity violation" (khoá ngoại).
        releaseDecisions(report.getTrips());
        // Dòng DaXit.NK không hiện ở Nhập liệu (2026-12-22) nên phiếu gửi lên KHÔNG có chúng — giữ lại dòng đá cũ (kể cả Trừ vơi đã nhập)
        List<TransportReportTrip> oldRock = report.getTrips().stream().filter(DaXitSplitService::isDaXit).toList();
        var oldCoal = daXitSplitService.coalSignatures(report); // chữ ký NKSXLĐ TRƯỚC khi thay — để chỉ sinh đá cho chuyến NKSXLĐ mới
        report.getTrips().clear();
        int index = 0;
        for (TransportReportTripRequest tripReq : request.getTrips()) {
            TransportReportTrip trip = buildTrip(report, tripReq);
            trip.setCreatedBy(creators.get(index++));
            report.getTrips().add(trip);
        }
        if (report.getTrips().stream().noneMatch(DaXitSplitService::isDaXit)) report.getTrips().addAll(oldRock);
        daXitSplitService.sync(report, oldCoal);

        transportReportRepository.save(report);
        reconciliationEventPublisher.publishChanged();
        return transportReportMapper.toResponse(report);
    }

    /** Tối đa số phiếu một lần mở "Chỉnh sửa" nhiều dòng. */
    public static final int MAX_BATCH_IDS = 2000;

    /**
     * NHIỀU phiếu trong MỘT yêu cầu (2026-12-08, chủ dự án: "Khi chọn 200 dòng ấn chỉnh sửa thì bị treo và giật"): trước giao
     * diện gọi `GET /{id}` cho TỪNG phiếu (200 yêu cầu, trình duyệt chỉ chạy ~6 song song). Một truy vấn kèm chuyến + danh mục
     * (findAllByIdWithDetails), cùng kiểm quyền như getById; phiếu không có / không được xem thì bỏ qua. Giữ thứ tự `ids`.
     */
    @Transactional(readOnly = true)
    public List<TransportReportResponse> getByIds(List<Long> ids) {
        List<Long> distinct = ids == null ? List.of() : ids.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (distinct.isEmpty()) return List.of();
        if (distinct.size() > MAX_BATCH_IDS) {
            throw new BadRequestException("Chỉ mở tối đa " + MAX_BATCH_IDS + " phiếu một lần — bỏ bớt dòng đã chọn.");
        }
        Map<Long, TransportReport> byId = transportReportRepository.findAllByIdWithDetails(distinct).stream()
                .collect(Collectors.toMap(TransportReport::getId, r -> r, (a, b) -> a));
        List<TransportReportResponse> out = new ArrayList<>(byId.size());
        for (Long id : distinct) {
            TransportReport report = byId.get(id);
            if (report == null) continue;
            try {
                assertReportAccess(report);
                assertReportView(report);
            } catch (ForbiddenException e) {
                continue;
            }
            out.add(hideRockRows(transportReportMapper.toResponse(report)));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public TransportReportResponse getById(Long id) {
        TransportReport report = transportReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));
        assertReportAccess(report);
        assertReportView(report);
        return hideRockRows(transportReportMapper.toResponse(report));
    }

    // TransportReportService.search() — cập nhật để dùng 2 bước
    @Transactional(readOnly = true)
    public PageResponse<TransportReportResponse> search(LocalDate fromDate, LocalDate toDate,
                                                       List<Long> shiftIds, List<Long> deviceIds,
                                                       Pageable pageable) {
        DateRangeGuard.requireOrdered(fromDate, toDate); // 2026-12-08: không còn "tải tất cả"
        DataScope scope = DataScope.of(DataScope.TRANSPORT);
        Page<Long> idPage = scopedIds(fromDate, toDate, shiftIds, deviceIds, scope, pageable);
        List<TransportReport> reports = transportReportRepository.findAllByIdWithDetails(idPage.getContent());

        // Giữ đúng thứ tự theo idPage (JPA IN không đảm bảo thứ tự trả về)
        Map<Long, TransportReport> reportById = reports.stream()
                .collect(Collectors.toMap(TransportReport::getId, r -> r));
        User me = currentCreator();
        List<TransportReportResponse> content = idPage.getContent().stream()
                .map(reportById::get)
                .filter(Objects::nonNull)
                .map(r -> hideRockRows(keepInScope(markCanModify(transportReportMapper.toResponse(r), r, me), r, scope)))
                .toList();

        return PageResponse.from(new PageImpl<>(content, pageable, idPage.getTotalElements()));
    }

    /** Nguồn cho bảng phân trang máy chủ (TripGridService, 2026-12-08): phiếu + người nhập của từng chuyến. */
    public record GridSource(TransportReportResponse report, Map<Long, Long> creatorByTrip) {
    }

    @Transactional(readOnly = true)
    public List<GridSource> gridSource(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds) {
        return gridSource(fromDate, toDate, shiftIds, deviceIds, DataScope.TRANSPORT);
    }

    /** Như trên nhưng theo Phạm vi dữ liệu của MỘT loại khác (vd {@link DataScope#RECONCILIATION} cho màn Đối chiếu Vận tải ↔ Sàng tuyển). */
    @Transactional(readOnly = true)
    public List<GridSource> gridSource(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds, String scopeResource) {
        return gridSource(fromDate, toDate, shiftIds, deviceIds, DataScope.of(scopeResource));
    }

    /** Như trên với phạm vi đã dựng sẵn (vd Toàn bộ — Đối chiếu Vận tải ↔ Sàng tuyển, 2026-12-23). */
    @Transactional(readOnly = true)
    public List<GridSource> gridSource(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> deviceIds, DataScope scope) {
        DateRangeGuard.requireOrdered(fromDate, toDate);
        List<Long> ids = scopedIds(fromDate, toDate, shiftIds, deviceIds, scope, Pageable.unpaged()).getContent();
        if (ids.isEmpty()) return List.of();
        List<GridSource> out = new ArrayList<>();
        for (TransportReport r : transportReportRepository.findAllByIdWithDetails(ids)) {
            Map<Long, Long> creators = new HashMap<>();
            r.getTrips().forEach(t -> creators.put(t.getId(), t.getCreatedBy() != null ? t.getCreatedBy().getId() : null));
            out.add(new GridSource(hideRockRows(keepInScope(transportReportMapper.toResponse(r), r, scope)), creators));
        }
        return out;
    }

    /**
     * Dòng DaXit.NK (đá tách tự động) KHÔNG hiện ở Nhập liệu (2026-12-22, chủ dự án: "phần daxit bạn chỉ hiển thị ở bảng Thống kê sản lượng
     * thôi (sau trừ đá), còn lại ko hiện ở nhập liệu/ đối chiếu") — Trừ vơi của dòng đá nhập ở bảng Thống kê sản lượng. Lưu cả phiếu vẫn giữ dòng đá (xem update).
     */
    static TransportReportResponse hideRockRows(TransportReportResponse resp) {
        if (resp != null && resp.getTrips() != null) {
            // MapStruct trả ArrayList (như keepInScope)
            resp.getTrips().removeIf(t -> t.getCargoTypeCode() != null && DaXitSplitService.DAXIT_CODE.equalsIgnoreCase(t.getCargoTypeCode().strip()));
        }
        return resp;
    }

    /** Gắn cờ canModify cho từng chuyến — giao diện làm mờ nút Sửa/Xoá khi chọn chuyến của người khác (2026-12-03). */
    private TransportReportResponse markCanModify(TransportReportResponse resp, TransportReport report, User me) {
        if (resp.getTrips() == null || report.getTrips() == null) return resp;
        Map<Long, User> creatorById = new java.util.HashMap<>();
        report.getTrips().forEach(t -> creatorById.put(t.getId(), t.getCreatedBy()));
        resp.getTrips().forEach(t -> t.setCanModify(TripOwnership.canModify(creatorById.get(t.getId()), me)));
        return resp;
    }

    // Thêm vào TransportReportService
    @Transactional(readOnly = true)
    public List<TransportReport> findAllForExport(LocalDate fromDate, LocalDate toDate,
                                                  List<Long> shiftIds, List<Long> deviceIds) {
        DataScope scope = DataScope.of(DataScope.TRANSPORT);
        List<Long> ids = scope.creatorFilter() != null
                ? scopedIds(fromDate, toDate, shiftIds, deviceIds, scope, Pageable.unpaged()).getContent()
                : transportReportRepository.searchAllIds(fromDate, toDate, shiftIds, deviceIds, scope.departmentFilter());
        return transportReportRepository.findAllByIdWithDetails(ids);
    }

    @Transactional
    public void delete(Long id) {
        TransportReport report = transportReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));
        assertReportAccess(report);
        assertEditable(report.getReportDate());
        assertOwnerAll(report.getTrips(), "xoá");
        releaseDecisions(report.getTrips()); // chuyến đã khớp: mở lại bên kia + tính lại sản lượng (2026-12-09)
        transportReportRepository.delete(report);
        reconciliationEventPublisher.publishChanged();
    }

    // ============ Phần resolve quan hệ — không thuộc trách nhiệm của Mapper ============

    private void applyRelations(TransportReport report, TransportReportRequest request) {
        report.setShift(getOrThrow(shiftRepository, request.getShiftId(), "Ca"));
        // 2026-12-03 (chủ dự án: "xe thì sẽ thuộc đơn vị khác, người nhập là nhập chuyến cho nhân viên (thẻ lương) thuộc
        // đơn vị mình"): KHÔNG còn chặn theo đơn vị của XE — chặn theo đơn vị của Số thẻ lương (lái xe).
        report.setVehicle(getOrThrow(deviceRepository, request.getVehicleId(), "Số xe"));
        // 2026-12-20 (chủ dự án): Số thẻ lương không bắt buộc — trống thì không gán nhân viên (không có đơn vị để kiểm;
        // quyền XEM vẫn theo đơn vị của người nhập chuyến, xem TripOwnership.scopeDepartmentId)
        if (request.getEmployeeId() == null) {
            report.setEmployee(null);
            return;
        }
        User employee = getOrThrow(userRepository, request.getEmployeeId(), "Nhân viên");
        assertEmployeeInMyUnit(employee);
        report.setEmployee(employee);
    }

    /** Số thẻ lương (lái xe) phải thuộc đơn vị người đang nhập; tài khoản "thấy toàn bộ" được miễn. */
    private void assertEmployeeInMyUnit(User employee) {
        AppUserDetails me = SecurityUtils.currentUser();
        Long dept = employee.getDepartment() != null ? employee.getDepartment().getId() : null;
        if (me == null || !me.canAccessDepartment(dept)) {
            throw new ForbiddenException("Số thẻ lương " + TripOwnership.label(employee)
                    + " không thuộc đơn vị của bạn — chỉ được nhập chuyến cho nhân viên đơn vị mình.");
        }
    }

    private TransportReportTrip buildTrip(TransportReport report, TransportReportTripRequest tripReq) {
        TransportReportTrip trip = transportReportMapper.toTripEntity(tripReq);
        trip.setTransportReport(report);
        // 2026-12-20 (chủ dự án): số chuyến không bắt buộc — để trống = 0
        if (trip.getTripCount() == null) trip.setTripCount(0);
        // 2026-11-30 (chủ dự án: bỏ nút "Báo chuyến"): lưu là vào Đối chiếu NGAY — hai bên thấy số liệu của nhau, khớp thì tự tính sản lượng
        trip.setStatus(ApprovalStatus.PENDING);

        trip.setRainyDay(tripReq.getRainyDay() != null ? tripReq.getRainyDay() : false);
        trip.setSupplementaryVehicle(tripReq.getSupplementaryVehicle() != null ? tripReq.getSupplementaryVehicle() : false);
        trip.setVehicleShift(tripReq.getVehicleShift());

        ExcavationArea excavationArea = getOrThrow(excavationAreaRepository, areaIdOrDefault(tripReq.getExcavationAreaId()), "Khu vực xúc");
        trip.setExcavationArea(excavationArea);
        trip.setExcavator(tripReq.getExcavatorDeviceId() == null ? null : getOrThrow(deviceRepository, tripReq.getExcavatorDeviceId(), "Máy xúc"));
        trip.setLoadingPoint(tripReq.getLoadingPointId() == null ? null : getOrThrow(receivingPointRepository, tripReq.getLoadingPointId(), "Nơi nhận tải"));
        trip.setUnloadingPoint(getOrThrow(unloadingPointRepository, tripReq.getUnloadingPointId(), "Nơi dỡ tải"));

        CargoType cargoType = getOrThrow(cargoTypeRepository, tripReq.getCargoTypeId(), "Loại hàng");
        trip.setCargoType(cargoType);
        trip.setCargoGroup(cargoType.getCargoGroup());

        trip.setReceivingFloorGroup(
                floorGroupCalculator.calculate(excavationArea, tripReq.getReceivingFloor()));

        LoadLevel loadLevel = new LoadLevel();
        loadLevel.setType(tripReq.getLoadLevelType());
        loadLevel.setCustomValue(
                LoadLevel.customValueFor(tripReq.getLoadLevelType(), tripReq.getLoadLevelCustomValue()));
        trip.setLoadLevel(loadLevel);

        return trip;
    }

    /** Khu vực xúc để trống khi nhập liệu → mặc định Cao Sơn (mã CS) — chủ dự án chốt 2026-12-18. */
    private Long areaIdOrDefault(Long id) {
        if (id != null) return id;
        return excavationAreaRepository.findByCode(com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.AREA_CS)
                .map(ExcavationArea::getId)
                .orElseThrow(() -> new BadRequestException("Chưa chọn Khu vực xúc và danh mục chưa có khu vực mã CS (Cao Sơn) để làm mặc định"));
    }

    private <T, ID> T getOrThrow(JpaRepository<T, ID> repo, ID id, String label) {
        return repo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(label + " không tồn tại: " + id));
    }

    @Transactional
    public List<TransportReportResponse> bulkCreate(List<TransportReportRequest> requests) {
        List<TransportReportResponse> results = new ArrayList<>();
        for (TransportReportRequest request : requests) {
            results.add(create(request));
        }
        return results;
    }

    @Transactional
    public List<TransportReportResponse> bulkUpdate(List<TransportReportBulkUpdateItem> items) {
        List<TransportReportResponse> results = new ArrayList<>();
        for (TransportReportBulkUpdateItem item : items) {
            results.add(update(item.getId(), item.getData()));
        }
        return results;
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<TransportReport> reports = transportReportRepository.findAllById(ids);
        if (reports.size() != ids.size()) {
            Set<Long> foundIds = reports.stream().map(TransportReport::getId).collect(Collectors.toSet());
            List<Long> missingIds = ids.stream().filter(id -> !foundIds.contains(id)).toList();
            throw new ResourceNotFoundException("Không tìm thấy báo cáo với ID: " + missingIds);
        }
        reports.forEach(this::assertReportAccess);
        assertEditable(reports.stream().map(TransportReport::getReportDate).toArray(LocalDate[]::new));
        reports.forEach(r -> assertOwnerAll(r.getTrips(), "xoá"));
        releaseDecisions(reports.stream().flatMap(r -> r.getTrips().stream()).toList());
        transportReportRepository.deleteAll(reports);
        reconciliationEventPublisher.publishChanged();
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(reports.size())
                .build();
    }

    /**
     * Xoá SỐ NHIÊN LIỆU (tồn đầu / lĩnh / tồn cuối / sử dụng) của các ca — chuyến giữ nguyên (2026-12-22, chủ dự án: "xóa nhiên liệu thì
     * xóa nhiên liệu của xe thôi"). Trước đó nút Xoá ở Bảng báo nhiên liệu xoá cả ca kèm mọi chuyến. Cùng luật quyền như xoá ca.
     */
    @Transactional
    public BulkDeleteResponse bulkClearFuel(List<Long> ids) {
        List<TransportReport> reports = transportReportRepository.findAllById(ids);
        if (reports.size() != ids.size()) {
            Set<Long> foundIds = reports.stream().map(TransportReport::getId).collect(Collectors.toSet());
            List<Long> missingIds = ids.stream().filter(id -> !foundIds.contains(id)).toList();
            throw new ResourceNotFoundException("Không tìm thấy báo cáo với ID: " + missingIds);
        }
        reports.forEach(this::assertReportAccess);
        assertEditable(reports.stream().map(TransportReport::getReportDate).toArray(LocalDate[]::new));
        reports.forEach(r -> assertOwnerAll(r.getTrips(), "xoá"));
        reports.forEach(r -> {
            r.setFuelBeginning(null);
            r.setFuelEnding(null);
            r.setFuelReceived(null);
            r.setFuelUsed(null);
        });
        transportReportRepository.saveAll(reports);
        reconciliationEventPublisher.publishChanged();
        return BulkDeleteResponse.builder().requestedCount(ids.size()).deletedCount(reports.size()).build();
    }

    // ================= TRIP-LEVEL OPERATIONS =================

    @Transactional(readOnly = true)
    public TransportReportTripResponse getTrip(Long tripId) {
        TransportReportTrip trip = transportReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertTripView(trip);
        TransportReportTripResponse response = transportReportMapper.toTripResponse(trip);

        // Chuyến đang bị yêu cầu sửa thì kèm luôn ghi chú Thống kê đã gửi, để
        // form sửa chuyến hiện ngay lý do — trước đây đơn vị phải quay lại màn
        // Đối chiếu mới đọc được. Chốt 2026-09-09.
        if (trip.getStatus() == ApprovalStatus.REVISION_REQUESTED) {
            reconciliationDecisionRepository.findByTransportReportTrip_Id(tripId)
                    .ifPresent(d -> response.setRevisionNote(d.getNote()));
        }
        return response;
    }

    @Transactional
    public TransportReportTripResponse updateTrip(Long tripId, TransportReportTripUpdateRequest request) {
        return transportReportMapper.toTripResponse(applyTripUpdate(tripId, request, false));
    }

    /**
     * Cập nhật 1 chuyến theo Mã chuyến từ file Excel (2026-12-09) — như {@link #updateTrip}, thêm kiểm quyền "sửa" (đường nhập
     * Excel chỉ đòi quyền "thêm"). Chuyển phiếu thì nhiên liệu KHÔNG chép sang phiếu đích khi phiếu cũ còn chuyến (tránh đếm hai
     * lần khi sửa nhiều dòng); phiếu cũ hết chuyến thì nhiên liệu đi theo.
     */
    @Transactional
    public void updateTripFromExcel(Long tripId, TransportReportTripUpdateRequest request) {
        assertCanUpdate();
        applyTripUpdate(tripId, request, true);
    }

    /** Chỉ sửa nhiên liệu của phiếu chứa chuyến — không đụng chuyến nên không mở lại Đối chiếu. */
    @Transactional
    public void updateFuelFromExcel(Long tripId, Double beginning, Double ending, Double received) {
        assertCanUpdate();
        TransportReportTrip trip = transportReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertEditable(trip.getTransportReport().getReportDate());
        assertOwnerAll(List.of(trip), "sửa");
        applyFuel(trip.getTransportReport(), beginning, ending, received);
        transportReportRepository.save(trip.getTransportReport());
        reconciliationEventPublisher.publishChanged();
    }

    /** Xoá chuyến đã bị bỏ dòng khỏi file Excel (2026-12-09): như xoá nhiều chuyến, thêm kiểm quyền "xoá" (đường nhập chỉ đòi "thêm"). */
    @Transactional
    public void deleteTripsFromExcel(List<Long> tripIds) {
        assertCanDeleteFromExcel(tripIds);
        bulkDeleteTrips(tripIds);
    }

    @Transactional(readOnly = true)
    public void assertCanDeleteFromExcel(List<Long> tripIds) {
        AppUserDetails me = SecurityUtils.currentUser();
        if (me == null || !me.hasPermission(TransportChannel.resource(), "d")) {
            throw new ForbiddenException("Bạn không có quyền xoá báo chuyến Vận tải");
        }
        List<TransportReportTrip> trips = transportReportTripRepository.findAllById(tripIds);
        trips.forEach(this::assertTripAccess);
        assertEditable(trips.stream().map(t -> t.getTransportReport().getReportDate()).toArray(LocalDate[]::new));
        assertOwnerAll(trips, "xoá");
    }

    private void assertCanUpdate() {
        AppUserDetails me = SecurityUtils.currentUser();
        if (me == null || !me.hasPermission(TransportChannel.resource(), "u")) {
            throw new ForbiddenException("Bạn không có quyền sửa báo chuyến Vận tải — file chỉ thêm được chuyến mới");
        }
    }

    private TransportReportTrip applyTripUpdate(Long tripId, TransportReportTripUpdateRequest request, boolean fromExcel) {
        TransportReportTrip trip = transportReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        // 2026-12-03: xe được thuộc đơn vị khác — chỉ kiểm Số thẻ lương ĐÍCH (nếu đổi) thuộc đơn vị mình.
        if (request.getEmployeeId() != null) {
            assertEmployeeInMyUnit(getOrThrow(userRepository, request.getEmployeeId(), "Nhân viên"));
        }

        // 2026-11-30 (chủ dự án: "cho phép user chỉnh sửa" + khoá sổ hằng tháng): bỏ chốt 2026-09-09 "đã duyệt thì không
        // được sửa" — chuyến đã khớp sửa được (cặp được mở lại trong syncTripStatusToPending), chỉ chặn tháng đã khoá sổ.
        assertEditable(trip.getTransportReport().getReportDate(), request.getReportDate());
        assertOwnerAll(List.of(trip), "sửa");

        // Mở lại quyết định Đối chiếu TRƯỚC khi sửa (2026-12-09): nhóm "khớp tổng" được tìm theo Ngày/Ca/Số xe/Máy xúc CŨ
        reconciliationService.syncTripStatusToPending(trip.getId(), true);

        updateTripFields(trip, request);
        moveTripToTargetReport(trip, request, fromExcel);
        applyFuel(trip.getTransportReport(), request.getFuelBeginning(), request.getFuelEnding(), request.getFuelReceived());
        // Trước 2026-11-30: lưu = NHÁP, phải bấm "Báo chuyến" mới gửi lại (chốt 2026-11-27) — nay đã bỏ bước này
        trip.setStatus(ApprovalStatus.PENDING); // 2026-11-30: sửa xong vào lại Đối chiếu ngay (bỏ bước nháp/Báo chuyến)
        transportReportTripRepository.save(trip);
        // sửa lẻ thành NKSXLĐ (hoặc đổi chữ ký) → tự sinh dòng DaXit.NK còn thiếu (2026-12-22, "pm phải sinh tự động chứ")
        if (daXitSplitService.ensureTwins(trip.getTransportReport()) > 0) transportReportRepository.save(trip.getTransportReport());
        reconciliationEventPublisher.publishChanged();
        return trip;
    }

    /**
     * Chuyển chuyến sang phiếu khác khi người dùng đổi Ngày/Ca/Số xe/Số thẻ
     * lương ở form sửa chuyến. Bốn trường đó thuộc PHIẾU chứ không thuộc chuyến,
     * nên không thể "sửa tại chỗ" — phải tìm phiếu đích đúng bộ khoá (chưa có
     * thì tạo mới, chép lại số liệu nhiên liệu của phiếu cũ) rồi chuyển chuyến
     * sang. Bỏ trống trường nào thì giữ nguyên giá trị hiện tại của trường đó.
     *
     * <p>Chuyển xong mà phiếu cũ không còn chuyến nào thì XOÁ phiếu cũ — đúng
     * như {@code deleteTrip} vẫn làm khi xoá chuyến cuối cùng của một phiếu.
     * Không xoá thì phiếu rỗng vẫn hiện thành một dòng rác khi xuất Excel
     * ({@code TransportReportExcelExporter} cố ý ghi 1 dòng cho phiếu không có
     * chuyến), kèm theo số liệu nhiên liệu đã được chép sang phiếu mới nên bị
     * đếm hai lần.
     */
    private void moveTripToTargetReport(TransportReportTrip trip, TransportReportTripUpdateRequest request, boolean fromExcel) {
        TransportReport current = trip.getTransportReport();

        LocalDate targetDate = request.getReportDate() != null
                ? request.getReportDate() : current.getReportDate();
        Long targetShiftId = request.getShiftId() != null
                ? request.getShiftId() : current.getShift().getId();
        Long targetVehicleId = request.getVehicleId() != null
                ? request.getVehicleId() : current.getVehicle().getId();
        // 2026-12-20: phiếu có thể chưa gán thẻ lương (employee null); request không gửi employeeId = giữ như hiện tại
        Long currentEmployeeId = current.getEmployee() == null ? null : current.getEmployee().getId();
        Long targetEmployeeId = request.getEmployeeId() != null ? request.getEmployeeId() : currentEmployeeId;

        boolean unchanged = targetDate.equals(current.getReportDate())
                && targetShiftId.equals(current.getShift().getId())
                && targetVehicleId.equals(current.getVehicle().getId())
                && java.util.Objects.equals(targetEmployeeId, currentEmployeeId);
        if (unchanged) {
            return;
        }

        TransportReport target = (targetEmployeeId == null
                ? transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(
                        targetDate, targetShiftId, targetVehicleId)
                : transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(
                        targetDate, targetShiftId, targetVehicleId, targetEmployeeId))
                .orElseGet(() -> {
                    TransportReport created = new TransportReport();
                    created.setReportDate(targetDate);
                    created.setShift(shiftRepository.findById(targetShiftId)
                            .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy ca: " + targetShiftId)));
                    created.setVehicle(deviceRepository.findById(targetVehicleId)
                            .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy xe: " + targetVehicleId)));
                    if (targetEmployeeId != null) {
                        created.setEmployee(userRepository.findById(targetEmployeeId)
                                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên: " + targetEmployeeId)));
                    }
                    if (!fromExcel) {
                        created.setFuelBeginning(current.getFuelBeginning());
                        created.setFuelEnding(current.getFuelEnding());
                        created.setFuelReceived(current.getFuelReceived());
                        created.recalculateFuelUsed();
                    }
                    return transportReportRepository.save(created);
                });

        current.getTrips().remove(trip);
        trip.setTransportReport(target);
        target.getTrips().add(trip);
        transportReportRepository.save(target);

        // Đẩy khoá ngoại mới của chuyến xuống DB TRƯỚC khi xoá phiếu cũ, nếu
        // không sẽ vi phạm ràng buộc khoá ngoại lúc flush.
        transportReportTripRepository.saveAndFlush(trip);
        if (current.getTrips().isEmpty()) {
            if (fromExcel) {
                applyFuel(target, target.getFuelBeginning() == null ? current.getFuelBeginning() : null,
                        target.getFuelEnding() == null ? current.getFuelEnding() : null,
                        target.getFuelReceived() == null ? current.getFuelReceived() : null);
            }
            transportReportRepository.delete(current);
        }
    }

    /** Ghi nhiên liệu đầu xe lên phiếu khi sửa chuyến có gửi kèm (2026-12-08) — ô trống giữ nguyên. */
    static void applyFuel(TransportReport report, Double beginning, Double ending, Double received) {
        if (report == null || (beginning == null && ending == null && received == null)) return;
        if (beginning != null) report.setFuelBeginning(beginning);
        if (ending != null) report.setFuelEnding(ending);
        if (received != null) report.setFuelReceived(received);
        report.recalculateFuelUsed();
    }

    /** Gỡ quyết định Đối chiếu của các chuyến sắp bị thay (sửa phiếu) — xem ExcavationReportService.releaseDecisions. */
    void releaseDecisions(List<TransportReportTrip> oldTrips) {
        List<Long> ids = oldTrips.stream().map(TransportReportTrip::getId).filter(Objects::nonNull).toList();
        if (ids.isEmpty()) return;
        var decisions = reconciliationDecisionRepository.findByTransportReportTrip_IdIn(ids);
        if (decisions.isEmpty()) return;
        decisions.forEach(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
        });
        reconciliationDecisionRepository.deleteAll(decisions);
        reconciliationDecisionRepository.flush();
    }

    @Transactional
    public void deleteTrip(Long tripId) {
        TransportReportTrip trip = transportReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertEditable(trip.getTransportReport().getReportDate());
        assertOwnerAll(List.of(trip), "xoá");

        // Xóa reconciliation decision liên quan trước — cặp đã khớp thì mở lại bên kia + tính lại sản lượng (2026-11-30)
        reconciliationDecisionRepository.findByTransportReportTrip_Id(tripId).ifPresent(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
            reconciliationDecisionRepository.delete(d);
        });

        TransportReport report = trip.getTransportReport();
        var oldCoal = daXitSplitService.coalSignatures(report);
        report.getTrips().remove(trip);
        daXitSplitService.sync(report, oldCoal); // xoá chuyến NKSXLĐ cuối cùng của một chữ ký → gỡ dòng DaXit.NK chưa nhập Trừ vơi đi kèm

        if (report.getTrips().isEmpty()) {
            transportReportRepository.delete(report);
        } else {
            transportReportRepository.save(report);
        }
        reconciliationEventPublisher.publishChanged();
    }

    @Transactional
    public List<TransportReportTripResponse> bulkUpdateTrips(List<TripBulkUpdateItem> items) {
        List<TransportReportTripResponse> results = new ArrayList<>();
        for (TripBulkUpdateItem item : items) {
            TransportReportTrip trip = transportReportTripRepository.findById(item.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + item.getId()));
            assertTripAccess(trip);

            // 2026-11-30: chuyến đã khớp sửa được (cặp mở lại ở syncTripStatusToPending), chỉ chặn tháng đã khoá sổ
            assertEditable(trip.getTransportReport().getReportDate());
            assertOwnerAll(List.of(trip), "sửa");

            // Mở lại quyết định Đối chiếu theo giá trị CŨ rồi mới sửa (xem applyTripUpdate)
            reconciliationService.syncTripStatusToPending(trip.getId(), true);
            updateTripFields(trip, item.getData());
            // Trước 2026-11-30: lưu = NHÁP, phải bấm "Báo chuyến" mới gửi lại (chốt 2026-11-27) — nay đã bỏ bước này
            trip.setStatus(ApprovalStatus.PENDING); // 2026-11-30: sửa xong vào lại Đối chiếu ngay (bỏ bước nháp/Báo chuyến)
            results.add(transportReportMapper.toTripResponse(trip));
        }

        List<TransportReportTrip> saved = results.stream()
                .map(r -> transportReportTripRepository.findById(r.getId()).orElseThrow())
                .toList();
        transportReportTripRepository.saveAll(saved);
        // tự sinh dòng DaXit.NK còn thiếu của các phiếu vừa sửa (2026-12-22, "pm phải sinh tự động chứ")
        saved.stream().map(TransportReportTrip::getTransportReport).distinct()
                .filter(r -> daXitSplitService.ensureTwins(r) > 0)
                .forEach(transportReportRepository::save);
        reconciliationEventPublisher.publishChanged();
        return results;
    }

    /**
     * "Báo chuyến": chuyển các chuyến NHÁP (DRAFT) sang Chờ duyệt (PENDING) để vào Đối chiếu.
     * Chuyến không còn là nháp (đã báo / đã duyệt / đang yêu cầu sửa) thì bỏ qua — báo lại nhiều lần không đổi gì.
     * @return số chuyến đã báo
     */
    @Transactional
    public int submitTrips(List<Long> tripIds) {
        List<TransportReportTrip> trips = transportReportTripRepository.findAllById(tripIds);
        int submitted = 0;
        for (TransportReportTrip trip : trips) {
            assertTripAccess(trip);
            if (trip.getStatus() != ApprovalStatus.DRAFT) continue;
            trip.setStatus(ApprovalStatus.PENDING);
            reconciliationService.syncTripStatusToPending(trip.getId(), true);
            submitted++;
        }
        transportReportTripRepository.saveAll(trips);
        if (submitted > 0) reconciliationEventPublisher.publishChanged();
        return submitted;
    }

    @Transactional
    public BulkDeleteResponse bulkDeleteTrips(List<Long> tripIds) {
        List<TransportReportTrip> trips = transportReportTripRepository.findAllById(tripIds);
        if (trips.size() != tripIds.size()) {
            Set<Long> foundIds = trips.stream().map(TransportReportTrip::getId).collect(Collectors.toSet());
            List<Long> missingIds = tripIds.stream().filter(id -> !foundIds.contains(id)).toList();
            throw new ResourceNotFoundException("Không tìm thấy chuyến: " + missingIds);
        }
        trips.forEach(this::assertTripAccess);
        assertEditable(trips.stream().map(t -> t.getTransportReport().getReportDate()).toArray(LocalDate[]::new));
        assertOwnerAll(trips, "xoá");

        // Xóa reconciliation decisions liên quan trước — cặp đã khớp thì mở lại bên kia + tính lại sản lượng (2026-11-30)
        reconciliationDecisionRepository.findByTransportReportTrip_IdIn(tripIds).forEach(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
            reconciliationDecisionRepository.delete(d);
        });

        // Nhóm chuyến theo report
        Map<Long, List<TransportReportTrip>> tripsByReport = trips.stream()
                .collect(Collectors.groupingBy(t -> t.getTransportReport().getId()));

        for (Map.Entry<Long, List<TransportReportTrip>> entry : tripsByReport.entrySet()) {
            TransportReport report = entry.getValue().get(0).getTransportReport();
            var oldCoal = daXitSplitService.coalSignatures(report);
            report.getTrips().removeAll(entry.getValue());
            daXitSplitService.sync(report, oldCoal); // gỡ dòng DaXit.NK chưa nhập Trừ vơi của chuyến NKSXLĐ vừa xoá

            if (report.getTrips().isEmpty()) {
                transportReportRepository.delete(report);
            } else {
                transportReportRepository.save(report);
            }
        }

        reconciliationEventPublisher.publishChanged();
        return BulkDeleteResponse.builder()
                .requestedCount(tripIds.size())
                .deletedCount(trips.size())
                .build();
    }

    private void updateTripFields(TransportReportTrip trip, TransportReportTripRequest request) {
        trip.setRainyDay(request.getRainyDay() != null ? request.getRainyDay() : false);
        trip.setSupplementaryVehicle(request.getSupplementaryVehicle() != null ? request.getSupplementaryVehicle() : false);
        trip.setVehicleShift(request.getVehicleShift());

        trip.setExcavationArea(getOrThrow(excavationAreaRepository, areaIdOrDefault(request.getExcavationAreaId()), "Khu vực xúc"));
        trip.setExcavator(request.getExcavatorDeviceId() == null ? null : getOrThrow(deviceRepository, request.getExcavatorDeviceId(), "Máy xúc"));
        trip.setLoadingPoint(request.getLoadingPointId() == null ? null : getOrThrow(receivingPointRepository, request.getLoadingPointId(), "Nơi nhận tải"));
        trip.setUnloadingPoint(getOrThrow(unloadingPointRepository, request.getUnloadingPointId(), "Nơi dỡ tải"));

        trip.setReceivingFloor(request.getReceivingFloor());
        trip.setReceivingFloorGroup(floorGroupCalculator.calculate(trip.getExcavationArea(), request.getReceivingFloor()));
        trip.setUnloadingFloor(request.getUnloadingFloor());
        trip.setTotalRouteDistanceKm(request.getTotalRouteDistanceKm());
        trip.setTotalRouteLiftM(request.getTotalRouteLiftM());
        trip.setLocalSlopeDistanceKm(request.getLocalSlopeDistanceKm());
        trip.setLocalSlopeM(request.getLocalSlopeM());

        CargoType cargoType = getOrThrow(cargoTypeRepository, request.getCargoTypeId(), "Loại hàng");
        trip.setCargoType(cargoType);
        trip.setCargoGroup(cargoType.getCargoGroup());

        trip.setTripCount(request.getTripCount() != null ? request.getTripCount() : 0);

        // Sáu trường "(Báo chuyến)" phục vụ tính sản lượng (B5). Ở nhánh TẠO
        // mới chúng được MapStruct tự ánh xạ; nhánh SỬA này viết tay nên phải
        // gán tường minh, nếu không sửa phiếu sẽ âm thầm xoá mất chúng.
        trip.setAverageLift(request.getAverageLift()); // Nâng tải bình quân (2026-12-03), chỉ theo dõi
        trip.setWeighedWeightTon(request.getWeighedWeightTon());
        trip.setProvisionalModel(request.getProvisionalModel());
        trip.setProvisionalDensity(request.getProvisionalDensity());
        trip.setCtnbDeviationCoefficient(request.getCtnbDeviationCoefficient());
        trip.setDeductionAmount(request.getDeductionAmount());
        trip.setWasteRockTon(request.getWasteRockTon());

        LoadLevel loadLevel = new LoadLevel();
        loadLevel.setType(request.getLoadLevelType());
        loadLevel.setCustomValue(
                LoadLevel.customValueFor(request.getLoadLevelType(), request.getLoadLevelCustomValue()));
        trip.setLoadLevel(loadLevel);
    }
}
