package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationReportTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ExcavationTripBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportBulkUpdateItem;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavationReportTripResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.mapper.ExcavationReportMapper;
import com.ecotel.thong_ke_cao_son.model.CargoType;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.ExcavationReport;
import com.ecotel.thong_ke_cao_son.model.ExcavationReportTrip;
import com.ecotel.thong_ke_cao_son.model.LoadLevel;
import com.ecotel.thong_ke_cao_son.model.User;
import com.ecotel.thong_ke_cao_son.repository.PickupPointRepository;
import com.ecotel.thong_ke_cao_son.model.PickupPoint;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.context.annotation.Lazy;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ExcavationReportService {

    private final ExcavationReportRepository excavationReportRepository;
    private final ExcavationReportTripRepository excavationReportTripRepository;
    private final ReconciliationDecisionRepository reconciliationDecisionRepository;
    private final ShiftRepository shiftRepository;
    private final DeviceRepository deviceRepository;
    private final LocationRepository locationRepository;
    private final PickupPointRepository pickupPointRepository;
    private final UserRepository userRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final ExcavationReportMapper excavationReportMapper;
    private final ReconciliationEventPublisher reconciliationEventPublisher;
    @Lazy
    private final ReconciliationService reconciliationService;

    // Xem javadoc tương ứng ở TransportReportService — cùng lý do, cùng thiết kế.
    private void assertDepartmentAccess(Long targetDepartmentId) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user == null || !user.canAccessDepartment(targetDepartmentId)) {
            throw new ForbiddenException("Không có quyền truy cập dữ liệu Khai thác của đơn vị khác");
        }
    }

    /** Chặn XEM phiếu ngoài Phạm vi dữ liệu (2026-12-08): thấy được khi có ít nhất 1 chuyến trong phạm vi. */
    private void assertReportView(ExcavationReport report) {
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        var fallback = report.getExcavatorDevice().getDepartment();
        boolean ok = report.getTrips() == null || report.getTrips().isEmpty()
                ? scope.allows(null, fallback)
                : report.getTrips().stream().anyMatch(t -> scope.allows(t.getCreatedBy(), fallback));
        if (!ok) throw new ForbiddenException("Không có quyền xem dữ liệu Khai thác này (ngoài phạm vi dữ liệu của bạn)");
    }

    private void assertTripView(ExcavationReportTrip trip) {
        if (!DataScope.of(DataScope.EXCAVATION).allows(trip.getCreatedBy(),
                trip.getExcavationReport().getExcavatorDevice().getDepartment())) {
            throw new ForbiddenException("Không có quyền xem chuyến Khai thác này (ngoài phạm vi dữ liệu của bạn)");
        }
    }

    private Page<ExcavationReport> scopedSearch(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> excavatorIds,
                                                List<Long> receivingLocationIds, List<String> excavationFloors,
                                                DataScope scope, Pageable pageable) {
        return scope.creatorFilter() != null
                ? excavationReportRepository.searchByCreator(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds,
                        excavationFloors, scope.creatorFilter(), pageable)
                : excavationReportRepository.search(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds,
                        excavationFloors, scope.departmentFilter(), pageable);
    }

    /** Bỏ khỏi phiếu (bản trả về) các chuyến ngoài phạm vi — phiếu có chuyến của nhiều người nhập. */
    private static ExcavationReportResponse keepInScope(ExcavationReportResponse resp, ExcavationReport report, DataScope scope) {
        if (scope.isAll() || resp.getTrips() == null || report.getTrips() == null) return resp;
        java.util.Map<Long, User> creatorById = new java.util.HashMap<>();
        report.getTrips().forEach(t -> creatorById.put(t.getId(), t.getCreatedBy()));
        var fallback = report.getExcavatorDevice().getDepartment();
        resp.getTrips().removeIf(t -> !scope.allows(creatorById.get(t.getId()), fallback));
        return resp;
    }

    /** Id các chuyến trong Phạm vi dữ liệu (xuất Excel); null = phạm vi Toàn bộ. */
    public java.util.Set<Long> tripIdsInScope(List<ExcavationReport> reports) {
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        if (scope.isAll()) return null;
        java.util.Set<Long> ids = new java.util.HashSet<>();
        for (ExcavationReport r : reports) {
            for (ExcavationReportTrip t : r.getTrips()) {
                if (scope.allows(t.getCreatedBy(), r.getExcavatorDevice().getDepartment())) ids.add(t.getId());
            }
        }
        return ids;
    }

    /** 2026-12-03 (chủ dự án): đơn vị của chuyến = đơn vị NGƯỜI NHẬP; chuyến cũ chưa ghi người nhập → đơn vị của máy xúc. */
    private void assertTripAccess(ExcavationReportTrip trip) {
        assertDepartmentAccess(TripOwnership.scopeDepartmentId(trip.getCreatedBy(),
                trip.getExcavationReport().getExcavatorDevice().getDepartment()));
    }

    /** Phiếu thuộc đơn vị người nhập các chuyến của nó (chuyến đầu tiên có ghi người nhập); phiếu cũ → đơn vị của máy xúc. */
    private void assertReportAccess(ExcavationReport report) {
        User creator = report.getTrips() == null ? null : report.getTrips().stream()
                .map(ExcavationReportTrip::getCreatedBy).filter(java.util.Objects::nonNull).findFirst().orElse(null);
        assertDepartmentAccess(TripOwnership.scopeDepartmentId(creator, report.getExcavatorDevice().getDepartment()));
    }

    // Lọc XEM theo DataScope — fail-closed (Quality Gate lượt 3 của Codex, 2026-09-10): tài khoản không xác định / chưa
    // gán đơn vị mà phạm vi là "đơn vị" → 403 ngay, không bao giờ "không lọc".

    // 2026-11-30 (chủ dự án): form Khai thác theo Phân loại — danh mục cho các trường mới của chuyến. Tiêm qua trường
    // (không bắt buộc) để test đơn vị cũ dựng service bằng constructor không phải đổi.
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.repository.ClassificationRepository classificationRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.repository.ExcavationAreaRepository excavationAreaRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.repository.ReceivingPointRepository receivingPointRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private com.ecotel.thong_ke_cao_son.repository.UnloadingPointRepository unloadingPointRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ExcavationTripMetricsService metricsService;

    /** Gán các trường của form Khai thác theo Phân loại (đều không bắt buộc — id trống thì để trống). */
    private void applyClassifiedFields(ExcavationReportTrip trip, ExcavationReportTripRequest r) {
        trip.setClassification(ref(classificationRepository, r.getClassificationId(), "Phân loại"));
        // để trống → Cao Sơn (CS), chủ dự án 2026-12-18
        trip.setExcavationArea(r.getExcavationAreaId() != null
                ? ref(excavationAreaRepository, r.getExcavationAreaId(), "Khu vực xúc")
                : excavationAreaRepository.findByCode(com.ecotel.thong_ke_cao_son.service.production.ProductionKeys.AREA_CS).orElse(null));
        trip.setReceivingPoint(ref(receivingPointRepository, r.getReceivingPointId(), "Nơi dỡ tải (vỉa/kho)"));
        trip.setUnloadingPoint(ref(unloadingPointRepository, r.getUnloadingPointId(), "Nơi chuyển đến"));
        trip.setSurveyFactor(r.getSurveyFactor());
        trip.setSurveyFactorSoil(r.getSurveyFactorSoil());
        trip.setSurveyFactorMud(r.getSurveyFactorMud());
        trip.setDeductionAmount(r.getDeductionAmount());
    }

    private <T> T ref(JpaRepository<T, Long> repo, Long id, String label) {
        if (id == null) return null;
        if (repo == null) throw new IllegalStateException("Thiếu danh mục " + label);
        return getOrThrow(repo, id, label);
    }

    /** Tính trước cột tự tính cho các dòng đang nhập (chưa lưu) — id không tồn tại thì coi như trống. */
    @Transactional(readOnly = true)
    public List<com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics> previewMetrics(
            List<com.ecotel.thong_ke_cao_son.dto.request.ExcavationMetricsPreviewItem> items) {
        if (metricsService == null) return List.of();
        ExcavationTripMetricsService.Cache cache = new ExcavationTripMetricsService.Cache();
        java.util.Map<Long, Device> devices = new java.util.HashMap<>();
        java.util.Map<Long, CargoType> cargos = new java.util.HashMap<>();
        java.util.Map<Long, String> classCodes = new java.util.HashMap<>();
        List<com.ecotel.thong_ke_cao_son.dto.response.ExcavationTripMetrics> out = new ArrayList<>();
        for (var it : items) {
            Device vehicle = it.getVehicleId() == null ? null
                    : devices.computeIfAbsent(it.getVehicleId(), id -> deviceRepository.findById(id).orElse(null));
            CargoType cargo = it.getCargoTypeId() == null ? null
                    : cargos.computeIfAbsent(it.getCargoTypeId(), id -> cargoTypeRepository.findById(id).orElse(null));
            String classCode = it.getClassificationId() == null || classificationRepository == null ? null
                    : classCodes.computeIfAbsent(it.getClassificationId(),
                            id -> classificationRepository.findById(id).map(c -> c.getCode()).orElse(null));
            out.add(metricsService.compute(new ExcavationTripMetricsService.Input(
                    it.getReportDate(), classCode, vehicle, it.getExcavatorDeviceId(), cargo,
                    it.getExcavationAreaId(), it.getUnloadingPointId(), it.getTripCount(),
                    it.getLoadLevelType(), it.getLoadLevelCustomValue(), it.getExcavationFloor(), it.getSurveyFactor(),
                    it.getReceivingPointId() == null || receivingPointRepository == null ? null
                            : receivingPointRepository.findById(it.getReceivingPointId()).orElse(null),
                    it.getSurveyFactorSoil(), it.getSurveyFactorMud(), it.getDeductionAmount()), cache));
        }
        return out;
    }

    /** Phiếu + các chuyến, mỗi chuyến kèm cột tự tính. */
    private ExcavationReportResponse toFullResponse(ExcavationReport report) {
        ExcavationReportResponse resp = excavationReportMapper.toResponse(report);
        if (metricsService != null && resp.getTrips() != null) {
            java.util.Map<Long, ExcavationReportTrip> byId = new java.util.HashMap<>();
            report.getTrips().forEach(t -> byId.put(t.getId(), t));
            ExcavationTripMetricsService.Cache cache = new ExcavationTripMetricsService.Cache();
            resp.getTrips().forEach(tr -> {
                ExcavationReportTrip t = byId.get(tr.getId());
                if (t != null) tr.setMetrics(metricsService.compute(t, cache));
            });
        }
        return resp;
    }

    /** Gắn các cột tự tính (Mô hình, Than xít, Tổng m3…) vào kết quả trả về. */
    private ExcavationReportTripResponse withMetrics(ExcavationReportTripResponse resp, ExcavationReportTrip trip) {
        if (metricsService != null && resp != null) {
            resp.setMetrics(metricsService.compute(trip));
        }
        return resp;
    }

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

    /** "ai nhập thì người đó mới được phép chỉnh sửa", "áp dụng cho cả khai thác" (chủ dự án 2026-12-03). */
    private void assertOwnerAll(java.util.Collection<ExcavationReportTrip> trips, String action) {
        if (tripOwnership != null) {
            tripOwnership.assertCanModifyAll(trips.stream().map(ExcavationReportTrip::getCreatedBy).toList(), action);
        }
    }

    @Transactional
    public ExcavationReportResponse create(ExcavationReportRequest request) {
        assertEditable(request.getReportDate());
        ExcavationReport report = excavationReportMapper.toEntity(request);
        applyRelations(report, request);
        report.recalculateFuelUsed();

        User creator = currentCreator(); // Người nhập chuyến (2026-12-03)
        for (ExcavationReportTripRequest tripReq : request.getTrips()) {
            ExcavationReportTrip trip = buildTrip(report, tripReq);
            trip.setCreatedBy(creator);
            report.getTrips().add(trip);
        }

        excavationReportRepository.save(report);
        reconciliationEventPublisher.publishChanged();
        return toFullResponse(report);
    }

    /**
     * BỔ SUNG CHUYẾN TỪ ĐỐI CHIẾU (2026-12-04, chủ dự án: "cho thêm phương án để 1 trong 2 bên bổ sung chuyến ấy, bổ sung thẳng
     * vào bảng này rồi ăn ngược ra bảng báo chuyến"). Phiếu Khai thác cùng Ngày + Ca + Máy xúc + Thẻ lương (trống nếu không có)
     * + Tầng xúc (so theo số) đã có → THÊM CHUYẾN vào phiếu đó; chưa có thì tạo phiếu mới như {@link #create}.
     */
    @Transactional
    public ExcavationReportResponse createOrAppend(ExcavationReportRequest request) {
        List<ExcavationReport> candidates = request.getEmployeeId() != null
                ? excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
                        request.getReportDate(), request.getShiftId(), request.getExcavatorDeviceId(), request.getEmployeeId())
                        .map(List::of).orElse(List.of())
                : excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(
                        request.getReportDate(), request.getShiftId(), request.getExcavatorDeviceId());
        String floor = floorKey(request.getExcavationFloor());
        ExcavationReport existing = candidates.stream()
                .filter(r -> floorKey(r.getExcavationFloor()).equals(floor))
                .findFirst().orElse(null);
        if (existing == null) return create(request);
        assertReportAccess(existing);
        assertEditable(existing.getReportDate());
        applyFuel(existing, request.getFuelBeginning(), request.getFuelEnding(), request.getFuelReceived()); // như Vận tải: ô trống giữ nguyên
        User creator = currentCreator();
        for (ExcavationReportTripRequest tripReq : request.getTrips()) {
            ExcavationReportTrip trip = buildTrip(existing, tripReq);
            trip.setCreatedBy(creator);
            existing.getTrips().add(trip);
        }
        excavationReportRepository.save(existing);
        reconciliationEventPublisher.publishChanged();
        return toFullResponse(existing);
    }

    /**
     * Sửa phiếu = THAY toàn bộ chuyến (chuyến cũ bị xoá) → phải gỡ quyết định Đối chiếu của chuyến cũ TRƯỚC, giống xoá chuyến
     * (cặp đã khớp thì mở lại bên kia). Thiếu bước này, phiếu có chuyến đã khớp sửa không được: "Data integrity violation"
     * (khoá ngoại reconciliation_decisions → excavation_report_trips) — lỗi thật trên 6883 ngày 2026-12-08.
     */
    void releaseDecisions(List<ExcavationReportTrip> oldTrips) {
        List<Long> ids = oldTrips.stream().map(ExcavationReportTrip::getId).filter(java.util.Objects::nonNull).toList();
        if (ids.isEmpty()) return;
        var decisions = reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(ids);
        if (decisions.isEmpty()) return;
        decisions.forEach(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
        });
        reconciliationDecisionRepository.deleteAll(decisions);
        reconciliationDecisionRepository.flush(); // xoá quyết định xuống CSDL trước khi chuyến cũ bị xoá
    }

    /** Ghi nhiên liệu lên phiếu khi sửa chuyến có gửi kèm (2026-12-08, dòng trùng chuyến đã báo "cập nhật tất cả") — ô trống giữ nguyên. */
    static void applyFuel(ExcavationReport report, Double beginning, Double ending, Double received) {
        if (report == null || (beginning == null && ending == null && received == null)) return;
        if (beginning != null) report.setFuelBeginning(beginning);
        if (ending != null) report.setFuelEnding(ending);
        if (received != null) report.setFuelReceived(received);
        report.recalculateFuelUsed();
    }

    /** Tầng so theo SỐ: "+310" = "310"; trống = "". */
    /**
     * Chuyến chuyển phiếu có dùng lại phiếu cùng Ngày/Ca/Máy xúc/Tầng không: từ Excel thì luôn dùng lại; từ form thì chỉ khi
     * đang ĐỔI Tầng xúc (đổi Ngày/Ca/Máy từ form vẫn tạo phiếu riêng như trước — phiếu không thẻ lương không định danh duy nhất).
     */
    static boolean reuseTargetReport(boolean fromExcel, String targetFloor, String currentFloor) {
        return fromExcel || !floorKey(targetFloor).equals(floorKey(currentFloor));
    }

    static String floorKey(String v) {
        if (v == null) return "";
        java.util.regex.Matcher m = java.util.regex.Pattern.compile("[-+]?\\d+(?:[.,]\\d+)?").matcher(v.trim());
        if (!m.find()) return v.trim().toLowerCase();
        return new java.math.BigDecimal(m.group().replace(",", ".")).stripTrailingZeros().toPlainString();
    }

    @Transactional
    public ExcavationReportResponse update(Long id, ExcavationReportRequest request) {
        ExcavationReport report = excavationReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));

        // Xem chú thích ở TransportReportService.update — cùng lỗ hổng, cùng
        // cách sửa: xác minh đơn vị của máy xúc HIỆN TẠI (nguồn) trước khi
        // đụng gì tới report; xe/máy xúc ĐÍCH vẫn kiểm tra ở applyRelations.
        assertReportAccess(report);
        assertEditable(report.getReportDate(), request.getReportDate());
        assertOwnerAll(report.getTrips(), "sửa");
        // Sửa phiếu = thay toàn bộ chuyến → mỗi chuyến giữ đúng người nhập của nó (xem TripCreators)
        List<User> creators = TripCreators.keep(
                report.getTrips().stream().map(t -> new TripCreators.Key(java.util.Arrays.asList(
                        t.getVehicle() == null ? null : t.getVehicle().getId(),
                        t.getReceivingPoint() == null ? null : t.getReceivingPoint().getId(),
                        t.getUnloadingPoint() == null ? null : t.getUnloadingPoint().getId(),
                        t.getCargoType() == null ? null : t.getCargoType().getId()), t.getTripCount())).toList(),
                report.getTrips().stream().map(ExcavationReportTrip::getCreatedBy).toList(),
                request.getTrips().stream().map(t -> new TripCreators.Key(java.util.Arrays.asList(
                        t.getVehicleId(), t.getReceivingPointId(), t.getUnloadingPointId(), t.getCargoTypeId()),
                        t.getTripCount())).toList(),
                this::currentCreator);

        excavationReportMapper.updateEntity(request, report);
        applyRelations(report, request);
        report.recalculateFuelUsed();

        releaseDecisions(report.getTrips());
        report.getTrips().clear();
        int index = 0;
        for (ExcavationReportTripRequest tripReq : request.getTrips()) {
            ExcavationReportTrip trip = buildTrip(report, tripReq);
            trip.setCreatedBy(creators.get(index++));
            report.getTrips().add(trip);
        }

        excavationReportRepository.save(report);
        reconciliationEventPublisher.publishChanged();
        return toFullResponse(report);
    }

    /**
     * NHIỀU phiếu trong MỘT yêu cầu (2026-12-08, "chọn 200 dòng ấn chỉnh sửa thì bị treo") — như TransportReportService.getByIds:
     * một truy vấn (chuyến/danh mục nạp theo lô — default_batch_fetch_size), cùng kiểm quyền như getById, phiếu không xem được
     * thì bỏ qua, giữ thứ tự `ids`.
     */
    @Transactional(readOnly = true)
    public List<ExcavationReportResponse> getByIds(List<Long> ids) {
        List<Long> distinct = ids == null ? List.of() : ids.stream().filter(java.util.Objects::nonNull).distinct().toList();
        if (distinct.isEmpty()) return List.of();
        if (distinct.size() > TransportReportService.MAX_BATCH_IDS) {
            throw new com.ecotel.thong_ke_cao_son.exception.BadRequestException(
                    "Chỉ mở tối đa " + TransportReportService.MAX_BATCH_IDS + " phiếu một lần — bỏ bớt dòng đã chọn.");
        }
        java.util.Map<Long, ExcavationReport> byId = new java.util.HashMap<>();
        for (ExcavationReport r : excavationReportRepository.findAllById(distinct)) byId.put(r.getId(), r);
        List<ExcavationReportResponse> out = new java.util.ArrayList<>(byId.size());
        for (Long id : distinct) {
            ExcavationReport report = byId.get(id);
            if (report == null) continue;
            try {
                assertReportAccess(report);
                assertReportView(report);
            } catch (com.ecotel.thong_ke_cao_son.exception.ForbiddenException e) {
                continue;
            }
            out.add(toFullResponse(report));
        }
        return out;
    }

    @Transactional(readOnly = true)
    public ExcavationReportResponse getById(Long id) {
        ExcavationReport report = excavationReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));
        assertReportAccess(report);
        assertReportView(report);
        return toFullResponse(report);
    }

    /** Bảng báo nhiên liệu: chỉ phiếu đã có nhiên liệu (xem {@link ExcavationReportRepository#searchFuel}). */
    @Transactional(readOnly = true)
    public PageResponse<ExcavationReportResponse> searchFuel(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds,
                                                             List<Long> excavatorIds, Pageable pageable) {
        DateRangeGuard.requireOrdered(fromDate, toDate);
        User me = currentCreator();
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        return PageResponse.from(excavationReportRepository
                .searchFuel(fromDate, toDate, shiftIds, excavatorIds, scope.creatorFilter(), scope.departmentFilter(), pageable)
                .map(r -> markCanModify(toFullResponse(r), r, me)));
    }

    @Transactional(readOnly = true)
    public PageResponse<ExcavationReportResponse> search(LocalDate fromDate, LocalDate toDate,
                                                             List<Long> shiftIds, List<Long> excavatorIds,
                                                             List<Long> receivingLocationIds,
                                                             List<String> excavationFloors,
                                                             Pageable pageable) {
        DateRangeGuard.requireOrdered(fromDate, toDate); // 2026-12-08: không còn "tải tất cả"
        User me = currentCreator();
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        return PageResponse.from(scopedSearch(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds, excavationFloors,
                        scope, pageable)
                .map(r -> keepInScope(markCanModify(toFullResponse(r), r, me), r, scope)));
    }

    /** Nguồn cho bảng phân trang máy chủ (TripGridService, 2026-12-08): phiếu (kèm cột tự tính) + người nhập của từng chuyến. */
    public record GridSource(ExcavationReportResponse report, java.util.Map<Long, Long> creatorByTrip) {
    }

    @Transactional(readOnly = true)
    public List<GridSource> gridSource(LocalDate fromDate, LocalDate toDate, List<Long> shiftIds, List<Long> excavatorIds,
                                       List<Long> receivingLocationIds, List<String> excavationFloors) {
        DateRangeGuard.requireOrdered(fromDate, toDate);
        List<GridSource> out = new ArrayList<>();
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        for (ExcavationReport r : scopedSearch(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds,
                excavationFloors, scope, Pageable.unpaged()).getContent()) {
            java.util.Map<Long, Long> creators = new java.util.HashMap<>();
            r.getTrips().forEach(t -> creators.put(t.getId(), t.getCreatedBy() != null ? t.getCreatedBy().getId() : null));
            out.add(new GridSource(keepInScope(toFullResponse(r), r, scope), creators));
        }
        return out;
    }

    /** Gắn cờ canModify cho từng chuyến — giao diện làm mờ nút Sửa/Xoá khi chọn chuyến của người khác (2026-12-03). */
    private ExcavationReportResponse markCanModify(ExcavationReportResponse resp, ExcavationReport report, User me) {
        if (resp.getTrips() == null || report.getTrips() == null) return resp;
        java.util.Map<Long, User> creatorById = new java.util.HashMap<>();
        report.getTrips().forEach(t -> creatorById.put(t.getId(), t.getCreatedBy()));
        resp.getTrips().forEach(t -> t.setCanModify(TripOwnership.canModify(creatorById.get(t.getId()), me)));
        return resp;
    }

    /** Toàn bộ giá trị Tầng xúc trong khoảng ngày — xem javadoc repository. */
    @Transactional(readOnly = true)
    public List<String> getDistinctExcavationFloors(LocalDate fromDate, LocalDate toDate) {
        // Phạm vi "của tôi" dùng đơn vị làm giới hạn trên (chỉ là danh sách gợi ý Tầng xúc)
        DataScope scope = DataScope.of(DataScope.EXCAVATION);
        Long dept = scope.isAll() ? null : scope.departmentId();
        if (!scope.isAll() && dept == null) throw new ForbiddenException("Tài khoản chưa gán đơn vị — không có quyền xem dữ liệu Khai thác");
        return excavationReportRepository.findDistinctExcavationFloors(fromDate, toDate, dept);
    }

    /**
     * Dùng cho xuất Excel — trước đây {@code ExcavationReportController.export}
     * gọi THẲNG {@code excavationReportRepository.search(...)}, bỏ qua hoàn
     * toàn tầng Service (và giờ là cả lọc theo đơn vị). Thêm method này để
     * controller đi qua đúng 1 điểm chốt, không phải mở khoá phòng thủ ở một
     * nơi rồi vẫn còn hở cửa sau ở nơi khác.
     */
    @Transactional(readOnly = true)
    public List<ExcavationReport> findAllForExport(LocalDate fromDate, LocalDate toDate,
                                                    List<Long> shiftIds, List<Long> excavatorIds,
                                                    List<Long> receivingLocationIds,
                                                    List<String> excavationFloors) {
        return scopedSearch(fromDate, toDate, shiftIds, excavatorIds, receivingLocationIds, excavationFloors,
                DataScope.of(DataScope.EXCAVATION), Pageable.unpaged()).getContent();
    }

    @Transactional
    public void delete(Long id) {
        ExcavationReport report = excavationReportRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy báo cáo: " + id));
        assertReportAccess(report);
        assertEditable(report.getReportDate());
        assertOwnerAll(report.getTrips(), "xoá");
        releaseDecisions(report.getTrips()); // chuyến đã khớp: mở lại bên kia + tính lại sản lượng (2026-12-09)
        excavationReportRepository.delete(report);
        reconciliationEventPublisher.publishChanged();
    }

    /**
     * BÁO NHIÊN LIỆU Khai thác riêng (2026-12-04) — xem {@link com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest}.
     * Phiếu cùng Ngày + Ca + Máy xúc + Thẻ lương đã có → ghi nhiên liệu vào đó (giữ nguyên chuyến); chưa có thì tìm phiếu cùng
     * Ngày + Ca + Máy xúc CHƯA ghi thẻ lương (phiếu từ form chuyến mới) để gắn; vẫn không có thì tạo phiếu chỉ có nhiên liệu.
     */
    @Transactional
    public List<ExcavationReportResponse> saveFuel(List<com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest> items) {
        List<ExcavationReportResponse> out = new ArrayList<>();
        // Chỉnh sửa đổi Ngày / Ca / Máy xúc (2026-12-22): gỡ nhiên liệu khỏi phiếu CŨ trước, rồi mới ghi vào phiếu mới — làm trước cho cả lô để
        // hai dòng đổi chéo máy xúc cho nhau không ghi đè lẫn nhau.
        java.util.Set<Long> moved = new java.util.LinkedHashSet<>();
        java.util.Map<Long, User> movedEnterer = new java.util.HashMap<>(); // người nhập đi theo nhiên liệu sang phiếu mới
        for (var it : items) {
            if (it.getSourceReportId() == null || moved.contains(it.getSourceReportId())) continue;
            ExcavationReport src = excavationReportRepository.findById(it.getSourceReportId()).orElse(null);
            if (src == null || sameFuelKey(src, it)) continue;
            if (src.getFuelEnteredBy() != null && tripOwnership != null) tripOwnership.assertCanModify(src.getFuelEnteredBy(), "sửa nhiên liệu của");
            moved.add(src.getId());
            if (src.getFuelEnteredBy() != null) movedEnterer.put(src.getId(), src.getFuelEnteredBy());
        }
        if (!moved.isEmpty()) clearFuel(new ArrayList<>(moved));
        for (var it : items) {
            assertEditable(it.getReportDate());
            ExcavationReport report = (it.getEmployeeId() == null ? Optional.<ExcavationReport>empty()
                    : excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
                            it.getReportDate(), it.getShiftId(), it.getExcavatorDeviceId(), it.getEmployeeId()))
                    .or(() -> excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(
                            it.getReportDate(), it.getShiftId(), it.getExcavatorDeviceId()).stream().findFirst())
                    .orElseGet(() -> {
                        ExcavationReport r = new ExcavationReport();
                        r.setReportDate(it.getReportDate());
                        return r;
                    });
            if (report.getId() != null) assertReportAccess(report);
            // 2026-12-22 (sự cố: tick 300 dòng → Chỉnh sửa → Xác nhận ghi người nhập = admin cho cả 300 dòng không đổi số): dòng nhiên liệu
            // y nguyên thì bỏ qua — không ghi lại, không đổi người nhập. Đã có người nhập thì chỉ người đó (hoặc ADMIN) được sửa, và người
            // nhập giữ nguyên ("dữ liệu ai nhập thì người đó mới được sửa").
            if (report.getId() != null && sameFuelValues(report, it)) {
                out.add(toFullResponse(report));
                continue;
            }
            User enteredBefore = report.getFuelEnteredBy() != null ? report.getFuelEnteredBy()
                    : it.getSourceReportId() != null ? movedEnterer.get(it.getSourceReportId()) : null;
            if (enteredBefore != null && tripOwnership != null) tripOwnership.assertCanModify(enteredBefore, "sửa nhiên liệu của");
            ExcavationReportRequest rel = new ExcavationReportRequest();
            rel.setShiftId(it.getShiftId());
            rel.setExcavatorDeviceId(it.getExcavatorDeviceId());
            rel.setEmployeeId(it.getEmployeeId() != null ? it.getEmployeeId()
                    : report.getEmployee() != null ? report.getEmployee().getId() : null);
            rel.setReceivingLocationId(report.getReceivingLocation() != null ? report.getReceivingLocation().getId() : null);
            applyRelations(report, rel);
            report.setFuelBeginning(it.getFuelBeginning());
            report.setFuelReceived(it.getFuelReceived());
            report.setFuelEnding(it.getFuelEnding());
            report.setFuelEnteredBy(enteredBefore != null ? enteredBefore : currentCreator());
            report.recalculateFuelUsed();
            out.add(toFullResponse(excavationReportRepository.save(report)));
        }
        return out;
    }

    /** Phiếu {@code r} đã có ĐÚNG ba số nhiên liệu của dòng {@code it} (so theo giá trị số, trống = trống). */
    static boolean sameFuelValues(ExcavationReport r, com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest it) {
        return sameNum(r.getFuelBeginning(), it.getFuelBeginning())
                && sameNum(r.getFuelReceived(), it.getFuelReceived())
                && sameNum(r.getFuelEnding(), it.getFuelEnding());
    }

    private static boolean sameNum(Number a, Number b) {
        if (a == null || b == null) return a == null && b == null;
        return new java.math.BigDecimal(a.toString()).compareTo(new java.math.BigDecimal(b.toString())) == 0;
    }

    /** Phiếu {@code r} đúng Ngày + Ca + Máy xúc của dòng nhiên liệu {@code it} (tức là không đổi khoá). */
    static boolean sameFuelKey(ExcavationReport r, com.ecotel.thong_ke_cao_son.dto.request.ExcavationFuelRequest it) {
        return java.util.Objects.equals(r.getReportDate(), it.getReportDate())
                && r.getShift() != null && java.util.Objects.equals(r.getShift().getId(), it.getShiftId())
                && r.getExcavatorDevice() != null && java.util.Objects.equals(r.getExcavatorDevice().getId(), it.getExcavatorDeviceId());
    }

    @Transactional
    public int clearFuel(List<Long> ids) {
        int n = 0;
        for (Long id : ids == null ? List.<Long>of() : ids) {
            ExcavationReport report = excavationReportRepository.findById(id).orElse(null);
            if (report == null) continue;
            assertEditable(report.getReportDate());
            assertReportAccess(report);
            if (report.getTrips() == null || report.getTrips().isEmpty()) {
                excavationReportRepository.delete(report); // phiếu chỉ có nhiên liệu
            } else {
                report.setFuelBeginning(null);
                report.setFuelReceived(null);
                report.setFuelEnding(null);
                report.setFuelEnteredBy(null);
                report.recalculateFuelUsed();
                excavationReportRepository.save(report);
            }
            n++;
        }
        return n;
    }

    private void applyRelations(ExcavationReport report, ExcavationReportRequest request) {
        report.setShift(getOrThrow(shiftRepository, request.getShiftId(), "Ca"));
        Device excavator = getOrThrow(deviceRepository, request.getExcavatorDeviceId(), "Máy xúc");
        assertDepartmentAccess(excavator.getDepartment() != null ? excavator.getDepartment().getId() : null);
        report.setExcavatorDevice(excavator);
        // 2026-11-30: Nơi chất tải / Số thẻ lương không còn bắt buộc (form Khai thác mới không có hai trường này)
        report.setReceivingLocation(request.getReceivingLocationId() == null ? null
                : getOrThrow(pickupPointRepository, request.getReceivingLocationId(), "Nơi chất tải"));
        report.setEmployee(request.getEmployeeId() == null ? null
                : getOrThrow(userRepository, request.getEmployeeId(), "Nhân viên"));
    }

    private ExcavationReportTrip buildTrip(ExcavationReport report, ExcavationReportTripRequest tripReq) {
        ExcavationReportTrip trip = excavationReportMapper.toTripEntity(tripReq);
        trip.setExcavationReport(report);
        // 2026-11-30 (chủ dự án: bỏ nút "Báo chuyến"): lưu là vào Đối chiếu NGAY — hai bên thấy số liệu của nhau, khớp thì tự tính sản lượng
        trip.setStatus(ApprovalStatus.PENDING);

        trip.setVehicle(getOrThrow(deviceRepository, tripReq.getVehicleId(), "Số xe"));

        CargoType cargoType = getOrThrow(cargoTypeRepository, tripReq.getCargoTypeId(), "Loại hàng");
        trip.setCargoType(cargoType);
        trip.setCargoGroup(cargoType.getCargoGroup()); // tự động lấy theo Loại hàng

        LoadLevel loadLevel = new LoadLevel();
        loadLevel.setType(tripReq.getLoadLevelType());
        loadLevel.setCustomValue(
                LoadLevel.customValueFor(tripReq.getLoadLevelType(), tripReq.getLoadLevelCustomValue()));
        trip.setLoadLevel(loadLevel);
        applyClassifiedFields(trip, tripReq);

        return trip;
    }

    private <T, ID> T getOrThrow(JpaRepository<T, ID> repo, ID id, String label) {
        return repo.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(label + " không tồn tại: " + id));
    }

    @Transactional
    public List<ExcavationReportResponse> bulkCreate(List<ExcavationReportRequest> requests) {
        List<ExcavationReportResponse> results = new ArrayList<>();
        for (ExcavationReportRequest request : requests) {
            results.add(create(request));
        }
        return results;
    }

    @Transactional
    public List<ExcavationReportResponse> bulkUpdate(List<ExcavationReportBulkUpdateItem> items) {
        List<ExcavationReportResponse> results = new ArrayList<>();
        for (ExcavationReportBulkUpdateItem item : items) {
            results.add(update(item.getId(), item.getData()));
        }
        return results;
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<ExcavationReport> reports = excavationReportRepository.findAllById(ids);
        if (reports.size() != ids.size()) {
            Set<Long> foundIds = reports.stream().map(ExcavationReport::getId).collect(Collectors.toSet());
            List<Long> missingIds = ids.stream().filter(id -> !foundIds.contains(id)).toList();
            throw new ResourceNotFoundException("Không tìm thấy báo cáo với ID: " + missingIds);
        }
        reports.forEach(this::assertReportAccess);
        assertEditable(reports.stream().map(ExcavationReport::getReportDate).toArray(LocalDate[]::new));
        reports.forEach(r -> assertOwnerAll(r.getTrips(), "xoá"));
        releaseDecisions(reports.stream().flatMap(r -> r.getTrips().stream()).toList());
        excavationReportRepository.deleteAll(reports);
        reconciliationEventPublisher.publishChanged();
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(reports.size())
                .build();
    }

    // ================= TRIP-LEVEL OPERATIONS =================

    @Transactional(readOnly = true)
    public ExcavationReportTripResponse getTrip(Long tripId) {
        ExcavationReportTrip trip = excavationReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertTripView(trip);
        ExcavationReportTripResponse response = withMetrics(excavationReportMapper.toTripResponse(trip), trip);

        // Xem chú thích bên TransportReportService.getTrip — cùng lý do.
        if (trip.getStatus() == ApprovalStatus.REVISION_REQUESTED) {
            reconciliationDecisionRepository.findByExcavationReportTrip_Id(tripId)
                    .ifPresent(d -> response.setRevisionNote(d.getNote()));
        }
        return response;
    }

    @Transactional
    public ExcavationReportTripResponse updateTrip(Long tripId, ExcavationReportTripUpdateRequest request) {
        String f = request.getExcavationFloor();
        ExcavationReportTrip trip = applyTripUpdate(tripId, request, false, f == null || f.isBlank() ? null : f.trim());
        return withMetrics(excavationReportMapper.toTripResponse(trip), trip);
    }

    /**
     * Cập nhật 1 chuyến theo Mã chuyến từ file Excel (2026-12-09) — xem TransportReportService.updateTripFromExcel.
     * {@code newFloor}: null = giữ Tầng xúc, "" = bỏ trống.
     */
    @Transactional
    public void updateTripFromExcel(Long tripId, ExcavationReportTripUpdateRequest request, String newFloor) {
        assertCanUpdate();
        applyTripUpdate(tripId, request, true, newFloor);
    }

    /** Chỉ sửa nhiên liệu của phiếu chứa chuyến — không đụng chuyến nên không mở lại Đối chiếu. */
    @Transactional
    public void updateFuelFromExcel(Long tripId, Double beginning, Double ending, Double received) {
        assertCanUpdate();
        ExcavationReportTrip trip = excavationReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertEditable(trip.getExcavationReport().getReportDate());
        assertOwnerAll(List.of(trip), "sửa");
        applyFuel(trip.getExcavationReport(), beginning, ending, received);
        excavationReportRepository.save(trip.getExcavationReport());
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
        if (me == null || !me.hasPermission("excavation-reports", "d")) {
            throw new ForbiddenException("Bạn không có quyền xoá báo chuyến Khai thác");
        }
        List<ExcavationReportTrip> trips = excavationReportTripRepository.findAllById(tripIds);
        trips.forEach(this::assertTripAccess);
        assertEditable(trips.stream().map(t -> t.getExcavationReport().getReportDate()).toArray(LocalDate[]::new));
        assertOwnerAll(trips, "xoá");
    }

    private void assertCanUpdate() {
        AppUserDetails me = SecurityUtils.currentUser();
        if (me == null || !me.hasPermission("excavation-reports", "u")) {
            throw new ForbiddenException("Bạn không có quyền sửa báo chuyến Khai thác — file chỉ thêm được chuyến mới");
        }
    }

    private ExcavationReportTrip applyTripUpdate(Long tripId, ExcavationReportTripUpdateRequest request, boolean fromExcel,
                                                 String newFloor) {
        ExcavationReportTrip trip = excavationReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        if (request.getExcavatorDeviceId() != null) {
            Device targetExcavator = getOrThrow(deviceRepository, request.getExcavatorDeviceId(), "Máy xúc");
            assertDepartmentAccess(targetExcavator.getDepartment() != null
                    ? targetExcavator.getDepartment().getId() : null);
        }

        // 2026-11-30 (chủ dự án: "cho phép user chỉnh sửa" + khoá sổ hằng tháng): bỏ chốt 2026-09-09 "đã duyệt thì không
        // được sửa" — chuyến đã khớp sửa được (cặp được mở lại trong syncTripStatusToPending), chỉ chặn tháng đã khoá sổ.
        assertEditable(trip.getExcavationReport().getReportDate(), request.getReportDate());
        assertOwnerAll(List.of(trip), "sửa");

        // Mở lại quyết định Đối chiếu TRƯỚC khi sửa (2026-12-09): nhóm "khớp tổng" được tìm theo Ngày/Ca/Số xe/Máy xúc CŨ
        reconciliationService.syncTripStatusToPending(trip.getId(), false);

        updateTripFields(trip, request);
        moveTripToTargetReport(trip, request, fromExcel, newFloor);
        applyFuel(trip.getExcavationReport(), request.getFuelBeginning(), request.getFuelEnding(), request.getFuelReceived());
        // Trước 2026-11-30: lưu = NHÁP, phải bấm "Báo chuyến" mới gửi lại (chốt 2026-11-27) — nay đã bỏ bước này
        trip.setStatus(ApprovalStatus.PENDING); // 2026-11-30: sửa xong vào lại Đối chiếu ngay (bỏ bước nháp/Báo chuyến)
        excavationReportTripRepository.save(trip);
        reconciliationEventPublisher.publishChanged();
        return trip;
    }

    /**
     * Bản đối xứng của {@code TransportReportService.moveTripToTargetReport} —
     * xem javadoc bên đó. Phiếu Khai thác định danh bằng (Ngày, Ca, Máy xúc,
     * Số thẻ lương); "Số xe" là trường cấp chuyến nên do
     * {@code updateTripFields} xử lý, không liên quan tới việc chuyển phiếu.
     */
    private void moveTripToTargetReport(ExcavationReportTrip trip, ExcavationReportTripUpdateRequest request, boolean fromExcel,
                                        String newFloor) {
        ExcavationReport current = trip.getExcavationReport();

        LocalDate targetDate = request.getReportDate() != null
                ? request.getReportDate() : current.getReportDate();
        Long targetShiftId = request.getShiftId() != null
                ? request.getShiftId() : current.getShift().getId();
        Long targetExcavatorId = request.getExcavatorDeviceId() != null
                ? request.getExcavatorDeviceId() : current.getExcavatorDevice().getId();
        Long currentEmployeeId = current.getEmployee() != null ? current.getEmployee().getId() : null;
        Long targetEmployeeId = request.getEmployeeId() != null ? request.getEmployeeId() : currentEmployeeId;

        // Tầng xúc đổi được từ file Excel VÀ từ form "Chỉnh sửa" (2026-12-25: trước đó form bị bỏ qua tầng → lưu xong vẫn tầng cũ);
        // newFloor = null → giữ tầng của phiếu
        String targetFloor = newFloor == null ? current.getExcavationFloor() : newFloor.isBlank() ? null : newFloor.trim();
        boolean unchanged = targetDate.equals(current.getReportDate())
                && targetShiftId.equals(current.getShift().getId())
                && targetExcavatorId.equals(current.getExcavatorDevice().getId())
                && java.util.Objects.equals(targetEmployeeId, currentEmployeeId)
                && floorKey(targetFloor).equals(floorKey(current.getExcavationFloor()));
        if (unchanged) {
            return;
        }

        // Phiếu không có Số thẻ lương (form Khai thác 2026-11-30) không định danh duy nhất được → luôn tạo phiếu mới.
        // Từ Excel (sửa nhiều dòng một lượt) thì dùng lại phiếu cùng Ngày + Ca + Máy xúc + Tầng để các chuyến không bị tách vụn.
        // Đổi Tầng xúc từ form cũng gom về phiếu cùng Ngày/Ca/Máy/Tầng (sửa nhiều dòng một lượt không tách mỗi chuyến một phiếu)
        boolean reuse = reuseTargetReport(fromExcel, targetFloor, current.getExcavationFloor());
        java.util.Optional<ExcavationReport> found = targetEmployeeId != null
                ? excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
                        targetDate, targetShiftId, targetExcavatorId, targetEmployeeId)
                : !reuse ? java.util.Optional.empty()
                : excavationReportRepository.findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeIsNull(
                                targetDate, targetShiftId, targetExcavatorId).stream()
                        .filter(r -> !r.getId().equals(current.getId()) && floorKey(r.getExcavationFloor()).equals(floorKey(targetFloor)))
                        .findFirst();
        if (reuse && targetEmployeeId != null && found.isPresent()
                && !floorKey(found.get().getExcavationFloor()).equals(floorKey(targetFloor))) {
            // có thẻ lương thì (Ngày, Ca, Máy xúc, Thẻ lương) chỉ có MỘT phiếu — một phiếu một tầng
            if (found.get().getId().equals(current.getId()) && current.getTrips().size() == 1) {
                current.setExcavationFloor(targetFloor);
                excavationReportRepository.save(current);
                return;
            }
            throw new BadRequestException(fromExcel
                    ? "Phiếu cùng Ngày, Ca, Máy xúc, Số thẻ lương đang ở Tầng xúc khác — sửa trên phần mềm"
                    : "Đã có phiếu cùng Ngày, Ca, Máy xúc, Số thẻ lương ở Tầng xúc khác — không đổi được Tầng xúc của chuyến này");
        }
        ExcavationReport target = found.orElseGet(() -> {
                    ExcavationReport created = new ExcavationReport();
                    created.setReportDate(targetDate);
                    created.setShift(shiftRepository.findById(targetShiftId)
                            .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy ca: " + targetShiftId)));
                    created.setExcavatorDevice(deviceRepository.findById(targetExcavatorId)
                            .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy máy xúc: " + targetExcavatorId)));
                    created.setEmployee(targetEmployeeId == null ? null : userRepository.findById(targetEmployeeId)
                            .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy nhân viên: " + targetEmployeeId)));
                    created.setExcavationFloor(targetFloor);
                    created.setReceivingLocation(current.getReceivingLocation());
                    if (!fromExcel) {
                        created.setFuelBeginning(current.getFuelBeginning());
                        created.setFuelEnding(current.getFuelEnding());
                        created.setFuelReceived(current.getFuelReceived());
                        created.recalculateFuelUsed();
                    }
                    return excavationReportRepository.save(created);
                });

        current.getTrips().remove(trip);
        trip.setExcavationReport(target);
        target.getTrips().add(trip);
        excavationReportRepository.save(target);

        // Xem chú thích bên TransportReportService: flush khoá ngoại mới trước,
        // rồi mới xoá phiếu cũ nếu nó đã rỗng (tránh dòng rác khi xuất Excel và
        // nhiên liệu bị đếm hai lần).
        excavationReportTripRepository.saveAndFlush(trip);
        if (current.getTrips().isEmpty()) {
            if (fromExcel) {
                applyFuel(target, target.getFuelBeginning() == null ? current.getFuelBeginning() : null,
                        target.getFuelEnding() == null ? current.getFuelEnding() : null,
                        target.getFuelReceived() == null ? current.getFuelReceived() : null);
            }
            excavationReportRepository.delete(current);
        }
    }

    @Transactional
    public void deleteTrip(Long tripId) {
        ExcavationReportTrip trip = excavationReportTripRepository.findById(tripId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + tripId));
        assertTripAccess(trip);
        assertEditable(trip.getExcavationReport().getReportDate());
        assertOwnerAll(List.of(trip), "xoá");

        // Xóa reconciliation decision liên quan trước — cặp đã khớp thì mở lại bên kia + tính lại sản lượng (2026-11-30)
        reconciliationDecisionRepository.findByExcavationReportTrip_Id(tripId).ifPresent(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
            reconciliationDecisionRepository.delete(d);
        });

        ExcavationReport report = trip.getExcavationReport();
        report.getTrips().remove(trip);

        if (report.getTrips().isEmpty()) {
            excavationReportRepository.delete(report);
        } else {
            excavationReportRepository.save(report);
        }
        reconciliationEventPublisher.publishChanged();
    }

    @Transactional
    public List<ExcavationReportTripResponse> bulkUpdateTrips(List<ExcavationTripBulkUpdateItem> items) {
        List<ExcavationReportTripResponse> results = new ArrayList<>();
        for (ExcavationTripBulkUpdateItem item : items) {
            ExcavationReportTrip trip = excavationReportTripRepository.findById(item.getId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến: " + item.getId()));
            assertTripAccess(trip);

            // 2026-11-30: chuyến đã khớp sửa được (cặp mở lại ở syncTripStatusToPending), chỉ chặn tháng đã khoá sổ
            assertEditable(trip.getExcavationReport().getReportDate());
            assertOwnerAll(List.of(trip), "sửa");

            // Mở lại quyết định Đối chiếu theo giá trị CŨ rồi mới sửa (xem applyTripUpdate)
            reconciliationService.syncTripStatusToPending(trip.getId(), false);
            updateTripFields(trip, item.getData());
            // Trước 2026-11-30: lưu = NHÁP, phải bấm "Báo chuyến" mới gửi lại (chốt 2026-11-27) — nay đã bỏ bước này
            trip.setStatus(ApprovalStatus.PENDING); // 2026-11-30: sửa xong vào lại Đối chiếu ngay (bỏ bước nháp/Báo chuyến)
            results.add(withMetrics(excavationReportMapper.toTripResponse(trip), trip));
        }

        excavationReportTripRepository.saveAll(results.stream()
                .map(r -> excavationReportTripRepository.findById(r.getId()).orElseThrow())
                .toList());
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
        List<ExcavationReportTrip> trips = excavationReportTripRepository.findAllById(tripIds);
        int submitted = 0;
        for (ExcavationReportTrip trip : trips) {
            assertTripAccess(trip);
            if (trip.getStatus() != ApprovalStatus.DRAFT) continue;
            trip.setStatus(ApprovalStatus.PENDING);
            reconciliationService.syncTripStatusToPending(trip.getId(), false);
            submitted++;
        }
        excavationReportTripRepository.saveAll(trips);
        if (submitted > 0) reconciliationEventPublisher.publishChanged();
        return submitted;
    }

    @Transactional
    public BulkDeleteResponse bulkDeleteTrips(List<Long> tripIds) {
        List<ExcavationReportTrip> trips = excavationReportTripRepository.findAllById(tripIds);
        if (trips.size() != tripIds.size()) {
            Set<Long> foundIds = trips.stream().map(ExcavationReportTrip::getId).collect(Collectors.toSet());
            List<Long> missingIds = tripIds.stream().filter(id -> !foundIds.contains(id)).toList();
            throw new ResourceNotFoundException("Không tìm thấy chuyến: " + missingIds);
        }
        trips.forEach(this::assertTripAccess);
        assertEditable(trips.stream().map(t -> t.getExcavationReport().getReportDate()).toArray(LocalDate[]::new));
        assertOwnerAll(trips, "xoá");

        // Xóa reconciliation decisions liên quan trước — cặp đã khớp thì mở lại bên kia + tính lại sản lượng (2026-11-30)
        reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(tripIds).forEach(d -> {
            if (d.getStatus() == ApprovalStatus.APPROVED) reconciliationService.reopenPair(d);
            reconciliationDecisionRepository.delete(d);
        });

        // Nhóm chuyến theo report
        Map<Long, List<ExcavationReportTrip>> tripsByReport = trips.stream()
                .collect(Collectors.groupingBy(t -> t.getExcavationReport().getId()));

        for (Map.Entry<Long, List<ExcavationReportTrip>> entry : tripsByReport.entrySet()) {
            ExcavationReport report = entry.getValue().get(0).getExcavationReport();
            report.getTrips().removeAll(entry.getValue());

            if (report.getTrips().isEmpty()) {
                excavationReportRepository.delete(report);
            } else {
                excavationReportRepository.save(report);
            }
        }

        reconciliationEventPublisher.publishChanged();
        return BulkDeleteResponse.builder()
                .requestedCount(tripIds.size())
                .deletedCount(trips.size())
                .build();
    }

    private void updateTripFields(ExcavationReportTrip trip, ExcavationReportTripRequest request) {
        trip.setVehicle(getOrThrow(deviceRepository, request.getVehicleId(), "Số xe"));

        CargoType cargoType = getOrThrow(cargoTypeRepository, request.getCargoTypeId(), "Loại hàng");
        trip.setCargoType(cargoType);
        trip.setCargoGroup(cargoType.getCargoGroup());

        trip.setTripCount(request.getTripCount());

        LoadLevel loadLevel = new LoadLevel();
        loadLevel.setType(request.getLoadLevelType());
        loadLevel.setCustomValue(
                LoadLevel.customValueFor(request.getLoadLevelType(), request.getLoadLevelCustomValue()));
        trip.setLoadLevel(loadLevel);
        applyClassifiedFields(trip, request);
    }
}
