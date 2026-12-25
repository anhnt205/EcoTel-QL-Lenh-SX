package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationDecisionRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationResubmitRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationTripUpdateRequest;
import com.ecotel.thong_ke_cao_son.dto.response.*;
import com.ecotel.thong_ke_cao_son.enums.ApprovalStatus;
import com.ecotel.thong_ke_cao_son.enums.LoadLevelType;
import com.ecotel.thong_ke_cao_son.enums.ReconciliationRowStatus;
import com.ecotel.thong_ke_cao_son.enums.ReconciliationSide;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ForbiddenException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import com.ecotel.thong_ke_cao_son.security.AppUserDetails;
import com.ecotel.thong_ke_cao_son.security.SecurityUtils;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.util.*;
import java.util.stream.Collectors;

@Service
@RequiredArgsConstructor
public class ReconciliationService {

    private final TransportReportTripRepository transportReportTripRepository;
    private final ExcavationReportTripRepository excavationReportTripRepository;
    private final ReconciliationDecisionRepository reconciliationDecisionRepository;
    private final ReconciliationDataHistoryRepository reconciliationDataHistoryRepository;
    private final CargoTypeRepository cargoTypeRepository;
    private final UserRepository userRepository;
    private final TransportReportRepository transportReportRepository;
    private final ExcavationReportRepository excavationReportRepository;
    private final ReconciliationEventPublisher reconciliationEventPublisher;
    /** Khoá sổ hằng tháng (2026-11-30) — tiêm qua setter để các test đơn vị cũ dựng service không phải đổi; null thì bỏ qua. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private EditLockService editLockService;
    /** Luật "ai nhập mới được sửa, admin sửa chung" (2026-12-19) — chỉ áp khi màn gọi với ownerOnly; tiêm qua trường để test cũ không đổi. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private TripOwnership tripOwnership;

    /** Sửa Nơi nhận tải / Tầng nhận tải ở cột Chỉnh sửa (2026-12-04) — tiêm qua trường như editLockService để test cũ không đổi. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ReceivingPointRepository receivingPointRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ReceivingFloorGroupCalculator floorGroupCalculator;
    /** Sửa từ bảng Thống kê sản lượng (2026-12-12) — tiêm qua trường để test cũ dựng service không phải đổi. */
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private ProductionResultRepository productionResultRepository;
    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private UnloadingPointRepository unloadingPointRepository;

    @org.springframework.beans.factory.annotation.Autowired(required = false)
    private DeviceRepository deviceRepository;

    private Device requireDevice(Long id, String what) {
        if (deviceRepository == null) throw new BadRequestException("Chưa sửa được " + what);
        return deviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException(what + " không tồn tại: " + id));
    }

    private UnloadingPoint requireUnloadingPoint(Long id) {
        if (unloadingPointRepository == null) throw new BadRequestException("Chưa sửa được Nơi dỡ tải");
        return unloadingPointRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Nơi dỡ tải không tồn tại: " + id));
    }

    /**
     * Sửa từ bảng Thống kê sản lượng (2026-12-12, chủ dự án: "mở sửa hết, trường của bên nào thì sửa ngược lại 2 bên đó").
     * Tìm chuyến Vận tải của dòng thống kê và chuyến Khai thác ghép cặp với nó, rồi ghi giá trị mới vào MỖI bên có trường đó
     * (qua {@link #updateTrips} — cùng đường sửa của màn Đối chiếu: mở lại cặp, tự duyệt lại nếu vẫn khớp rồi tính lại sản lượng).
     * Không ghép được cặp xác định (không có hoặc nhiều chuyến Khai thác cùng khoá) thì CHỈ ghi bên Vận tải và nói rõ trong kết quả.
     *
     * @return câu báo cho người dùng: đã ghi vào những bên nào
     */
    @Transactional
    public String editFromStatistics(Long resultId, ReconciliationTripUpdateRequest changes) {
        if (productionResultRepository == null) throw new BadRequestException("Chưa sửa được từ bảng thống kê");
        ProductionResult result = productionResultRepository.findById(resultId)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dòng thống kê: " + resultId));
        TransportReportTrip tt = result.getTransportTrip();
        if (tt == null) throw new BadRequestException("Dòng thống kê này không gắn chuyến Vận tải nên không sửa được");

        // Dòng DaXit.NK (đá tách từ chuyến NKSXLĐ, 2026-12-22) CHỈ có bên Vận tải: cùng khoá Ngày–Ca–Xe–Máy xúc với chuyến than nên
        // tra theo khoá sẽ ra chuyến Khai thác của THAN → sửa Trừ vơi của đá ở bảng Thống kê ghi nhầm sang chuyến than. Chỉ ghi bên Vận tải.
        boolean rockRow = DaXitSplitService.isDaXit(tt);
        ExcavationReportTrip et = rockRow ? null : findExcavationPair(tt);
        ReconciliationTripUpdateRequest forTransport = copyChanges(changes);
        forTransport.setTransportReportTripId(tt.getId());
        List<ReconciliationTripUpdateRequest> requests = new ArrayList<>();
        requests.add(forTransport);
        if (et != null) {
            ReconciliationTripUpdateRequest forExcavation = copyChanges(changes);
            forExcavation.setExcavationReportTripId(et.getId());
            requests.add(forExcavation);
        }
        updateTrips(requests);
        if (rockRow) return "Đã ghi vào dòng " + DaXitSplitService.DAXIT_CODE + " của báo chuyến Vận tải (dòng đá chỉ có bên Vận tải).";
        return et != null
                ? "Đã ghi vào cả chuyến Vận tải và chuyến Khai thác ghép cặp (trường chỉ một bên có thì ghi bên đó)."
                : "Đã ghi vào chuyến Vận tải. Chưa tìm được chuyến Khai thác ghép cặp duy nhất nên bên Khai thác giữ nguyên.";
    }

    private static ReconciliationTripUpdateRequest copyChanges(ReconciliationTripUpdateRequest src) {
        ReconciliationTripUpdateRequest r = new ReconciliationTripUpdateRequest();
        org.springframework.beans.BeanUtils.copyProperties(src, r);
        r.setTransportReportTripId(null);
        r.setExcavationReportTripId(null);
        r.setEmployeeId(null); // người nhập không đổi từ bảng thống kê
        return r;
    }

    /** Chuyến Khai thác ghép cặp của một chuyến Vận tải: theo quyết định đối chiếu; không có thì chuyến duy nhất cùng khoá & khớp. */
    private ExcavationReportTrip findExcavationPair(TransportReportTrip tt) {
        Optional<ReconciliationDecision> decision = reconciliationDecisionRepository.findByTransportReportTrip_Id(tt.getId());
        if (decision.isPresent() && decision.get().getExcavationReportTrip() != null) {
            return decision.get().getExcavationReportTrip();
        }
        LocalDate date = tt.getTransportReport().getReportDate();
        String key = buildTransportKey(tt);
        List<ExcavationReportTrip> same = excavationReportTripRepository.findForReconciliation(date, date, null, null).stream()
                .filter(c -> buildExcavationKey(c).equals(key)).toList();
        if (same.size() == 1) return same.get(0);
        List<ExcavationReportTrip> matched = same.stream().filter(c -> isMatched(tt, c)).toList();
        return matched.size() == 1 ? matched.get(0) : null;
    }

    // ================= TỔNG SỐ CHUYẾN THEO XE – MÁY XÚC – CA (2026-11-30) =================

    /**
     * Chủ dự án 2026-11-30: "1 máy xúc sẽ xúc cho nhiều xe nên sẽ check theo xe - máy xúc, giờ ca". Gom CẢ HAI bên theo
     * đúng khoá ghép cặp (Ngày, Ca, Số xe, Máy xúc — {@link #buildTransportKey}) rồi CỘNG số chuyến; so tổng hai bên.
     * Phạm vi xem như {@link #search}: thấy nhóm khi thấy được ít nhất một bên. Không phân trang (một dòng mỗi xe–máy–ca).
     */
    @org.springframework.transaction.annotation.Transactional(readOnly = true)
    public List<com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse> vehicleSummary(
            ReconciliationSearchRequest request) {
        List<TransportReportTrip> transportTrips = transportReportTripRepository.findForReconciliation(
                request.getFromDate(), request.getToDate(), request.getShiftIds(), request.getDeviceIds());
        List<ExcavationReportTrip> excavationTrips = excavationReportTripRepository.findForReconciliation(
                request.getFromDate(), request.getToDate(), request.getShiftIds(), request.getDeviceIds());
        if (request.getExcavatorIds() != null && !request.getExcavatorIds().isEmpty()) {
            Set<Long> ex = new HashSet<>(request.getExcavatorIds());
            excavationTrips = excavationTrips.stream()
                    .filter(et -> ex.contains(et.getExcavationReport().getExcavatorDevice().getId())).toList();
            transportTrips = transportTrips.stream()
                    .filter(tt -> tt.getExcavator() != null && ex.contains(tt.getExcavator().getId())).toList();
        }
        Map<String, List<TransportReportTrip>> tBy = new LinkedHashMap<>();
        transportTrips.forEach(tt -> tBy.computeIfAbsent(buildTransportKey(tt), k -> new ArrayList<>()).add(tt));
        Map<String, List<ExcavationReportTrip>> eBy = new LinkedHashMap<>();
        excavationTrips.forEach(et -> eBy.computeIfAbsent(buildExcavationKey(et), k -> new ArrayList<>()).add(et));
        Set<String> keys = new LinkedHashSet<>(tBy.keySet());
        keys.addAll(eBy.keySet());
        Set<String> myVehicles = myVehicleShiftKeys(transportTrips, excavationTrips);

        List<com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse> out = new ArrayList<>();
        for (String key : keys) {
            List<TransportReportTrip> ts = tBy.getOrDefault(key, List.of());
            List<ExcavationReportTrip> es = eBy.getOrDefault(key, List.of());
            boolean visible = ts.stream().anyMatch(t -> canSeeRow(t, null, myVehicles)) || es.stream().anyMatch(e -> canSeeRow(null, e, myVehicles));
            if (!visible) continue;
            Integer tSum = ts.isEmpty() ? null : ts.stream().mapToInt(t -> t.getTripCount() == null ? 0 : t.getTripCount()).sum();
            Integer eSum = es.isEmpty() ? null : es.stream().mapToInt(e -> e.getTripCount() == null ? 0 : e.getTripCount()).sum();
            var b = com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse.builder();
            if (!ts.isEmpty()) {
                TransportReport h = ts.get(0).getTransportReport();
                b.reportDate(h.getReportDate()).shiftName(String.valueOf(h.getShift().getName())).vehicleCode(h.getVehicle().getCode())
                        .excavatorName(ts.get(0).getExcavator() != null ? ts.get(0).getExcavator().getName() : null);
            } else {
                ExcavationReport h = es.get(0).getExcavationReport();
                b.reportDate(h.getReportDate()).shiftName(String.valueOf(h.getShift().getName())).vehicleCode(es.get(0).getVehicle().getCode())
                        .excavatorName(h.getExcavatorDevice().getName());
            }
            out.add(b.transportTrips(tSum).excavationTrips(eSum)
                    .difference((tSum == null ? 0 : tSum) - (eSum == null ? 0 : eSum))
                    .transportRows(ts.size()).excavationRows(es.size())
                    .transportCargo(ts.stream().map(t -> t.getCargoType().getName()).distinct().collect(Collectors.joining(", ")))
                    .excavationCargo(es.stream().map(e -> e.getCargoType().getName()).distinct().collect(Collectors.joining(", ")))
                    .matched(tSum != null && eSum != null && tSum.equals(eSum))
                    .transportLines(ts.stream().sorted(Comparator.comparing(TransportReportTrip::getId))
                            .map(t -> com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse.Line.builder()
                                    .tripId(t.getId())
                                    .cargo(t.getCargoType() != null ? t.getCargoType().getName() : null)
                                    .trips(t.getTripCount())
                                    .roda(rodaText(t.getLoadLevel()))
                                    .receivingPoint(t.getLoadingPoint() != null ? t.getLoadingPoint().getName() : null)
                                    .receivingFloor(t.getReceivingFloor() != null ? String.valueOf(t.getReceivingFloor()) : null)
                                    .build()).toList())
                    .excavationLines(es.stream().sorted(Comparator.comparing(ExcavationReportTrip::getId))
                            .map(e -> com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse.Line.builder()
                                    .tripId(e.getId())
                                    .cargo(e.getCargoType() != null ? e.getCargoType().getName() : null)
                                    .trips(e.getTripCount())
                                    .roda(rodaText(e.getLoadLevel()))
                                    .receivingPoint(e.getReceivingPoint() != null ? e.getReceivingPoint().getName() : null)
                                    .receivingFloor(blankToNull(e.getExcavationReport().getExcavationFloor()))
                                    .build()).toList())
                    .build());
        }
        out.sort(Comparator
                .comparing(com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse::getReportDate,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse::getShiftName,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse::getVehicleCode,
                        Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(com.ecotel.thong_ke_cao_son.dto.response.ReconciliationVehicleSummaryResponse::getExcavatorName,
                        Comparator.nullsLast(Comparator.naturalOrder())));
        return out;
    }

    // ================= SEARCH (không đổi logic ghép cặp) =================

    public PageResponse<ReconciliationRowResponse> search(
            ReconciliationSearchRequest request, Pageable pageable) {
        return pageRows(buildRows(request), request.getStatus(), pageable);
    }

    /**
     * MỌI dòng đối chiếu của bộ lọc (khoảng ngày, ca, xe, máy xúc) theo phạm vi người đang đăng nhập, ĐÃ SẮP XẾP — chưa lọc
     * trạng thái, chưa phân trang. Tách riêng (2026-12-06, "Chỗ đối chiếu ấn vào load vẫn chậm mất khoảng 3s… < 1s") để
     * {@code ReconciliationRowsCache} giữ kết quả giữa các lần mở trang; danh sách trả về KHÔNG được sửa (dùng chung).
     */
    public List<ReconciliationRowResponse> buildRows(ReconciliationSearchRequest request) {

        List<TransportReportTrip> transportTrips = transportReportTripRepository.findForReconciliation(
                request.getFromDate(), request.getToDate(), request.getShiftIds(), request.getDeviceIds());

        List<ExcavationReportTrip> excavationTrips = excavationReportTripRepository.findForReconciliation(
                request.getFromDate(), request.getToDate(), request.getShiftIds(), request.getDeviceIds());

        // Lọc theo excavatorIds
        if (request.getExcavatorIds() != null && !request.getExcavatorIds().isEmpty()) {
            Set<Long> excavatorIdSet = new HashSet<>(request.getExcavatorIds());
            excavationTrips = excavationTrips.stream()
                    .filter(et -> excavatorIdSet.contains(et.getExcavationReport().getExcavatorDevice().getId()))
                    .collect(Collectors.toList());
        }

        // Nhóm CẢ HAI bên theo khoá ghép (Quality Gate lượt 5 của Codex —
        // lỗi thật: bản trước chỉ xử lý 1 CHIỀU (duyệt Vận tải, tìm ứng viên
        // Khai thác) — không kiểm tra chiều ngược lại. Khi 2 chuyến Vận tải
        // CÙNG khoá VÀ CÙNG nội dung cạnh tranh 1 chuyến Khai thác DUY NHẤT,
        // chuyến Vận tải xử lý trước (thứ tự lặp bất kỳ) vẫn ghép với chuyến
        // Khai thác đó và bị đánh dấu KHÔNG mơ hồ — sai, vì chuyến Vận tải
        // còn lại cũng khớp y hệt, không có căn cứ chọn chuyến nào. Xem
        // {@link #pairGroup} — xử lý CẢ nhóm cùng khoá 1 lần, đòi khớp DUY
        // NHẤT CẢ HAI CHIỀU (mutual-unique-match) mới coi là chắc chắn.
        Map<String, List<TransportReportTrip>> transportByKey = new LinkedHashMap<>();
        for (TransportReportTrip tt : transportTrips) {
            transportByKey.computeIfAbsent(buildTransportKey(tt), k -> new ArrayList<>()).add(tt);
        }
        Map<String, List<ExcavationReportTrip>> excavationByKey = new LinkedHashMap<>();
        for (ExcavationReportTrip et : excavationTrips) {
            excavationByKey.computeIfAbsent(buildExcavationKey(et), k -> new ArrayList<>()).add(et);
        }

        // Batch tra decision + cờ "có lịch sử" MỘT LẦN cho cả trang — tránh N+1
        // (trước đây buildRow tự query riêng cho từng dòng).
        List<Long> transportTripIds = transportTrips.stream().map(TransportReportTrip::getId).toList();
        List<Long> excavationTripIds = excavationTrips.stream().map(ExcavationReportTrip::getId).toList();

        Map<Long, ReconciliationDecision> decisionByTransportTripId =
                reconciliationDecisionRepository.findByTransportReportTrip_IdIn(transportTripIds).stream()
                        .collect(Collectors.toMap(d -> d.getTransportReportTrip().getId(), d -> d));
        Map<Long, ReconciliationDecision> decisionByExcavationTripId =
                reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(excavationTripIds).stream()
                        .collect(Collectors.toMap(d -> d.getExcavationReportTrip().getId(), d -> d));

        Set<Long> transportIdsWithHistory = new HashSet<>(
                reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                        ReconciliationSide.TRANSPORT, transportTripIds));
        Set<Long> excavationIdsWithHistory = new HashSet<>(
                reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                        ReconciliationSide.EXCAVATION, excavationTripIds));

        List<ReconciliationRowResponse> rows = new ArrayList<>();

        Set<String> allKeys = new LinkedHashSet<>();
        allKeys.addAll(transportByKey.keySet());
        allKeys.addAll(excavationByKey.keySet());

        Set<String> myVehicles = myVehicleShiftKeys(transportTrips, excavationTrips);
        for (String key : allKeys) {
            List<TransportReportTrip> tGroup = transportByKey.getOrDefault(key, List.of());
            List<ExcavationReportTrip> eGroup = excavationByKey.getOrDefault(key, List.of());
            // Chuyến đã GỘP (2026-12-04) không tham gia ghép cặp tự động — dòng theo nhóm gộp, giao diện hiện một dòng/nhóm
            List<PairResult> pairs = new ArrayList<>(mergedPairs(tGroup, eGroup));
            pairs.addAll(pairGroup(
                    tGroup.stream().filter(t -> t.getMergeGroup() == null).toList(),
                    eGroup.stream().filter(e -> e.getMergeGroup() == null).toList()));
            for (PairResult pair : pairs) {
                if (!canSeeRow(pair.transport(), pair.excavation(), myVehicles)) {
                    continue;
                }
                rows.add(buildRow(pair.transport(), pair.excavation(), pair.ambiguous(),
                        decisionByTransportTripId, decisionByExcavationTripId,
                        transportIdsWithHistory, excavationIdsWithHistory));
            }
        }

        rows.sort(Comparator
                .comparing(ReconciliationRowResponse::getReportDate, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ReconciliationRowResponse::getShiftName, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ReconciliationRowResponse::getVehicleCode, Comparator.nullsLast(Comparator.naturalOrder()))
                .thenComparing(ReconciliationRowResponse::getExcavatorName, Comparator.nullsLast(Comparator.naturalOrder())));
        return java.util.Collections.unmodifiableList(rows);
    }

    /** Lọc trạng thái + phân trang trên danh sách dòng đã dựng (đã sắp xếp) của {@link #buildRows}. */
    public static PageResponse<ReconciliationRowResponse> pageRows(
            List<ReconciliationRowResponse> allRows, ApprovalStatus status, Pageable pageable) {
        List<ReconciliationRowResponse> rows = allRows;
        // Lọc theo trạng thái duyệt của chuyến (status trên trip) — đọc thẳng từ
        // row đã dựng (buildRow đã gán transportStatus/excavationStatus), không
        // tự query lại từng dòng như trước.
        //
        // Riêng lọc APPROVED (dùng bởi "Báo chuyến" — StandardTripReportPage,
        // nơi DUY NHẤT gọi tham số này): chốt 2026-09-09, phải đòi CẢ HAI bên
        // cùng APPROVED khi dòng có đủ cả 2 bên. Trước đây dùng OR — chỉ cần 1
        // bên duyệt là đủ hiện dòng, dẫn tới lỗ hổng có thật đã tái hiện được:
        // duyệt lệch 1 bên (qua đường "Yêu cầu chỉnh sửa" chỉ nhắm 1 bên, hoặc
        // gọi API trực tiếp) khiến dòng hiện "Đã duyệt" ở Báo chuyến dù bên kia
        // CHƯA TỪNG được ai duyệt — sai đúng nguyên tắc QĐ-16 "chỉ dữ liệu đã
        // duyệt đối chiếu mới được coi là chuẩn". Dòng chỉ có 1 bên (chưa ghép
        // cặp — bên kia null) thì vẫn chỉ cần đúng bên đó APPROVED, không đòi
        // ghép cặp giả. Các trạng thái lọc khác (PENDING, REVISION_REQUESTED)
        // giữ nguyên OR — "còn ít nhất 1 bên ở trạng thái đó" vẫn đúng ý nghĩa.
        if (status != null) {
            ApprovalStatus filterStatus = status;
            rows = rows.stream().filter(row -> {
                boolean transportMatch = row.getTransportStatus() == filterStatus;
                boolean excavationMatch = row.getExcavationStatus() == filterStatus;
                if (filterStatus == ApprovalStatus.APPROVED
                        && row.getTransportStatus() != null && row.getExcavationStatus() != null) {
                    return transportMatch && excavationMatch;
                }
                return transportMatch || excavationMatch;
            }).collect(Collectors.toList());
        }

        int start = (int) pageable.getOffset();
        int end = Math.min(start + pageable.getPageSize(), rows.size());
        List<ReconciliationRowResponse> paginatedContent = start < rows.size()
                ? rows.subList(start, end)
                : List.of();

        Page<ReconciliationRowResponse> page = new PageImpl<>(paginatedContent, pageable, rows.size());
        return PageResponse.from(page);
    }

    /**
     * Khoá ghép cặp một chuyến Vận tải với một chuyến Khai thác — CHỈ theo
     * (Thời gian, Ca, Máy xúc, Số xe), đúng yêu cầu nghiệp vụ (chủ dự án
     * chốt 2026-09-08): đây là bốn thứ PHẢI giống nhau để coi là "cùng một
     * chuyến xe" được ghi hai lần ở hai phân xưởng khác nhau.
     *
     * <p><b>KHÔNG được đưa {@code cargoType} (Loại hàng) vào khoá này</b> —
     * trước đây có, và đó chính là lỗi: Loại hàng là một trong những thứ
     * đối chiếu PHẢI SO SÁNH xem hai bên có ghi lệch nhau không (cùng với
     * Số chuyến, Tải trọng, Số thẻ lương — xem {@link #isMatched}), không
     * phải điều kiện để được phép ghép cặp. Đưa vào khoá khiến hai chuyến
     * chỉ lệch đúng Loại hàng (ví dụ Vận tải ghi "Bùn nhão", Khai thác ghi
     * "Bùn dượt" cho CÙNG MỘT xe/máy xúc/ca) không bao giờ ghép được — mỗi
     * bên rơi vào MỘT DÒNG RIÊNG, làm mất hẳn mục đích đối chiếu (không
     * còn gì để so sánh trên cùng một dòng). Phát hiện qua ảnh chụp thật
     * của chủ dự án: Ca 2, xe 468, Máy xúc P17 bị tách thành 2 dòng vì
     * Vận tải ghi "Bùn nhão" (6 chuyến) còn Khai thác ghi "Bùn dượt" (12
     * chuyến) — đúng loại lệch mà đối chiếu phải BẮT ĐƯỢC, không phải né.
     */
    private String buildTransportKey(TransportReportTrip tt) {
        TransportReport header = tt.getTransportReport();
        return header.getReportDate() + "_" + header.getShift().getId() + "_"
                + header.getVehicle().getId() + "_" + (tt.getExcavator() == null ? "none" : tt.getExcavator().getId());
    }

    /** Xem javadoc {@link #buildTransportKey} — cùng bốn thành phần, cùng thứ tự. */
    private String buildExcavationKey(ExcavationReportTrip et) {
        ExcavationReport header = et.getExcavationReport();
        return header.getReportDate() + "_" + header.getShift().getId() + "_"
                + et.getVehicle().getId() + "_" + header.getExcavatorDevice().getId();
    }

    /** Kết quả ghép 1 CẶP (hoặc 1 chuyến không ghép được, phía còn lại null) trong cùng 1 khoá — xem {@link #pairGroup}. */
    private record PairResult(TransportReportTrip transport, ExcavationReportTrip excavation, boolean ambiguous) {}

    /**
     * Ghép TOÀN BỘ 1 nhóm cùng khoá (Thời gian/Ca/Máy xúc/Số xe) —
     * {@code tGroup}/{@code eGroup} đúng các chuyến Vận tải/Khai thác chia
     * sẻ khoá đó.
     *
     * <p><b>Lịch sử:</b> lượt 3 thêm {@code ORDER BY} để ghép XÁC ĐỊNH.
     * Lượt 4 sửa lỗi dừng ở ứng viên khớp {@link #isMatched} ĐẦU TIÊN thay
     * vì đếm hết — nhưng vẫn chỉ xử lý 1 CHIỀU (duyệt từng chuyến Vận tải,
     * tìm ứng viên Khai thác). <b>Lỗi thật còn lại (Quality Gate lượt 5 của
     * Codex):</b> khi 2+ chuyến Vận tải CÙNG khoá VÀ CÙNG nội dung cạnh
     * tranh 1 chuyến Khai thác DUY NHẤT, chuyến Vận tải xử lý trước (thứ tự
     * lặp — không có ý nghĩa nghiệp vụ) vẫn được ghép với chuyến Khai thác
     * đó và đánh dấu {@code ambiguous=false} — SAI, vì chuyến Vận tải còn
     * lại cũng khớp y hệt, không có căn cứ chọn chuyến nào là "đúng".
     *
     * <p><b>Sửa — khớp DUY NHẤT CẢ HAI CHIỀU (mutual-unique-match):</b> 1
     * cặp {@code (t, e)} chỉ CHẮC CHẮN khi {@code e} là ứng viên DUY NHẤT
     * khớp {@link #isMatched} của {@code t} TRONG SỐ những ứng viên CÒN LẠI
     * (chưa ghép), VÀ {@code t} cũng là ứng viên DUY NHẤT khớp của
     * {@code e} — không chỉ kiểm tra 1 chiều như trước. Xử lý theo 2 vòng:
     * <ol>
     *   <li>Vòng 1 — ghép hết mọi cặp thoả mutual-unique-match tìm được (áp
     *       dụng lặp lại trên phần CÒN LẠI sau mỗi lần ghép, vì loại bỏ 1
     *       cặp chắc chắn có thể làm lộ ra cặp chắc chắn khác).</li>
     *   <li>Vòng 2 — phần còn lại (không xác định được bằng nội dung, tự nó
     *       đang lệch số liệu hoặc vẫn cạnh tranh nhau) ghép TẠM theo thứ
     *       tự ổn định (đầu vào đã {@code ORDER BY} ở repository), đánh dấu
     *       {@code ambiguous=true} — không thể để trống dòng (vẫn phải hiện
     *       đủ để đối chiếu) nhưng phải phân biệt rõ với ghép chắc chắn.</li>
     * </ol>
     * Nhóm chỉ có tối đa 1 chuyến mỗi bên (không cạnh tranh phía nào) luôn
     * {@code ambiguous=false} dù nội dung khớp hay không — đó là "lệch số
     * liệu" bình thường của đối chiếu, không phải vấn đề PAIRING.
     */
    private List<PairResult> pairGroup(List<TransportReportTrip> tGroup, List<ExcavationReportTrip> eGroup) {
        List<PairResult> results = new ArrayList<>();
        if (tGroup.size() <= 1 && eGroup.size() <= 1) {
            if (!tGroup.isEmpty() && !eGroup.isEmpty()) {
                results.add(new PairResult(tGroup.get(0), eGroup.get(0), false));
            } else if (!tGroup.isEmpty()) {
                results.add(new PairResult(tGroup.get(0), null, false));
            } else if (!eGroup.isEmpty()) {
                results.add(new PairResult(null, eGroup.get(0), false));
            }
            return results;
        }

        List<TransportReportTrip> remainingT = new ArrayList<>(tGroup);
        List<ExcavationReportTrip> remainingE = new ArrayList<>(eGroup);

        // Vòng 1: lặp lại tới khi không còn ghép được cặp mutual-unique nào
        // nữa — loại 1 cặp chắc chắn có thể làm 1 cặp khác (trước đó bị
        // "vướng" vì ứng viên của nó còn bị cạnh tranh) trở nên duy nhất.
        boolean foundInPass;
        do {
            foundInPass = false;
            for (int i = 0; i < remainingT.size(); i++) {
                TransportReportTrip tt = remainingT.get(i);
                List<ExcavationReportTrip> tMatches = remainingE.stream().filter(e -> isMatched(tt, e)).toList();
                if (tMatches.size() != 1) {
                    continue;
                }
                ExcavationReportTrip candidate = tMatches.get(0);
                long candidateMatchCount = remainingT.stream().filter(t -> isMatched(t, candidate)).count();
                if (candidateMatchCount == 1) {
                    results.add(new PairResult(tt, candidate, false));
                    remainingT.remove(i);
                    remainingE.remove(candidate);
                    foundInPass = true;
                    break; // remainingT vừa đổi chỉ số -> bắt đầu lại vòng for
                }
            }
        } while (foundInPass);

        // Vòng 2: phần còn lại — không đủ căn cứ nội dung để phân biệt chắc chắn. 2026-12-26 (chủ dự án: "rất nhiều chuyến bị ngược
        // chuyến … đối chiếu chủng loại hàng giống nhau trước, rồi tới số chuyến hoặc nơi nhận/tầng nhận để xếp đúng hàng"): trước
        // đây ghép theo thứ tự nhập nên hai bên ghi ngược thứ tự thì lệch hàng. Nay ghép THAM LAM theo điểm giống nhau
        // ({@link #pairScore}): cùng Loại hàng trước, rồi Số chuyến, Nơi nhận tải, Tầng nhận tải, Roda.
        List<int[]> cand = new ArrayList<>();
        for (int i = 0; i < remainingT.size(); i++) {
            for (int j = 0; j < remainingE.size(); j++) {
                cand.add(new int[] {pairScore(remainingT.get(i), remainingE.get(j)), i, j});
            }
        }
        cand.sort((a, b) -> a[0] != b[0] ? Integer.compare(b[0], a[0]) : a[1] != b[1] ? Integer.compare(a[1], b[1]) : Integer.compare(a[2], b[2]));
        boolean[] usedT = new boolean[remainingT.size()];
        boolean[] usedE = new boolean[remainingE.size()];
        List<PairResult> loose = new ArrayList<>();
        for (int[] c : cand) {
            if (usedT[c[1]] || usedE[c[2]]) continue;
            usedT[c[1]] = true;
            usedE[c[2]] = true;
            loose.add(new PairResult(remainingT.get(c[1]), remainingE.get(c[2]), true));
        }
        // giữ thứ tự nhập của phía Vận tải cho các cặp vừa ghép
        loose.sort(Comparator.comparingInt(p -> remainingT.indexOf(p.transport())));
        results.addAll(loose);
        for (int i = 0; i < remainingT.size(); i++) {
            if (!usedT[i]) results.add(new PairResult(remainingT.get(i), null, false));
        }
        for (int j = 0; j < remainingE.size(); j++) {
            if (!usedE[j]) results.add(new PairResult(null, remainingE.get(j), false));
        }
        return results;
    }

    /**
     * Điểm giống nhau của một cặp Vận tải ↔ Khai thác chưa chắc chắn: Loại hàng (1000) &gt; Số chuyến (100) &gt; Nơi nhận tải (10) &gt;
     * Tầng nhận tải (5) &gt; Roda (1). Dùng để xếp đúng hàng khi hai bên ghi ngược thứ tự.
     */
    static int pairScore(TransportReportTrip tt, ExcavationReportTrip et) {
        int s = 0;
        if (tt.getCargoType() != null && et.getCargoType() != null && Objects.equals(tt.getCargoType().getId(), et.getCargoType().getId())) s += 1000;
        if (Objects.equals(tt.getTripCount(), et.getTripCount())) s += 100;
        Long tp = tt.getLoadingPoint() != null ? tt.getLoadingPoint().getId() : null;
        Long ep = et.getReceivingPoint() != null ? et.getReceivingPoint().getId() : null;
        if (tp != null && tp.equals(ep)) s += 10;
        String tf = normalizeFloor(tt.getReceivingFloor() != null ? String.valueOf(tt.getReceivingFloor()) : null);
        String ef = normalizeFloor(et.getExcavationReport() != null ? et.getExcavationReport().getExcavationFloor() : null);
        if (tf != null && tf.equals(ef)) s += 5;
        if (tt.getLoadLevel() != null && et.getLoadLevel() != null && tt.getLoadLevel().getType() == et.getLoadLevel().getType()) s += 1;
        return s;
    }

    /**
     * Phân quyền DỮ LIỆU theo đơn vị (Quality Gate lượt 2, 2026-09-10) — xem
     * javadoc tương ứng ở TransportReportService/ExcavationReportService.
     * Đối chiếu ghép cặp CẢ HAI bên nên dùng OR: đơn vị Vận tải/Khai thác vẫn
     * cần thấy bên KIA của dòng mình để so sánh — chỉ ẨN dòng khi KHÔNG bên
     * nào (trong số các bên THỰC SỰ tồn tại ở dòng đó) thuộc đơn vị mình.
     */
    private boolean canSeeRow(TransportReportTrip tt, ExcavationReportTrip et) {
        return canSeeRow(tt, et, Set.of());
    }

    /**
     * {@code myVehicleShiftKeys}: (ngày_ca_số xe) mà ĐƠN VỊ người đang đăng nhập đã báo chuyến Vận tải — 2026-12-03 (chủ
     * dự án: "vận tải báo chuyến cho xe 938, 939, 940, thì sẽ nhìn được số chuyến bên khai thác báo cho 3 xe này để đối
     * chiếu", "nhìn thấy được ở phần đối chiếu"): chuyến Khai thác của các xe đó cùng ngày/ca cũng hiện, kể cả khi không
     * ghép được cặp (khác máy xúc).
     */
    private boolean canSeeRow(TransportReportTrip tt, ExcavationReportTrip et, Set<String> myVehicleShiftKeys) {
        // 2026-12-08: theo Phạm vi dữ liệu của mục Đối chiếu (của tôi / đơn vị / toàn bộ — cấu hình ở Phân quyền), và
        // "đối chiếu thì nhìn được dữ liệu nhập theo đầu xe": chuyến (bên nào cũng vậy) cùng ngày/ca/đầu xe với chuyến
        // trong phạm vi của mình cũng hiện để đối chiếu.
        DataScope scope = reconciliationScope();
        if (scope == null || scope.isAll()) {
            return true;
        }
        boolean transportOk = tt != null && (scope.allows(tt.getCreatedBy(), tt.getTransportReport().getVehicle().getDepartment())
                || myVehicleShiftKeys.contains(vehicleShiftKey(tt)));
        boolean excavationOk = et != null && (scope.allows(et.getCreatedBy(), et.getExcavationReport().getExcavatorDevice().getDepartment())
                || myVehicleShiftKeys.contains(vehicleShiftKey(et)));
        return transportOk || excavationOk;
    }

    /** Phạm vi XEM của mục Đối chiếu; null = không có người đăng nhập (việc nền như tự duyệt) → không lọc. */
    private static DataScope reconciliationScope() {
        AppUserDetails user = SecurityUtils.currentUser();
        return user == null ? null : DataScope.of(DataScope.RECONCILIATION, user);
    }

    /** Đơn vị của chuyến Vận tải: đơn vị người nhập (2026-12-03), chuyến cũ chưa ghi người nhập → đơn vị của xe. */
    private static Long transportDepartmentId(TransportReportTrip tt) {
        return TripOwnership.scopeDepartmentId(tt.getCreatedBy(), tt.getTransportReport().getVehicle().getDepartment());
    }

    /** Đơn vị của chuyến Khai thác: đơn vị người nhập (2026-12-03), chuyến cũ chưa ghi người nhập → đơn vị của máy xúc. */
    private static Long excavationDepartmentId(ExcavationReportTrip et) {
        return TripOwnership.scopeDepartmentId(et.getCreatedBy(), et.getExcavationReport().getExcavatorDevice().getDepartment());
    }

    private static String vehicleShiftKey(TransportReportTrip tt) {
        TransportReport h = tt.getTransportReport();
        return h.getReportDate() + "_" + h.getShift().getId() + "_" + h.getVehicle().getId();
    }

    private static String vehicleShiftKey(ExcavationReportTrip et) {
        ExcavationReport h = et.getExcavationReport();
        return h.getReportDate() + "_" + h.getShift().getId() + "_" + (et.getVehicle() != null ? et.getVehicle().getId() : null);
    }

    /** (ngày_ca_số xe) của các chuyến Vận tải trong phạm vi người đang đăng nhập — phạm vi Toàn bộ thì không cần (rỗng). */
    private Set<String> myVehicleShiftKeys(List<TransportReportTrip> transportTrips) {
        return myVehicleShiftKeys(transportTrips, List.of());
    }

    /**
     * (ngày_ca_đầu xe) của các chuyến Vận tải VÀ Khai thác nằm trong phạm vi người đang đăng nhập (2026-12-08, "đối chiếu thì
     * nhìn được dữ liệu nhập theo đầu xe") — phạm vi Toàn bộ thì rỗng (không cần).
     */
    private Set<String> myVehicleShiftKeys(List<TransportReportTrip> transportTrips, List<ExcavationReportTrip> excavationTrips) {
        DataScope scope = reconciliationScope();
        if (scope == null || scope.isAll()) return Set.of();
        Set<String> keys = new HashSet<>();
        transportTrips.stream()
                .filter(t -> scope.allows(t.getCreatedBy(), t.getTransportReport().getVehicle().getDepartment()))
                .forEach(t -> keys.add(vehicleShiftKey(t)));
        excavationTrips.stream()
                .filter(e -> e.getVehicle() != null
                        && scope.allows(e.getCreatedBy(), e.getExcavationReport().getExcavatorDevice().getDepartment()))
                .forEach(e -> keys.add(vehicleShiftKey(e)));
        return keys;
    }

    private void assertTransportTripAccess(TransportReportTrip trip) {
        AppUserDetails user = SecurityUtils.currentUser();
        Long deptId = transportDepartmentId(trip);
        if (user == null || !user.canAccessDepartment(deptId)) {
            throw new ForbiddenException("Không có quyền truy cập dữ liệu Vận tải của đơn vị khác");
        }
    }

    private void assertExcavationTripAccess(ExcavationReportTrip trip) {
        AppUserDetails user = SecurityUtils.currentUser();
        Long deptId = excavationDepartmentId(trip);
        if (user == null || !user.canAccessDepartment(deptId)) {
            throw new ForbiddenException("Không có quyền truy cập dữ liệu Khai thác của đơn vị khác");
        }
    }

    /** Mã đơn vị quản lý (ĐVQL) của thiết bị — null nếu thiết bị chưa gán đơn vị. */
    static String departmentCode(com.ecotel.thong_ke_cao_son.model.Device d) {
        return d != null && d.getDepartment() != null ? d.getDepartment().getCode() : null;
    }

    private ReconciliationRowResponse buildRow(
            TransportReportTrip tt, ExcavationReportTrip et, boolean pairingAmbiguous,
            Map<Long, ReconciliationDecision> decisionByTransportTripId,
            Map<Long, ReconciliationDecision> decisionByExcavationTripId,
            Set<Long> transportIdsWithHistory, Set<Long> excavationIdsWithHistory) {
        var builder = ReconciliationRowResponse.builder().pairingAmbiguous(pairingAmbiguous);

        ApprovalStatus transportStatus = tt != null ? tt.getStatus() : null;
        ApprovalStatus excavationStatus = et != null ? et.getStatus() : null;

        if (tt != null) {
            TransportReport header = tt.getTransportReport();
            builder.transportReportTripId(tt.getId())
                    .reportDate(header.getReportDate())
                    .shiftName(header.getShift().getName())
                    .vehicleCode(header.getVehicle().getCode())
                    .vehicleUnitCode(departmentCode(header.getVehicle()))
                    .excavatorUnitCode(departmentCode(tt.getExcavator()))
                    .excavationAreaName(tt.getExcavationArea().getName())
                    .excavatorName(tt.getExcavator() == null ? null : tt.getExcavator().getName())
                    .loadingPointName(tt.getLoadingPoint() == null ? null : tt.getLoadingPoint().getName())
                    .unloadingFloor(tt.getUnloadingFloor())
                    .receivingFloor(tt.getReceivingFloor())
                    .totalRouteDistanceKm(tt.getTotalRouteDistanceKm())
                    .totalRouteLiftM(tt.getTotalRouteLiftM())
                    .localSlopeDistanceKm(tt.getLocalSlopeDistanceKm())
                    .localSlopeM(tt.getLocalSlopeM())
                    .unloadingPointName(tt.getUnloadingPoint().getName())
                    // mã danh mục — bảng Đối chiếu hiện mã (2026-12-05)
                    .excavationAreaCode(tt.getExcavationArea().getCode())
                    .excavatorCode(tt.getExcavator() == null ? null : tt.getExcavator().getCode())
                    .loadingPointCode(tt.getLoadingPoint() == null ? null : tt.getLoadingPoint().getCode())
                    .unloadingPointCode(tt.getUnloadingPoint().getCode())
                    .rainyDay(tt.getRainyDay())
                    .supplementaryVehicle(tt.getSupplementaryVehicle());
            // Đang chờ Vận tải sửa lại -> ẨN dữ liệu ở bảng (KHÔNG đụng CSDL thật,
            // xem lịch sử qua icon "i" — dữ liệu snapshot lúc yêu cầu sửa).
            if (transportStatus != ApprovalStatus.REVISION_REQUESTED) {
                builder.transportData(ReconciliationTripDataResponse.builder()
                        .cargoTypeName(tt.getCargoType().getName())
                        .tripCount(tt.getTripCount())
                        .loadLevelType(tt.getLoadLevel().getType())
                        .loadLevelCustomValue(tt.getLoadLevel().getCustomValue())
                        .employeeSalaryCode(header.getEmployee() != null ? header.getEmployee().getSalaryCode() : null)
                        .employeeFullName(header.getEmployee() != null ? header.getEmployee().getFullName() : null)
                        .receivingPointName(tt.getLoadingPoint() != null ? tt.getLoadingPoint().getName() : null)
                        .cargoTypeCode(tt.getCargoType().getCode())
                        .receivingPointCode(tt.getLoadingPoint() != null ? tt.getLoadingPoint().getCode() : null)
                        .receivingFloor(tt.getReceivingFloor() != null ? String.valueOf(tt.getReceivingFloor()) : null)
                        .createdBySalaryCode(tt.getCreatedBy() != null ? tt.getCreatedBy().getSalaryCode() : null)
                        .createdByFullName(tt.getCreatedBy() != null ? tt.getCreatedBy().getFullName() : null)
                        .createdByUsername(tt.getCreatedBy() != null ? tt.getCreatedBy().getUsername() : null)
                        .build());
            }
            builder.transportHistoryAvailable(transportIdsWithHistory.contains(tt.getId()));
        } else {
            ExcavationReport header = et.getExcavationReport();
            // Chỉ có ở Khai thác: Thông tin chung lấy được gì từ chuyến Khai thác thì lấy (Khu vực xúc, Nơi dỡ tải — có ở dạng Than)
            builder.reportDate(header.getReportDate())
                    .shiftName(header.getShift().getName())
                    .vehicleCode(et.getVehicle().getCode())
                    .vehicleUnitCode(departmentCode(et.getVehicle()))
                    .excavatorUnitCode(departmentCode(header.getExcavatorDevice()))
                    .excavatorName(header.getExcavatorDevice().getName())
                    .excavationAreaName(et.getExcavationArea() != null ? et.getExcavationArea().getName() : null)
                    .unloadingPointName(et.getUnloadingPoint() != null ? et.getUnloadingPoint().getName() : null)
                    .excavatorCode(header.getExcavatorDevice().getCode())
                    .excavationAreaCode(et.getExcavationArea() != null ? et.getExcavationArea().getCode() : null)
                    .unloadingPointCode(et.getUnloadingPoint() != null ? et.getUnloadingPoint().getCode() : null);
        }

        if (et != null) {
            ExcavationReport header = et.getExcavationReport();
            builder.excavationReportTripId(et.getId());
            if (excavationStatus != ApprovalStatus.REVISION_REQUESTED) {
                builder.excavationData(ReconciliationTripDataResponse.builder()
                        .cargoTypeName(et.getCargoType().getName())
                        .tripCount(et.getTripCount())
                        .loadLevelType(et.getLoadLevel().getType())
                        .loadLevelCustomValue(et.getLoadLevel().getCustomValue())
                        .employeeSalaryCode(header.getEmployee() != null ? header.getEmployee().getSalaryCode() : null)
                        .employeeFullName(header.getEmployee() != null ? header.getEmployee().getFullName() : null)
                        .receivingPointName(et.getReceivingPoint() != null ? et.getReceivingPoint().getName() : null)
                        .cargoTypeCode(et.getCargoType().getCode())
                        .receivingPointCode(et.getReceivingPoint() != null ? et.getReceivingPoint().getCode() : null)
                        .receivingFloor(blankToNull(header.getExcavationFloor()))
                        .createdBySalaryCode(et.getCreatedBy() != null ? et.getCreatedBy().getSalaryCode() : null)
                        .createdByFullName(et.getCreatedBy() != null ? et.getCreatedBy().getFullName() : null)
                        .createdByUsername(et.getCreatedBy() != null ? et.getCreatedBy().getUsername() : null)
                        .build());
            }
            builder.excavationHistoryAvailable(excavationIdsWithHistory.contains(et.getId()));
        }

        builder.matched(isMatched(tt, et));
        builder.transportStatus(transportStatus);
        builder.excavationStatus(excavationStatus);

        ReconciliationDecision decision = null;
        if (tt != null) {
            decision = decisionByTransportTripId.get(tt.getId());
        }
        if (decision == null && et != null) {
            decision = decisionByExcavationTripId.get(et.getId());
        }
        if (decision != null) {
            builder.decision(toDecisionResponse(decision));
        }

        builder.status(computeRowStatus(transportStatus, excavationStatus,
                decision != null ? decision.getStatus() : null));

        // Dòng thuộc NHÓM GỘP (người dùng gộp, 2026-12-04): cả nhóm đã khớp + duyệt — từng cặp trong nhóm có thể lệch số chuyến
        String mergeGroup = tt != null && tt.getMergeGroup() != null ? tt.getMergeGroup()
                : et != null ? et.getMergeGroup() : null;
        if (mergeGroup != null) {
            builder.mergeGroup(mergeGroup).matched(true).status(ReconciliationRowStatus.APPROVED);
        }

        return builder.build();
    }

    /**
     * Đỏ nhạt = còn ít nhất 1 bên đang chờ sửa. Vàng nhạt = cả 2 bên đã hết
     * chờ sửa NHƯNG decision vẫn còn REVISION_REQUESTED (đang giữa chu kỳ,
     * chờ thống kê viên duyệt lại — xem {@link #syncTripStatusToPending}).
     * Trắng = đã duyệt, hoặc chưa từng có vấn đề gì.
     */
    private ReconciliationRowStatus computeRowStatus(
            ApprovalStatus transportStatus, ApprovalStatus excavationStatus, ApprovalStatus decisionStatus) {
        if (transportStatus == ApprovalStatus.REVISION_REQUESTED
                || excavationStatus == ApprovalStatus.REVISION_REQUESTED) {
            return ReconciliationRowStatus.REVISION_REQUESTED;
        }
        if (decisionStatus == ApprovalStatus.REVISION_REQUESTED) {
            return ReconciliationRowStatus.AWAITING_REAPPROVAL;
        }
        if (decisionStatus == ApprovalStatus.APPROVED) {
            return ReconciliationRowStatus.APPROVED;
        }
        return ReconciliationRowStatus.PENDING;
    }

    /**
     * "Khớp số liệu" — bốn thứ Vận tải và Khai thác PHẢI ghi giống nhau cho
     * cùng một chuyến xe (đã ghép cặp theo Thời gian/Ca/Máy xúc/Số xe ở
     * {@link #buildTransportKey}): Số chuyến, Loại hàng, Tải trọng, và
     * NHÂN VIÊN (Số thẻ lương / Người nhập chuyến — cùng một trường
     * {@code Report.employee}, nên so một lần là đủ cho cả hai cột hiển
     * thị). Thiếu so nhân viên là lỗ hổng thật: hai bên ghi khác tài xế/
     * người vận hành cho cùng chuyến vẫn báo "khớp" nếu ba thứ kia trùng.
     */
    private boolean isMatched(TransportReportTrip tt, ExcavationReportTrip et) {
        return tt != null && et != null && Objects.equals(tt.getTripCount(), et.getTripCount()) && fieldsMatch(tt, et);
    }

    /** {@link #isMatched} trừ Số chuyến — 4 ô còn lại (Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải); dùng cả cho GỘP CHUYẾN. */
    private boolean fieldsMatch(TransportReportTrip tt, ExcavationReportTrip et) {
        if (tt == null || et == null) {
            return false;
        }
        boolean cargoTypeSame = tt.getCargoType().getId().equals(et.getCargoType().getId());
        // Giá trị phụ chỉ so ở mức Khác (x/y). Với RODA_2_3 nó chỉ là NHÃN Roda/2/3T (2026-12-01, "tính như cũ")
        // nên Vận tải ghi Roda còn Khai thác ghi 2/3T vẫn là khớp.
        boolean loadLevelSame = tt.getLoadLevel().getType() == et.getLoadLevel().getType()
                && (tt.getLoadLevel().getType() != LoadLevelType.OTHER
                    || Objects.equals(tt.getLoadLevel().getCustomValue(), et.getLoadLevel().getCustomValue()));
        // (2026-11-27, chủ dự án chốt "cho phép duyệt chuyến khớp"): BỎ so Số thẻ lương. Vận tải ghi thẻ lương TÀI XẾ xe,
        // Khai thác ghi thẻ lương NGƯỜI VẬN HÀNH máy xúc — hai người khác nhau, nên so nhân viên khiến KHÔNG cặp nào khớp
        // (đo trên dữ liệu 01/11: 13 cặp cùng khoá, 0 cặp cùng thẻ lương).
        // (2026-12-04, chủ dự án chốt "Cả 5 ô giống nhau"): Khớp = Loại hàng + Số chuyến + Roda + NƠI NHẬN TẢI + TẦNG NHẬN TẢI.
        // Nơi nhận tải: Vận tải "Nơi nhận tải (Vỉa/Kho)" ↔ Khai thác "Nơi nhận tải (Vỉa xúc)" (cùng danh mục Nơi nhận tải).
        // Tầng nhận tải: Vận tải "Tầng nhận tải" (số) ↔ Khai thác "Tầng xúc" của máy xúc (chữ, vd "+310") — so theo SỐ.
        boolean receivingPointSame = Objects.equals(
                tt.getLoadingPoint() != null ? tt.getLoadingPoint().getId() : null,
                et.getReceivingPoint() != null ? et.getReceivingPoint().getId() : null);
        boolean receivingFloorSame = Objects.equals(
                normalizeFloor(tt.getReceivingFloor() != null ? String.valueOf(tt.getReceivingFloor()) : null),
                normalizeFloor(et.getExcavationReport() != null ? et.getExcavationReport().getExcavationFloor() : null));
        return cargoTypeSame && loadLevelSame && receivingPointSame && receivingFloorSame;
    }

    private static final java.util.regex.Pattern FLOOR_NUMBER = java.util.regex.Pattern.compile("[-+]?\\d+(?:[.,]\\d+)?");

    /** Tầng để so: số đầu tiên trong chữ ("+310" → "310", "-150 m" → "-150", "40" → "40"); không có số → chữ thường đã cắt trắng; trống → null. */
    static String normalizeFloor(String floor) {
        String s = blankToNull(floor);
        if (s == null) return null;
        java.util.regex.Matcher m = FLOOR_NUMBER.matcher(s);
        if (m.find()) {
            return new java.math.BigDecimal(m.group().replace(',', '.').replace("+", "")).stripTrailingZeros().toPlainString();
        }
        return s.toLowerCase(java.util.Locale.ROOT);
    }

    /** Chữ hiển thị mức tải: Đủ tải / Roda (2/3T) / Khác (x/y). */
    static String rodaText(LoadLevel l) {
        if (l == null || l.getType() == null || l.getType() == LoadLevelType.FULL_LOAD) return "Đủ tải";
        if (l.getType() == LoadLevelType.RODA_2_3) return l.getCustomValue() != null && !l.getCustomValue().isBlank() ? l.getCustomValue() : "Roda";
        return l.getCustomValue() != null && !l.getCustomValue().isBlank() ? "Khác (" + l.getCustomValue() + ")" : "Khác";
    }

    private ReceivingPoint requireReceivingPoint(Long id) {
        if (receivingPointRepository == null) throw new BadRequestException("Chưa sửa được Nơi nhận tải");
        return receivingPointRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Nơi nhận tải không tồn tại: " + id));
    }

    /** Tầng nhận tải của Vận tải là SỐ nguyên: "+310" → 310; trống → null; chữ không có số → lỗi. */
    static Integer parseFloorInt(String floor) {
        String n = normalizeFloor(floor);
        if (n == null) return null;
        try {
            return new java.math.BigDecimal(n).intValueExact();
        } catch (ArithmeticException | NumberFormatException e) {
            throw new BadRequestException("Tầng nhận tải phải là số nguyên, ví dụ 310 hoặc -75: \"" + floor + "\"");
        }
    }

    private static String blankToNull(String s) {
        return s == null || s.isBlank() ? null : s.trim();
    }

    private ReconciliationDecisionResponse toDecisionResponse(ReconciliationDecision decision) {
        return ReconciliationDecisionResponse.builder()
                .status(decision.getStatus())
                .note(decision.getNote())
                .build();
    }

    // ================= DUYỆT (đổi trạng thái + ghi chú, KHÔNG đổi dữ liệu báo cáo) =================

    @Transactional
    public ReconciliationDecisionResponse saveDecision(ReconciliationDecisionRequest request) {
        return saveDecisions(List.of(request)).get(0);
    }

    @Transactional
    public List<ReconciliationDecisionResponse> saveDecisions(List<ReconciliationDecisionRequest> requests) {
        if (requests.isEmpty()) {
            return List.of();
        }

        List<Long> transportTripIds = requests.stream()
                .map(ReconciliationDecisionRequest::getTransportReportTripId)
                .filter(Objects::nonNull).distinct().toList();

        List<Long> excavationTripIds = requests.stream()
                .map(ReconciliationDecisionRequest::getExcavationReportTripId)
                .filter(Objects::nonNull).distinct().toList();

        Map<Long, TransportReportTrip> transportTripById = transportReportTripRepository.findAllById(transportTripIds)
                .stream().collect(Collectors.toMap(TransportReportTrip::getId, t -> t));

        Map<Long, ExcavationReportTrip> excavationTripById = excavationReportTripRepository.findAllById(excavationTripIds)
                .stream().collect(Collectors.toMap(ExcavationReportTrip::getId, t -> t));

        Map<Long, ReconciliationDecision> existingByTransportTripId =
                reconciliationDecisionRepository.findByTransportReportTrip_IdIn(transportTripIds).stream()
                        .collect(Collectors.toMap(d -> d.getTransportReportTrip().getId(), d -> d));

        Map<Long, ReconciliationDecision> existingByExcavationTripId =
                reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(excavationTripIds).stream()
                        .collect(Collectors.toMap(d -> d.getExcavationReportTrip().getId(), d -> d));

        List<ReconciliationDecision> toSave = new ArrayList<>();
        List<String> errors = new ArrayList<>();

        for (int i = 0; i < requests.size(); i++) {
            ReconciliationDecisionRequest request = requests.get(i);
            try {
                toSave.add(buildDecision(request, transportTripById, excavationTripById,
                        existingByTransportTripId, existingByExcavationTripId));
            } catch (Exception e) {
                errors.add("Mục thứ " + (i + 1) + ": " + e.getMessage());
            }
        }

        if (!errors.isEmpty()) {
            throw new BadRequestException(String.join("; ", errors));
        }

        List<ReconciliationDecision> saved = reconciliationDecisionRepository.saveAll(toSave);

        // Sync trip status — CHỈ bên request THỰC SỰ nhắm tới (request.getXxxTripId(),
        // KHÔNG phải decision.getXxx() sau merge). Lý do: buildDecision (đúng) không
        // null hoá FK cũ khi request chỉ gửi 1 bên (không được xoá liên kết ghép cặp),
        // nên 1 decision từng gắn cả 2 bên (vd sau khi duyệt chung) vẫn còn nguyên cả 2
        // FK dù yêu cầu sửa lần này chỉ nhắm 1 bên — đọc decision.getXxx() ở đây sẽ đổi
        // NHẦM trạng thái sang cả bên không được nhắm tới. Bug thật, chặn đúng luồng
        // "ẩn dữ liệu + đỏ/vàng theo từng bên" (chốt 2026-09-08).
        // `toSave` tương ứng 1:1 theo index với `requests` (chỉ append khi build không
        // lỗi, và hàm đã throw sớm ở trên nếu có lỗi).
        List<ReconciliationDataHistory> historyToSave = new ArrayList<>();
        // Ngày báo cáo của các chuyến VỪA được duyệt (APPROVED) trong lần gọi
        // này — dùng để tự động tính lại báo cáo sản lượng của (các) kỳ chứa
        // những ngày đó, xem ReconciliationEventPublisher.publishApproved.
        // Chỉ ngày, không phải mọi ngày bị đụng tới (yêu cầu sửa/gửi lại
        // không cần kích hoạt tính lại — dữ liệu chưa "sạch" để tính).
        Set<LocalDate> approvedReportDates = new LinkedHashSet<>();
        for (int i = 0; i < requests.size(); i++) {
            ReconciliationDecisionRequest request = requests.get(i);
            ReconciliationDecision decision = toSave.get(i);
            ApprovalStatus newStatus = decision.getStatus();

            if (request.getTransportReportTripId() != null) {
                TransportReportTrip trip = transportTripById.get(request.getTransportReportTripId());
                if (newStatus == ApprovalStatus.REVISION_REQUESTED
                        && trip.getStatus() != ApprovalStatus.REVISION_REQUESTED) {
                    historyToSave.add(snapshotTransport(decision, trip, request.getNote()));
                }
                boolean wasApproved = trip.getStatus() == ApprovalStatus.APPROVED;
                trip.setStatus(newStatus);
                transportReportTripRepository.save(trip);
                // 2026-11-30: cặp ĐÃ duyệt bị yêu cầu sửa cũng phải tính lại để loại chuyến lệch khỏi sản lượng
                if (newStatus == ApprovalStatus.APPROVED || wasApproved) {
                    approvedReportDates.add(trip.getTransportReport().getReportDate());
                }
            }
            if (request.getExcavationReportTripId() != null) {
                ExcavationReportTrip trip = excavationTripById.get(request.getExcavationReportTripId());
                if (newStatus == ApprovalStatus.REVISION_REQUESTED
                        && trip.getStatus() != ApprovalStatus.REVISION_REQUESTED) {
                    historyToSave.add(snapshotExcavation(decision, trip, request.getNote()));
                }
                boolean wasApproved = trip.getStatus() == ApprovalStatus.APPROVED;
                trip.setStatus(newStatus);
                excavationReportTripRepository.save(trip);
                if (newStatus == ApprovalStatus.APPROVED || wasApproved) {
                    approvedReportDates.add(trip.getExcavationReport().getReportDate());
                }
            }
        }
        if (!historyToSave.isEmpty()) {
            reconciliationDataHistoryRepository.saveAll(historyToSave);
        }

        reconciliationEventPublisher.publishChanged();
        reconciliationEventPublisher.publishApproved(approvedReportDates);
        return saved.stream().map(this::toDecisionResponse).toList();
    }

    // ================= DUYỆT TAY HÀNG LOẠT (2026-12-04) =================

    static final String MANUAL_APPROVE_NOTE = "Duyệt tay — người dùng tự so ở Đối chiếu";

    /** Một dòng cần duyệt: chuyến Vận tải và/hoặc chuyến Khai thác của dòng (ít nhất một). */
    public record ManualApproveRow(Long transportReportTripId, Long excavationReportTripId) {}

    /**
     * Chủ dự án 2026-12-04: "user sẽ tự so và duyệt thôi, không cần gộp làm gì, vì sẽ dựa theo từng chuyến của vận tải để
     * tính sản lượng"; "bạn để nút tick duyệt nhé (cho phép duyệt hàng loạt)"; "khi nào tổng chuyến vận tải = khai thác thì
     * mới duyệt được (các thông tin khác cũng phải khớp nhau)". Người có quyền DUYỆT ở Đối chiếu tick các dòng → duyệt khi,
     * gom MỌI chuyến được chọn theo Ngày+Ca+Số xe+Máy xúc + Loại hàng + Roda + Nơi nhận tải + Tầng nhận tải, mỗi nhóm có
     * tổng số chuyến Vận tải = Khai thác (thiếu một bên = lệch). Chuyến Vận tải APPROVED + quyết định {@code manual} (engine
     * sản lượng nhận chuyến Vận tải không có cặp Khai thác 1–1); chuyến Khai thác APPROVED kèm. Nới QĐ-16/25 ("cả hai bên
     * cùng duyệt 1–1") cho đường duyệt tay này theo đúng yêu cầu chủ dự án.
     */
    @Transactional
    public int manualApprove(List<ManualApproveRow> rows) {
        if (rows == null || rows.isEmpty()) return 0;
        if (rows.stream().anyMatch(r -> r.transportReportTripId() == null && r.excavationReportTripId() == null)) {
            throw new BadRequestException("Dòng duyệt phải có chuyến Vận tải hoặc chuyến Khai thác.");
        }
        List<Long> tIds = rows.stream().map(ManualApproveRow::transportReportTripId).filter(Objects::nonNull).distinct().toList();
        List<Long> eIds = rows.stream().map(ManualApproveRow::excavationReportTripId).filter(Objects::nonNull).distinct().toList();
        Map<Long, TransportReportTrip> tById = transportReportTripRepository.findAllById(tIds).stream()
                .collect(Collectors.toMap(TransportReportTrip::getId, t -> t));
        Map<Long, ExcavationReportTrip> eById = excavationReportTripRepository.findAllById(eIds).stream()
                .collect(Collectors.toMap(ExcavationReportTrip::getId, e -> e));
        for (Long id : tIds) if (!tById.containsKey(id)) throw new ResourceNotFoundException("Không tìm thấy chuyến Vận tải: " + id);
        for (Long id : eIds) if (!eById.containsKey(id)) throw new ResourceNotFoundException("Không tìm thấy chuyến Khai thác: " + id);
        if (tById.values().stream().anyMatch(t -> t.getStatus() == ApprovalStatus.APPROVED)
                || eById.values().stream().anyMatch(e -> e.getStatus() == ApprovalStatus.APPROVED)) {
            throw new BadRequestException("Có chuyến đã duyệt trong các dòng đã chọn — bỏ tick dòng đó.");
        }

        // Tổng chuyến theo nhóm + loại hàng (+ Roda, Nơi nhận tải, Tầng nhận tải) hai bên phải bằng nhau
        Map<String, int[]> sums = new LinkedHashMap<>();
        Map<String, String> labels = new HashMap<>();
        for (TransportReportTrip t : tById.values()) {
            String k = buildTransportKey(t) + "#" + approveSig(t.getCargoType(), t.getLoadLevel(),
                    t.getLoadingPoint() != null ? t.getLoadingPoint().getId() : null,
                    t.getReceivingFloor() != null ? String.valueOf(t.getReceivingFloor()) : null);
            sums.computeIfAbsent(k, x -> new int[2])[0] += t.getTripCount() == null ? 0 : t.getTripCount();
            labels.putIfAbsent(k, "xe " + t.getTransportReport().getVehicle().getCode() + " – " + t.getCargoType().getName());
        }
        for (ExcavationReportTrip e : eById.values()) {
            String k = buildExcavationKey(e) + "#" + approveSig(e.getCargoType(), e.getLoadLevel(),
                    e.getReceivingPoint() != null ? e.getReceivingPoint().getId() : null,
                    e.getExcavationReport().getExcavationFloor());
            sums.computeIfAbsent(k, x -> new int[2])[1] += e.getTripCount() == null ? 0 : e.getTripCount();
            labels.putIfAbsent(k, "xe " + e.getVehicle().getCode() + " – " + e.getCargoType().getName());
        }
        List<String> bad = sums.entrySet().stream().filter(en -> en.getValue()[0] != en.getValue()[1])
                .map(en -> labels.get(en.getKey()) + ": Vận tải " + en.getValue()[0] + " ≠ Khai thác " + en.getValue()[1])
                .toList();
        if (!bad.isEmpty()) {
            throw new BadRequestException("Chưa duyệt được — tổng chuyến theo loại hàng hai bên chưa khớp (Roda, Nơi nhận tải, "
                    + "Tầng nhận tải cũng phải trùng): " + String.join("; ", bad));
        }

        Map<Long, ReconciliationDecision> dByT = new HashMap<>();
        if (!tIds.isEmpty()) {
            reconciliationDecisionRepository.findByTransportReportTrip_IdIn(tIds).forEach(d -> dByT.put(d.getTransportReportTrip().getId(), d));
        }
        Map<Long, ReconciliationDecision> dByE = new HashMap<>();
        if (!eIds.isEmpty()) {
            reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(eIds).forEach(d -> dByE.put(d.getExcavationReportTrip().getId(), d));
        }
        Set<String> mine = myVehicleShiftKeys(new ArrayList<>(tById.values()), new ArrayList<>(eById.values()));
        Set<LocalDate> dates = new TreeSet<>();
        for (ManualApproveRow row : rows) {
            TransportReportTrip t = row.transportReportTripId() == null ? null : tById.get(row.transportReportTripId());
            ExcavationReportTrip e = row.excavationReportTripId() == null ? null : eById.get(row.excavationReportTripId());
            if (!canSeeRow(t, e, mine)) throw new ForbiddenException("Không có quyền với chuyến của đơn vị khác");
            LocalDate date = t != null ? t.getTransportReport().getReportDate() : e.getExcavationReport().getReportDate();
            if (editLockService != null) editLockService.assertEditable(date);
            dates.add(date);
        }
        writeApprovedRows(rows, tById, eById, dByT, dByE, MANUAL_APPROVE_NOTE);
        reconciliationEventPublisher.publishApproved(dates);
        reconciliationEventPublisher.publishChanged();
        return rows.size();
    }

    /**
     * Ghi DUYỆT cho các dòng (chuyến Vận tải và/hoặc Khai thác) — dùng chung cho duyệt tay và tự duyệt khớp tổng. Quyết
     * định {@code manual} (engine sản lượng nhận chuyến Vận tải không có cặp Khai thác 1–1). Không kiểm tra quyền / khoá kỳ
     * — nơi gọi lo.
     */
    private void writeApprovedRows(List<ManualApproveRow> rows, Map<Long, TransportReportTrip> tById,
                                   Map<Long, ExcavationReportTrip> eById, Map<Long, ReconciliationDecision> dByT,
                                   Map<Long, ReconciliationDecision> dByE, String note) {
        List<ReconciliationDecision> toSave = new ArrayList<>();
        for (ManualApproveRow row : rows) {
            TransportReportTrip t = row.transportReportTripId() == null ? null : tById.get(row.transportReportTripId());
            ExcavationReportTrip e = row.excavationReportTripId() == null ? null : eById.get(row.excavationReportTripId());

            ReconciliationDecision byE = e == null ? null : dByE.get(e.getId());
            ReconciliationDecision d = t == null ? null : dByT.get(t.getId());
            // quyết định cũ của chuyến Khai thác CHƯA gắn chuyến Vận tải nào → dùng lại; đã gắn chuyến Vận tải khác → không
            // giành (khoá duy nhất 1–1), chuyến Khai thác vẫn được duyệt
            if (d == null && byE != null && byE.getTransportReportTrip() == null) d = byE;
            boolean linkE = e != null && (byE == null || d == byE);
            if (t == null && !linkE) continue; // chuyến Khai thác thuộc quyết định của chuyến Vận tải khác — chỉ đổi trạng thái
            if (d == null) d = new ReconciliationDecision();
            if (t != null) d.setTransportReportTrip(t);
            if (linkE) d.setExcavationReportTrip(e);
            d.setStatus(ApprovalStatus.APPROVED);
            d.setManual(true);
            d.setNote(note);
            if (!toSave.contains(d)) toSave.add(d);
            if (t != null) dByT.put(t.getId(), d);
            if (linkE) dByE.put(e.getId(), d);
        }
        tById.values().forEach(t -> t.setStatus(ApprovalStatus.APPROVED));
        eById.values().forEach(e -> e.setStatus(ApprovalStatus.APPROVED));
        reconciliationDecisionRepository.saveAll(toSave);
        if (!tById.isEmpty()) transportReportTripRepository.saveAll(tById.values());
        if (!eById.isEmpty()) excavationReportTripRepository.saveAll(eById.values());
    }

    static final String AUTO_TOTAL_APPROVE_NOTE = "Tự động: khớp tổng chuyến theo loại hàng (Roda, Nơi nhận tải, Tầng nhận tải trùng)";

    /**
     * TỰ DUYỆT KHI KHỚP TỔNG (2026-12-05, chủ dự án: "phần chuyến nếu khớp tổng chuyến của vận tải và chuyến của khai thác
     * thì tự động duyệt, không cần ấn duyệt chuyến nữa"). Trong MỘT khoá Ngày + Ca + Số xe + Máy xúc, các chuyến CÒN CHỜ
     * (PENDING, không thuộc nhóm gộp) gom theo Loại hàng + Roda + Nơi nhận tải + Tầng nhận tải — đúng điều kiện của nút
     * Duyệt ({@link #manualApprove}); loại nào có cả hai bên và tổng số chuyến bằng nhau → duyệt hết các chuyến của loại đó.
     * Để lại cho người xem: kỳ đã khoá, hoặc các chuyến đang gắn với HƠN MỘT quyết định đối chiếu cũ (lịch sử ghép khác nhau).
     *
     * @return true nếu có duyệt
     */
    private boolean approveMatchedTotals(List<TransportReportTrip> tGroup, List<ExcavationReportTrip> eGroup) {
        Map<String, List<TransportReportTrip>> tBySig = new LinkedHashMap<>();
        for (TransportReportTrip t : tGroup) {
            if (t.getStatus() != ApprovalStatus.PENDING || t.getMergeGroup() != null) continue;
            tBySig.computeIfAbsent(approveSig(t.getCargoType(), t.getLoadLevel(),
                    t.getLoadingPoint() != null ? t.getLoadingPoint().getId() : null,
                    t.getReceivingFloor() != null ? String.valueOf(t.getReceivingFloor()) : null), k -> new ArrayList<>()).add(t);
        }
        Map<String, List<ExcavationReportTrip>> eBySig = new LinkedHashMap<>();
        for (ExcavationReportTrip e : eGroup) {
            if (e.getStatus() != ApprovalStatus.PENDING || e.getMergeGroup() != null) continue;
            eBySig.computeIfAbsent(approveSig(e.getCargoType(), e.getLoadLevel(),
                    e.getReceivingPoint() != null ? e.getReceivingPoint().getId() : null,
                    e.getExcavationReport().getExcavationFloor()), k -> new ArrayList<>()).add(e);
        }
        boolean any = false;
        for (Map.Entry<String, List<TransportReportTrip>> en : tBySig.entrySet()) {
            List<TransportReportTrip> ts = new ArrayList<>(en.getValue());
            List<ExcavationReportTrip> es = new ArrayList<>(eBySig.getOrDefault(en.getKey(), List.of()));
            if (es.isEmpty()) continue;
            int vt = ts.stream().mapToInt(t -> t.getTripCount() == null ? 0 : t.getTripCount()).sum();
            int kt = es.stream().mapToInt(e -> e.getTripCount() == null ? 0 : e.getTripCount()).sum();
            if (vt != kt) continue;
            LocalDate date = ts.get(0).getTransportReport().getReportDate();
            if (editLockService != null && editLockService.isLocked(date)) continue;

            Map<Long, ReconciliationDecision> dByT = new HashMap<>();
            Map<Long, ReconciliationDecision> dByE = new HashMap<>();
            Set<Long> decisionIds = new HashSet<>();
            boolean anonymous = false;
            for (TransportReportTrip t : ts) {
                ReconciliationDecision d = reconciliationDecisionRepository.findByTransportReportTrip_Id(t.getId()).orElse(null);
                if (d != null) { dByT.put(t.getId(), d); if (d.getId() != null) decisionIds.add(d.getId()); else anonymous = true; }
            }
            for (ExcavationReportTrip e : es) {
                ReconciliationDecision d = reconciliationDecisionRepository.findByExcavationReportTrip_Id(e.getId()).orElse(null);
                if (d != null) { dByE.put(e.getId(), d); if (d.getId() != null) decisionIds.add(d.getId()); else anonymous = true; }
            }
            if (decisionIds.size() > 1 || (anonymous && !decisionIds.isEmpty())) continue; // lịch sử ghép khác nhau → để người xem

            ts.sort(Comparator.comparing(TransportReportTrip::getId));
            es.sort(Comparator.comparing(ExcavationReportTrip::getId));
            List<ManualApproveRow> rows = new ArrayList<>();
            for (int i = 0; i < Math.max(ts.size(), es.size()); i++) {
                rows.add(new ManualApproveRow(i < ts.size() ? ts.get(i).getId() : null, i < es.size() ? es.get(i).getId() : null));
            }
            Map<Long, TransportReportTrip> tById = new LinkedHashMap<>();
            ts.forEach(t -> tById.put(t.getId(), t));
            Map<Long, ExcavationReportTrip> eById = new LinkedHashMap<>();
            es.forEach(e -> eById.put(e.getId(), e));
            writeApprovedRows(rows, tById, eById, dByT, dByE, AUTO_TOTAL_APPROVE_NOTE);
            any = true;
        }
        return any;
    }

    /** Chữ ký so ở duyệt tay: Loại hàng + Roda (giá trị phụ chỉ ở mức Khác) + Nơi nhận tải + Tầng nhận tải (theo số). */
    private String approveSig(CargoType cargo, LoadLevel load, Long receivingPointId, String floor) {
        LoadLevelType type = load != null ? load.getType() : null;
        String custom = type == LoadLevelType.OTHER && load.getCustomValue() != null ? load.getCustomValue() : "";
        return (cargo != null ? cargo.getId() : null) + "|" + type + "|" + custom + "|" + receivingPointId + "|" + normalizeFloor(floor);
    }

    // ================= QUYỀN SỬA TỪNG BÊN Ở ĐỐI CHIẾU (2026-11-30) =================

    /**
     * Chủ dự án: "sửa ở đối chiếu hoặc nhập liệu, ai nhập thì được sửa… giờ bạn theo phân quyền đi". Sửa bên Vận tải ở
     * Đối chiếu đòi quyền SỬA của Nhập liệu Vận tải ({@code transport-reports:u}), bên Khai thác đòi quyền SỬA của Nhập
     * liệu Khai thác ({@code excavation-reports:u}) — cùng quyền như sửa ở trang nhập liệu; cộng thêm phạm vi đơn vị
     * (assertXxxTripAccess). Chạy ngoài ngữ cảnh người dùng (hệ thống) thì bỏ qua.
     */
    private void assertSideEditPermission(String resource, String label) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user != null && !user.hasPermission(resource, "u")) {
            throw new ForbiddenException("Bạn không có quyền sửa số liệu " + label + " (cần quyền Sửa ở Nhập liệu " + label + ").");
        }
    }

    // ================= TỰ DUYỆT CẶP KHỚP (2026-11-30) =================

    /** Ghi chú gắn vào quyết định do hệ thống tự duyệt — phân biệt với thống kê viên duyệt tay trước đây. */
    static final String AUTO_APPROVE_NOTE = "Tự động: hai bên khớp (Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải)";

    /**
     * Chủ dự án chốt 2026-11-30: "bỏ phần duyệt; Đối chiếu hiển thị sai lệch là được, chuyến nào không sai lệch sẽ tự
     * động được tính sản lượng". Tự DUYỆT mọi cặp đã báo (cả hai bên PENDING) mà:
     * <ul>
     *   <li>ghép CHẮC CHẮN ({@link #pairGroup} không đánh dấu mơ hồ) — cùng ngày/ca/xe/máy xúc;</li>
     *   <li>KHỚP nội dung ({@link #isMatched}: Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải).</li>
     * </ul>
     * Cặp lệch, mơ hồ, chỉ có 1 bên, hoặc đang chờ sửa thì KHÔNG đụng tới — ở lại Đối chiếu để xử lý. Không kiểm tra
     * phạm vi đơn vị: đây là việc của hệ thống, không phải thao tác của một người dùng.
     *
     * @return các ngày có cặp vừa được duyệt (để tính lại sản lượng tháng chứa chúng)
     */
    @Transactional
    public Set<LocalDate> autoApproveMatched() {
        // Nhóm gộp bị phá (một chuyến bị sửa/xoá/thay) → tách nhóm, các chuyến về PENDING; ngày đó cần tính lại sản lượng
        Set<LocalDate> approvedDates = new TreeSet<>(dissolveBrokenMergeGroups());
        Set<LocalDate> dates = new TreeSet<>(transportReportTripRepository.findDistinctPendingReportDates());
        dates.retainAll(new HashSet<>(excavationReportTripRepository.findDistinctPendingReportDates()));
        for (LocalDate date : dates) {
            // chuyến thuộc nhóm gộp không tham gia tự ghép/tự duyệt
            List<TransportReportTrip> tTrips = transportReportTripRepository.findForReconciliation(date, date, null, null)
                    .stream().filter(t -> t.getMergeGroup() == null).toList();
            List<ExcavationReportTrip> eTrips = excavationReportTripRepository.findForReconciliation(date, date, null, null)
                    .stream().filter(e -> e.getMergeGroup() == null).toList();
            Map<String, List<TransportReportTrip>> tByKey = new LinkedHashMap<>();
            tTrips.forEach(t -> tByKey.computeIfAbsent(buildTransportKey(t), k -> new ArrayList<>()).add(t));
            Map<String, List<ExcavationReportTrip>> eByKey = new LinkedHashMap<>();
            eTrips.forEach(e -> eByKey.computeIfAbsent(buildExcavationKey(e), k -> new ArrayList<>()).add(e));

            for (Map.Entry<String, List<TransportReportTrip>> entry : tByKey.entrySet()) {
                List<ExcavationReportTrip> eGroup = eByKey.getOrDefault(entry.getKey(), List.of());
                if (eGroup.isEmpty()) continue;
                for (PairResult pair : pairGroup(entry.getValue(), eGroup)) {
                    if (approveIfMatched(pair)) approvedDates.add(date);
                }
                // còn lại: khớp TỔNG chuyến theo loại hàng (vd VT 2 + 4 + 3 = KT 9) → tự duyệt luôn (2026-12-05)
                if (approveMatchedTotals(entry.getValue(), eGroup)) approvedDates.add(date);
            }
        }
        return approvedDates;
    }

    // ================= GỘP CHUYẾN DO NGƯỜI DÙNG (2026-12-04) =================
    //
    // Chủ dự án: "nên cho nút tick gộp chuyến, ví dụ như bên vận tải báo rời 9 chuyến, còn khai thác báo tổng 9 chuyến";
    // "chỉ cho phép gộp chuyến với các dòng có tổng chuyến bằng nhau, các trường khác cũng phải để khớp hoặc mở ra cho user
    // phải nhập khớp, ví dụ 1 bên 2 3 1 bên là 5"; "người dùng tự gộp chuyến chứ không được gộp tự động".
    // Nhóm gộp = các chuyến Vận tải + Khai thác cùng Ngày/Ca/Số xe/Máy xúc, 4 ô (Loại hàng, Roda, Nơi nhận tải, Tầng nhận
    // tải) giống nhau, TỔNG số chuyến hai bên bằng nhau → cả nhóm DUYỆT (vào Báo chuyến + tính sản lượng). Bảng quyết định
    // đối chiếu là 1–1 (khoá duy nhất cả hai phía) nên nhóm ghi bằng mã trên từng chuyến, không qua ReconciliationDecision.
    // Một chuyến trong nhóm bị sửa/xoá làm nhóm hết hợp lệ → tự tách (xem {@link #dissolveBrokenMergeGroups}).

    /** Cặp hiển thị cho các chuyến ĐÃ GỘP trong một khoá: theo từng nhóm, chuyến thứ i bên này cạnh chuyến thứ i bên kia. */
    private List<PairResult> mergedPairs(List<TransportReportTrip> tGroup, List<ExcavationReportTrip> eGroup) {
        Map<String, List<TransportReportTrip>> tBy = new LinkedHashMap<>();
        tGroup.stream().filter(t -> t.getMergeGroup() != null)
                .forEach(t -> tBy.computeIfAbsent(t.getMergeGroup(), k -> new ArrayList<>()).add(t));
        Map<String, List<ExcavationReportTrip>> eBy = new LinkedHashMap<>();
        eGroup.stream().filter(e -> e.getMergeGroup() != null)
                .forEach(e -> eBy.computeIfAbsent(e.getMergeGroup(), k -> new ArrayList<>()).add(e));
        Set<String> groups = new LinkedHashSet<>(tBy.keySet());
        groups.addAll(eBy.keySet());
        List<PairResult> out = new ArrayList<>();
        for (String g : groups) {
            List<TransportReportTrip> ts = tBy.getOrDefault(g, List.of());
            List<ExcavationReportTrip> es = eBy.getOrDefault(g, List.of());
            for (int i = 0; i < Math.max(ts.size(), es.size()); i++) {
                out.add(new PairResult(i < ts.size() ? ts.get(i) : null, i < es.size() ? es.get(i) : null, false));
            }
        }
        return out;
    }

    /**
     * Lý do KHÔNG gộp được (null = gộp được): cùng Ngày/Ca/Số xe/Máy xúc, mỗi bên ít nhất 1 chuyến, chưa thuộc nhóm nào,
     * chưa duyệt / không chờ sửa (khi {@code forNewGroup}), 4 ô giống nhau, tổng số chuyến bằng nhau.
     */
    String mergeProblem(List<TransportReportTrip> ts, List<ExcavationReportTrip> es, boolean forNewGroup) {
        if (ts.isEmpty() || es.isEmpty()) {
            return "Cần chọn chuyến của CẢ HAI bên (Vận tải và Khai thác) để gộp.";
        }
        Set<String> keys = new LinkedHashSet<>();
        ts.forEach(t -> keys.add(buildTransportKey(t)));
        es.forEach(e -> keys.add(buildExcavationKey(e)));
        if (keys.size() > 1) {
            return "Chỉ gộp được các chuyến cùng Ngày, Ca, Số xe và Máy xúc.";
        }
        if (forNewGroup) {
            if (ts.stream().anyMatch(t -> t.getMergeGroup() != null) || es.stream().anyMatch(e -> e.getMergeGroup() != null)) {
                return "Có chuyến đã thuộc một nhóm gộp khác — bỏ gộp nhóm đó trước.";
            }
            if (ts.stream().anyMatch(t -> t.getStatus() != ApprovalStatus.PENDING)
                    || es.stream().anyMatch(e -> e.getStatus() != ApprovalStatus.PENDING)) {
                return "Có chuyến đã khớp/đã duyệt hoặc đang chờ sửa — chỉ gộp các chuyến đang lệch.";
            }
        }
        TransportReportTrip t0 = ts.get(0);
        ExcavationReportTrip e0 = es.get(0);
        for (TransportReportTrip t : ts) {
            if (!fieldsMatch(t, e0)) return "Các trường chưa khớp (Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải) — xe "
                    + t.getTransportReport().getVehicle().getCode() + ". Sửa cho khớp rồi gộp lại.";
        }
        for (ExcavationReportTrip e : es) {
            if (!fieldsMatch(t0, e)) return "Các trường chưa khớp (Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải) — xe "
                    + e.getVehicle().getCode() + ". Sửa cho khớp rồi gộp lại.";
        }
        int vt = ts.stream().mapToInt(t -> t.getTripCount() == null ? 0 : t.getTripCount()).sum();
        int kt = es.stream().mapToInt(e -> e.getTripCount() == null ? 0 : e.getTripCount()).sum();
        if (vt != kt) {
            return "Tổng số chuyến chưa bằng nhau: Vận tải " + vt + ", Khai thác " + kt + ".";
        }
        return null;
    }

    /** Gộp các chuyến người dùng chọn — đủ điều kiện thì cả nhóm DUYỆT; không thì báo đúng lý do. Trả mã nhóm. */
    @Transactional
    public String mergeTrips(List<Long> transportTripIds, List<Long> excavationTripIds) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user != null && !user.hasPermission("transport-reports", "u") && !user.hasPermission("excavation-reports", "u")) {
            throw new ForbiddenException("Bạn không có quyền gộp chuyến (cần quyền Sửa ở Nhập liệu Vận tải hoặc Khai thác).");
        }
        List<TransportReportTrip> ts = transportReportTripRepository.findAllById(
                transportTripIds == null ? List.of() : new LinkedHashSet<>(transportTripIds));
        List<ExcavationReportTrip> es = excavationReportTripRepository.findAllById(
                excavationTripIds == null ? List.of() : new LinkedHashSet<>(excavationTripIds));
        if (transportTripIds != null && ts.size() != new HashSet<>(transportTripIds).size()
                || excavationTripIds != null && es.size() != new HashSet<>(excavationTripIds).size()) {
            throw new ResourceNotFoundException("Có chuyến không còn tồn tại — tải lại trang.");
        }
        String problem = mergeProblem(ts, es, true);
        if (problem != null) throw new BadRequestException(problem);
        Set<String> mine = myVehicleShiftKeys(ts, es);
        for (TransportReportTrip t : ts) {
            if (!canSeeRow(t, null, mine)) throw new ForbiddenException("Không có quyền với chuyến Vận tải của đơn vị khác");
        }
        for (ExcavationReportTrip e : es) {
            if (!canSeeRow(null, e, mine)) throw new ForbiddenException("Không có quyền với chuyến Khai thác của đơn vị khác");
        }
        LocalDate date = ts.get(0).getTransportReport().getReportDate();
        if (editLockService != null) editLockService.assertEditable(date);

        String group = UUID.randomUUID().toString();
        ts.forEach(t -> {
            t.setMergeGroup(group);
            t.setStatus(ApprovalStatus.APPROVED);
        });
        es.forEach(e -> {
            e.setMergeGroup(group);
            e.setStatus(ApprovalStatus.APPROVED);
        });
        transportReportTripRepository.saveAll(ts);
        excavationReportTripRepository.saveAll(es);
        reconciliationEventPublisher.publishApproved(Set.of(date));
        reconciliationEventPublisher.publishChanged();
        return group;
    }

    /** Bỏ gộp: các chuyến của nhóm về PENDING (đối chiếu lại từng chuyến như trước). */
    @Transactional
    public void unmergeTrips(String group) {
        AppUserDetails user = SecurityUtils.currentUser();
        if (user != null && !user.hasPermission("transport-reports", "u") && !user.hasPermission("excavation-reports", "u")) {
            throw new ForbiddenException("Bạn không có quyền bỏ gộp chuyến (cần quyền Sửa ở Nhập liệu Vận tải hoặc Khai thác).");
        }
        List<TransportReportTrip> ts = transportReportTripRepository.findByMergeGroup(group);
        List<ExcavationReportTrip> es = excavationReportTripRepository.findByMergeGroup(group);
        if (ts.isEmpty() && es.isEmpty()) throw new ResourceNotFoundException("Không tìm thấy nhóm gộp — tải lại trang.");
        Set<LocalDate> dates = new TreeSet<>();
        ts.forEach(t -> dates.add(t.getTransportReport().getReportDate()));
        es.forEach(e -> dates.add(e.getExcavationReport().getReportDate()));
        if (editLockService != null) dates.forEach(editLockService::assertEditable);
        releaseGroup(ts, es);
        reconciliationEventPublisher.publishApproved(dates);
        reconciliationEventPublisher.publishChanged();
    }

    private void releaseGroup(List<TransportReportTrip> ts, List<ExcavationReportTrip> es) {
        ts.forEach(t -> {
            t.setMergeGroup(null);
            if (t.getStatus() == ApprovalStatus.APPROVED) t.setStatus(ApprovalStatus.PENDING);
        });
        es.forEach(e -> {
            e.setMergeGroup(null);
            if (e.getStatus() == ApprovalStatus.APPROVED) e.setStatus(ApprovalStatus.PENDING);
        });
        transportReportTripRepository.saveAll(ts);
        excavationReportTripRepository.saveAll(es);
    }

    /**
     * Nhóm gộp KHÔNG còn hợp lệ (chuyến bị sửa lệch, bị xoá, phiếu bị thay chuyến, chuyến về chờ sửa…) → tách nhóm, các
     * chuyến về PENDING để đối chiếu lại. Chạy đầu mỗi lượt {@link #autoApproveMatched} (sau MỌI thay đổi). Trả các ngày bị
     * ảnh hưởng (tính lại sản lượng).
     */
    Set<LocalDate> dissolveBrokenMergeGroups() {
        Map<String, List<TransportReportTrip>> tBy = new LinkedHashMap<>();
        transportReportTripRepository.findByMergeGroupIsNotNull()
                .forEach(t -> tBy.computeIfAbsent(t.getMergeGroup(), k -> new ArrayList<>()).add(t));
        Map<String, List<ExcavationReportTrip>> eBy = new LinkedHashMap<>();
        excavationReportTripRepository.findByMergeGroupIsNotNull()
                .forEach(e -> eBy.computeIfAbsent(e.getMergeGroup(), k -> new ArrayList<>()).add(e));
        Set<String> groups = new LinkedHashSet<>(tBy.keySet());
        groups.addAll(eBy.keySet());
        Set<LocalDate> dates = new TreeSet<>();
        for (String g : groups) {
            List<TransportReportTrip> ts = tBy.getOrDefault(g, List.of());
            List<ExcavationReportTrip> es = eBy.getOrDefault(g, List.of());
            boolean allApproved = ts.stream().allMatch(t -> t.getStatus() == ApprovalStatus.APPROVED)
                    && es.stream().allMatch(e -> e.getStatus() == ApprovalStatus.APPROVED);
            if (allApproved && mergeProblem(ts, es, false) == null) continue;
            ts.forEach(t -> dates.add(t.getTransportReport().getReportDate()));
            es.forEach(e -> dates.add(e.getExcavationReport().getReportDate()));
            releaseGroup(ts, es);
        }
        return dates;
    }

    /** Duyệt 1 cặp nếu đủ điều kiện tự duyệt — xem {@link #autoApproveMatched}. */
    private boolean approveIfMatched(PairResult pair) {
        TransportReportTrip tt = pair.transport();
        ExcavationReportTrip et = pair.excavation();
        if (tt == null || et == null || pair.ambiguous() || !isMatched(tt, et)) return false;
        if (tt.getStatus() != ApprovalStatus.PENDING || et.getStatus() != ApprovalStatus.PENDING) return false;

        ReconciliationDecision byT = reconciliationDecisionRepository.findByTransportReportTrip_Id(tt.getId()).orElse(null);
        ReconciliationDecision byE = reconciliationDecisionRepository.findByExcavationReportTrip_Id(et.getId()).orElse(null);
        if (byT != null && byE != null && !Objects.equals(byT.getId(), byE.getId())) {
            // Hai chuyến đang gắn với HAI quyết định khác nhau (ghép cũ khác) — không tự gộp, để người xem ở Đối chiếu.
            return false;
        }
        ReconciliationDecision decision = byT != null ? byT : byE != null ? byE : new ReconciliationDecision();
        decision.setTransportReportTrip(tt);
        decision.setExcavationReportTrip(et);
        decision.setStatus(ApprovalStatus.APPROVED);
        decision.setNote(AUTO_APPROVE_NOTE);
        decision.setManual(false);
        reconciliationDecisionRepository.save(decision);

        tt.setStatus(ApprovalStatus.APPROVED);
        et.setStatus(ApprovalStatus.APPROVED);
        transportReportTripRepository.save(tt);
        excavationReportTripRepository.save(et);
        return true;
    }

    private ReconciliationDataHistory snapshotTransport(
            ReconciliationDecision decision, TransportReportTrip trip, String note) {
        ReconciliationDataHistory h = new ReconciliationDataHistory();
        h.setReconciliationDecision(decision);
        h.setSide(ReconciliationSide.TRANSPORT);
        h.setTripId(trip.getId());
        h.setCargoTypeName(trip.getCargoType().getName());
        h.setTripCount(trip.getTripCount());
        h.setLoadLevelType(trip.getLoadLevel().getType());
        h.setLoadLevelCustomValue(trip.getLoadLevel().getCustomValue());
        User vtEmp = trip.getTransportReport().getEmployee();
        h.setEmployeeSalaryCode(vtEmp != null ? vtEmp.getSalaryCode() : null);
        h.setEmployeeFullName(vtEmp != null ? vtEmp.getFullName() : null);
        h.setNote(note);
        return h;
    }

    private ReconciliationDataHistory snapshotExcavation(
            ReconciliationDecision decision, ExcavationReportTrip trip, String note) {
        ReconciliationDataHistory h = new ReconciliationDataHistory();
        h.setReconciliationDecision(decision);
        h.setSide(ReconciliationSide.EXCAVATION);
        h.setTripId(trip.getId());
        h.setCargoTypeName(trip.getCargoType().getName());
        h.setTripCount(trip.getTripCount());
        h.setLoadLevelType(trip.getLoadLevel().getType());
        h.setLoadLevelCustomValue(trip.getLoadLevel().getCustomValue());
        User exEmp = trip.getExcavationReport().getEmployee(); // 2026-11-30: phiếu Khai thác mới có thể không có Số thẻ lương
        h.setEmployeeSalaryCode(exEmp != null ? exEmp.getSalaryCode() : null);
        h.setEmployeeFullName(exEmp != null ? exEmp.getFullName() : null);
        h.setNote(note);
        return h;
    }

    private ReconciliationDecision buildDecision(
            ReconciliationDecisionRequest request,
            Map<Long, TransportReportTrip> transportTripById,
            Map<Long, ExcavationReportTrip> excavationTripById,
            Map<Long, ReconciliationDecision> existingByTransportTripId,
            Map<Long, ReconciliationDecision> existingByExcavationTripId) {

        if (request.getTransportReportTripId() == null && request.getExcavationReportTripId() == null) {
            throw new BadRequestException("Cần ít nhất 1 trong 2: chuyến Vận tải hoặc chuyến Khai thác");
        }

        ReconciliationDecision decision = null;
        if (request.getTransportReportTripId() != null) {
            decision = existingByTransportTripId.get(request.getTransportReportTripId());
        }
        if (decision == null && request.getExcavationReportTripId() != null) {
            decision = existingByExcavationTripId.get(request.getExcavationReportTripId());
        }
        if (decision == null) {
            decision = new ReconciliationDecision();
        }

        // Xác minh phạm vi đơn vị TRƯỚC khi gán vào decision (Quality Gate
        // lượt 3 của Codex, 2026-09-10): trước đây saveDecisions() hoàn toàn
        // không kiểm tra — tài khoản scoped nhưng có quyền CHỨC NĂNG duyệt
        // ("reconciliation:a") gửi thẳng trip id của đơn vị khác vẫn duyệt/
        // yêu cầu sửa được. Ném ở ĐÂY (trong buildDecision, được gọi trong
        // try/catch của vòng lặp saveDecisions) để lỗi được gom vào cùng cơ
        // chế "1 phần tử bulk sai -> gom lỗi -> KHÔNG lưu gì hết" đã có sẵn
        // (toSave chỉ được saveAll SAU KHI toàn bộ vòng lặp không lỗi) —
        // đúng yêu cầu rollback toàn transaction khi bulk có phần tử sai.
        TransportReportTrip transportTrip = null;
        ExcavationReportTrip excavationTrip = null;

        if (request.getTransportReportTripId() != null) {
            transportTrip = transportTripById.get(request.getTransportReportTripId());
            if (transportTrip == null) {
                throw new ResourceNotFoundException("Không tìm thấy chuyến Vận tải: " + request.getTransportReportTripId());
            }
            assertTransportTripAccess(transportTrip);
            decision.setTransportReportTrip(transportTrip);
        }
        if (request.getExcavationReportTripId() != null) {
            excavationTrip = excavationTripById.get(request.getExcavationReportTripId());
            if (excavationTrip == null) {
                throw new ResourceNotFoundException("Không tìm thấy chuyến Khai thác: " + request.getExcavationReportTripId());
            }
            assertExcavationTripAccess(excavationTrip);
            decision.setExcavationReportTrip(excavationTrip);
        }

        // APPROVED một phía là không hợp lệ (Quality Gate lượt 7 của Codex,
        // 2026-09-16) — lỗ hổng thật: request chỉ gửi transportReportTripId
        // (không kèm excavationReportTripId) vẫn duyệt được TransportReportTrip
        // RIÊNG LẺ, không hề xác minh chuyến Khai thác ghép cặp có tồn tại hay
        // đã khớp hay chưa. ProductionCalculationService trước đây CHỈ đọc
        // TransportReportTrip.status == APPROVED để đưa vào tính sản lượng —
        // đưa lọt được 1 chuyến chưa đối chiếu đầy đủ vào báo cáo, trái yêu
        // cầu nghiệp vụ "cả hai bên cùng duyệt". APPROVED bắt buộc phải là
        // quyết định cho CẢ MỘT CẶP xác định (đủ 2 id, rồi đi qua assertValidPair
        // ngay dưới đây — cùng khoá, khớp nội dung, mutual-unique). Yêu cầu
        // sửa (REVISION_REQUESTED) thì NGƯỢC LẠI vẫn PHẢI cho phép gửi 1 phía
        // — đúng luồng nghiệp vụ "đỏ/vàng/trắng" đã có (yêu cầu bên nào sửa
        // thì chỉ nhắm đúng bên đó, xem updateTrips/resubmitTrips).
        if (request.getStatus() == ApprovalStatus.APPROVED && (transportTrip == null || excavationTrip == null)) {
            throw new BadRequestException(
                    "Không thể duyệt (APPROVED) một phía — cần gửi ĐỦ CẢ HAI id (Vận tải và Khai thác) của "
                            + "một cặp xác định. Muốn yêu cầu sửa riêng 1 bên, dùng trạng thái REVISION_REQUESTED.");
        }

        // Từ chối duyệt/yêu cầu sửa một CẶP không xác định rõ ràng (Quality
        // Gate lượt 4 của Codex, 2026-09-15) — trước đây `pairingAmbiguous`
        // chỉ có ở response cho FE hiển thị, backend vẫn chấp nhận duyệt bất
        // kỳ cặp id nào gửi lên dù pairing đó không có căn cứ (ví dụ FE bị
        // qua mặt, hoặc gọi API trực tiếp). CHỈ áp dụng khi request gửi CẢ
        // HAI id (đang thao tác trên 1 CẶP) — request chỉ 1 phía không giả
        // định gì về pairing nên không cần kiểm tra này.
        if (transportTrip != null && excavationTrip != null) {
            assertValidPair(transportTrip, excavationTrip, request.getStatus());
        }

        decision.setStatus(request.getStatus());
        decision.setNote(request.getNote());

        return decision;
    }

    /**
     * Xác minh cặp {@code (tt, et)} gửi lên trong 1 {@code ReconciliationDecisionRequest}
     * là 1 cặp HỢP LỆ để thao tác — gộp 3 điều kiện độc lập, đều là lỗ hổng
     * thật được Codex tìm ra qua các lượt Quality Gate liên tiếp:
     *
     * <ol>
     *   <li><b>CÙNG khoá ghép</b> (Thời gian/Ca/Máy xúc/Số xe) — kiểm tra
     *       NGAY ĐẦU, trước mọi truy vấn khác. <b>Lỗ hổng thật lượt 6 của
     *       Codex:</b> bản trước (lượt 5) khi nhóm của {@code tt} chỉ có 1
     *       ứng viên mỗi phía ({@code sameKeyTransport.size()<=1 &&
     *       sameKeyExcavation.size()<=1}) thì return ngay coi là "không mơ
     *       hồ" — nhưng KHÔNG hề kiểm tra bản thân {@code et} GỬI LÊN có
     *       cùng khoá với {@code tt} hay không! Client hoàn toàn có thể gửi
     *       2 id của 2 chuyến chả liên quan gì nhau (khác ngày/ca/xe/máy
     *       xúc) — nếu nhóm của mỗi bên riêng lẻ không có cạnh tranh, hàm cũ
     *       vẫn coi là "chắc chắn" và cho ghép/duyệt. Không kiểm tra khoá
     *       trước tiên thì các bước "đếm ứng viên cùng khoá" phía dưới hoàn
     *       toàn vô nghĩa — chúng được TÍNH TỪ khoá của {@code tt}, không hề
     *       đụng đến {@code et} nếu {@code et} lạc khoá.</li>
     *   <li><b>Khớp DUY NHẤT CẢ HAI CHIỀU</b> (mutual-unique-match, xem
     *       {@link #pairGroup}) — chỉ áp dụng khi CÙNG khoá và có cạnh
     *       tranh (nhiều hơn 1 ứng viên 1 trong 2 phía).</li>
     *   <li><b>Nội dung phải khớp {@link #isMatched} mới được DUYỆT</b>
     *       (chỉ áp dụng khi {@code status == APPROVED}) — <b>lỗ hổng thật
     *       khác lượt 6:</b> FE khoá nút "Duyệt" khi {@code isMatched=false}
     *       ({@code canApprove}, xem {@code reconciliationColumns.tsx}) —
     *       nhưng backend CHƯA TỪNG ép lại quy tắc này, chỉ kiểm tra pairing
     *       có xác định hay không, không kiểm tra NỘI DUNG có khớp không.
     *       Gọi API trực tiếp vẫn duyệt được 1 cặp cùng khoá nhưng lệch số
     *       liệu — hợp đồng FE/BE không nhất quán. {@code REVISION_REQUESTED}
     *       (yêu cầu sửa) KHÔNG bị chặn dù lệch nội dung — đó CHÍNH LÀ mục
     *       đích của đối chiếu: phát hiện lệch rồi yêu cầu sửa, không thể tự
     *       mâu thuẫn với quy trình nghiệp vụ.</li>
     * </ol>
     */
    private void assertValidPair(TransportReportTrip tt, ExcavationReportTrip et, ApprovalStatus status) {
        String key = buildTransportKey(tt);
        if (!key.equals(buildExcavationKey(et))) {
            throw new BadRequestException(
                    "Chuyến Vận tải #" + tt.getId() + " và chuyến Khai thác #" + et.getId()
                            + " không cùng khoá ghép (Thời gian/Ca/Máy xúc/Số xe khác nhau) — không phải một cặp hợp lệ.");
        }

        LocalDate date = tt.getTransportReport().getReportDate();
        List<TransportReportTrip> sameKeyTransport = transportReportTripRepository
                .findForReconciliation(date, date, null, null).stream()
                .filter(c -> buildTransportKey(c).equals(key))
                .toList();
        List<ExcavationReportTrip> sameKeyExcavation = excavationReportTripRepository
                .findForReconciliation(date, date, null, null).stream()
                .filter(c -> buildExcavationKey(c).equals(key))
                .toList();
        if (!(sameKeyTransport.size() <= 1 && sameKeyExcavation.size() <= 1)) {
            long excavationMatchesForTt = sameKeyExcavation.stream().filter(c -> isMatched(tt, c)).count();
            long transportMatchesForEt = sameKeyTransport.stream().filter(c -> isMatched(c, et)).count();
            boolean confident = isMatched(tt, et) && excavationMatchesForTt == 1 && transportMatchesForEt == 1;
            if (!confident) {
                throw new BadRequestException(
                        "Cặp chuyến Vận tải #" + tt.getId() + " - Khai thác #" + et.getId()
                                + " không xác định rõ ràng (nhiều chuyến cùng khoá ngày/ca/xe/máy xúc ở ít nhất 1 phía, "
                                + "không khớp DUY NHẤT cả hai chiều) — cần làm rõ dữ liệu trước khi duyệt/yêu cầu sửa cặp này.");
            }
        }

        if (status == ApprovalStatus.APPROVED && !isMatched(tt, et)) {
            throw new BadRequestException(
                    "Không thể duyệt cặp chuyến Vận tải #" + tt.getId() + " - Khai thác #" + et.getId()
                            + " vì dữ liệu 2 bên CHƯA khớp (Loại hàng/Số chuyến/Roda) — "
                            + "cần yêu cầu sửa và thống nhất trước khi duyệt.");
        }
    }

    // ================= LƯU (sửa dữ liệu chuyến Vận tải/Khai thác, KHÔNG đổi trạng thái duyệt) =================

    public void updateTrips(List<ReconciliationTripUpdateRequest> requests) {
        updateTrips(requests, false);
    }

    /** ownerOnly: chỉ người nhập chuyến (hoặc ADMIN) được sửa — dùng cho bút Chỉnh sửa ở Đối chiếu Vận tải ↔ Sàng tuyển. */
    @Transactional
    public void updateTrips(List<ReconciliationTripUpdateRequest> requests, boolean ownerOnly) {
        if (requests.isEmpty()) {
            return;
        }

        List<Long> transportTripIds = requests.stream()
                .map(ReconciliationTripUpdateRequest::getTransportReportTripId)
                .filter(Objects::nonNull).distinct().toList();

        List<Long> excavationTripIds = requests.stream()
                .map(ReconciliationTripUpdateRequest::getExcavationReportTripId)
                .filter(Objects::nonNull).distinct().toList();

        List<Long> cargoTypeIds = requests.stream()
                .map(ReconciliationTripUpdateRequest::getCargoTypeId)
                .filter(Objects::nonNull).distinct().toList();

        List<Long> employeeIds = requests.stream()
                .map(ReconciliationTripUpdateRequest::getEmployeeId)
                .filter(Objects::nonNull).distinct().toList();

        Map<Long, TransportReportTrip> transportTripById = transportReportTripRepository.findAllById(transportTripIds)
                .stream().collect(Collectors.toMap(TransportReportTrip::getId, t -> t));

        Map<Long, ExcavationReportTrip> excavationTripById = excavationReportTripRepository.findAllById(excavationTripIds)
                .stream().collect(Collectors.toMap(ExcavationReportTrip::getId, t -> t));

        Map<Long, CargoType> cargoTypeById = cargoTypeRepository.findAllById(cargoTypeIds)
                .stream().collect(Collectors.toMap(CargoType::getId, c -> c));

        Map<Long, User> employeeById = userRepository.findAllById(employeeIds)
                .stream().collect(Collectors.toMap(User::getId, u -> u));

        if (ownerOnly && tripOwnership != null) {
            List<User> creators = new ArrayList<>();
            transportTripById.values().forEach(t -> creators.add(t.getCreatedBy()));
            excavationTripById.values().forEach(t -> creators.add(t.getCreatedBy()));
            tripOwnership.assertCanModifyAll(creators, "sửa");
        }

        // Cache report theo key "reportDate|shiftId|...|employeeId" — tránh tạo trùng report mới
        // khi nhiều chuyến trong cùng batch cùng được chuyển tới cùng 1 report đích chưa tồn tại.
        Map<String, TransportReport> transportReportCache = new HashMap<>();
        Map<String, ExcavationReport> excavationReportCache = new HashMap<>();

        Set<TransportReport> transportReportsTouched = new LinkedHashSet<>();
        Set<ExcavationReport> excavationReportsTouched = new LinkedHashSet<>();

        List<String> errors = new ArrayList<>();

        for (int i = 0; i < requests.size(); i++) {
            ReconciliationTripUpdateRequest req = requests.get(i);
            try {
                applyTripUpdate(req, transportTripById, excavationTripById, cargoTypeById, employeeById,
                        transportReportCache, excavationReportCache,
                        transportReportsTouched, excavationReportsTouched);
            } catch (Exception e) {
                errors.add("Mục thứ " + (i + 1) + ": " + e.getMessage());
            }
        }

        if (!errors.isEmpty()) {
            throw new BadRequestException(String.join("; ", errors));
        }

        // Report nào rỗng (hết chuyến sau khi bị chuyển đi) -> xóa; còn lại -> lưu
        List<TransportReport> transportToSave = new ArrayList<>();
        List<TransportReport> transportToDelete = new ArrayList<>();
        for (TransportReport r : transportReportsTouched) {
            if (r.getTrips().isEmpty()) {
                transportToDelete.add(r);
            } else {
                transportToSave.add(r);
            }
        }

        List<ExcavationReport> excavationToSave = new ArrayList<>();
        List<ExcavationReport> excavationToDelete = new ArrayList<>();
        for (ExcavationReport r : excavationReportsTouched) {
            if (r.getTrips().isEmpty()) {
                excavationToDelete.add(r);
            } else {
                excavationToSave.add(r);
            }
        }

        if (!transportToSave.isEmpty()) transportReportRepository.saveAll(transportToSave);
        if (!excavationToSave.isEmpty()) excavationReportRepository.saveAll(excavationToSave);
        // Xóa report rỗng SAU khi đã save report đích — đảm bảo trip đã có "nhà mới" trước khi report cũ bị xóa
        if (!transportToDelete.isEmpty()) transportReportRepository.deleteAll(transportToDelete);
        if (!excavationToDelete.isEmpty()) excavationReportRepository.deleteAll(excavationToDelete);
        reconciliationEventPublisher.publishChanged();
    }

    private void applyTripUpdate(
            ReconciliationTripUpdateRequest req,
            Map<Long, TransportReportTrip> transportTripById,
            Map<Long, ExcavationReportTrip> excavationTripById,
            Map<Long, CargoType> cargoTypeById,
            Map<Long, User> employeeById,
            Map<String, TransportReport> transportReportCache,
            Map<String, ExcavationReport> excavationReportCache,
            Set<TransportReport> transportReportsTouched,
            Set<ExcavationReport> excavationReportsTouched) {

        boolean hasTransport = req.getTransportReportTripId() != null;
        boolean hasExcavation = req.getExcavationReportTripId() != null;

        if (hasTransport == hasExcavation) {
            throw new BadRequestException("Cần đúng 1 trong 2: chuyến Vận tải HOẶC chuyến Khai thác");
        }

        if (hasTransport) {
            TransportReportTrip trip = transportTripById.get(req.getTransportReportTripId());
            if (trip == null) {
                throw new ResourceNotFoundException("Không tìm thấy chuyến Vận tải: " + req.getTransportReportTripId());
            }
            assertTransportTripAccess(trip);
            assertSideEditPermission("transport-reports", "Vận tải");

            // 2026-11-30 (chủ dự án: "cho phép user chỉnh sửa" + khoá sổ hằng tháng): thay chốt 2026-09-09 "đã duyệt thì
            // không được sửa" — tháng đã khoá sổ thì chặn; chuyến đã khớp vẫn sửa được, cặp được MỞ LẠI để so lại.
            if (editLockService != null) editLockService.assertEditable(trip.getTransportReport().getReportDate());
            if (trip.getStatus() == ApprovalStatus.APPROVED) {
                reconciliationDecisionRepository.findByTransportReportTrip_Id(trip.getId()).ifPresentOrElse(d -> {
                    d.setStatus(ApprovalStatus.PENDING);
                    reconciliationDecisionRepository.save(d);
                    reopenPair(d);
                }, () -> {
                    // duyệt theo khớp tổng mà chuyến không gắn quyết định → mở lại cả nhóm (2026-12-05)
                    LocalDate day = trip.getTransportReport().getReportDate();
                    reopenGroup(day, buildTransportKey(trip));
                    reconciliationEventPublisher.publishApproved(Set.of(day));
                });
            }

            if (req.getCargoTypeId() != null) {
                CargoType cargoType = cargoTypeById.get(req.getCargoTypeId());
                if (cargoType == null) {
                    throw new ResourceNotFoundException("Loại hàng không tồn tại: " + req.getCargoTypeId());
                }
                trip.setCargoType(cargoType);
                trip.setCargoGroup(cargoType.getCargoGroup());
            }
            if (req.getTripCount() != null) {
                trip.setTripCount(req.getTripCount());
            }
            if (req.getLoadLevelType() != null) {
                applyLoadLevel(trip.getLoadLevel(), req.getLoadLevelType(), req.getLoadLevelCustomValue());
            }
            // 2026-12-04 — cột Chỉnh sửa: Nơi nhận tải (Vỉa/Kho) + Tầng nhận tải (số), nhóm tầng tính lại như ở Nhập liệu
            if (req.getReceivingPointId() != null) {
                trip.setLoadingPoint(requireReceivingPoint(req.getReceivingPointId()));
            }
            if (req.getReceivingFloor() != null) {
                Integer floor = parseFloorInt(req.getReceivingFloor());
                trip.setReceivingFloor(floor);
                if (floorGroupCalculator != null) trip.setReceivingFloorGroup(floorGroupCalculator.calculate(trip.getExcavationArea(), floor));
            }
            // 2026-12-12 — sửa từ bảng Thống kê sản lượng: các trường riêng của chuyến Vận tải
            if (req.getUnloadingPointId() != null) trip.setUnloadingPoint(requireUnloadingPoint(req.getUnloadingPointId()));
            if (req.getUnloadingFloor() != null) trip.setUnloadingFloor(blankToNull(req.getUnloadingFloor()));
            if (req.getExcavatorId() != null) trip.setExcavator(requireDevice(req.getExcavatorId(), "Máy xúc"));
            if (req.getRainyDay() != null) trip.setRainyDay(req.getRainyDay());
            if (req.getSupplementaryVehicle() != null) trip.setSupplementaryVehicle(req.getSupplementaryVehicle());
            if (req.getWeighedWeightTon() != null) trip.setWeighedWeightTon(req.getWeighedWeightTon());
            if (req.getProvisionalModel() != null) trip.setProvisionalModel(req.getProvisionalModel());
            if (req.getProvisionalDensity() != null) trip.setProvisionalDensity(req.getProvisionalDensity());
            if (req.getCtnbDeviationCoefficient() != null) trip.setCtnbDeviationCoefficient(req.getCtnbDeviationCoefficient());
            if (req.getDeductionAmount() != null) trip.setDeductionAmount(req.getDeductionAmount());
            if (req.getWasteRockTon() != null) trip.setWasteRockTon(req.getWasteRockTon());

            // Sửa dữ liệu ngay ở màn Đối chiếu (nút "Lưu") trước đây KHÔNG đụng
            // status — nếu bên này đang REVISION_REQUESTED (đỏ nhạt), sửa xong
            // vẫn không tự "gửi lại" được. Đưa về PENDING + đồng bộ decision,
            // đúng luồng gửi lại như mọi đường sửa dữ liệu khác. Chốt 2026-09-08.
            trip.setStatus(ApprovalStatus.PENDING);
            syncTripStatusToPending(trip.getId(), true);

            TransportReport oldReport = trip.getTransportReport();
            transportReportsTouched.add(oldReport);

            boolean employeeChanged = req.getEmployeeId() != null && (oldReport.getEmployee() == null || !req.getEmployeeId().equals(oldReport.getEmployee().getId())); // 2026-12-20: phiếu có thể chưa có thẻ lương
            // 2026-12-12 — đổi Số xe từ bảng thống kê: xe thuộc PHIẾU nên chuyến chuyển sang phiếu của xe mới (như Nhập liệu)
            boolean vehicleChanged = req.getVehicleId() != null && !req.getVehicleId().equals(oldReport.getVehicle().getId());
            if (employeeChanged || vehicleChanged) {
                User newEmployee = employeeChanged ? employeeById.get(req.getEmployeeId()) : oldReport.getEmployee();
                if (newEmployee == null && employeeChanged) {
                    throw new ResourceNotFoundException("Nhân viên không tồn tại: " + req.getEmployeeId());
                }
                Device newVehicle = vehicleChanged ? requireDevice(req.getVehicleId(), "Số xe") : oldReport.getVehicle();

                String key = oldReport.getReportDate() + "|" + oldReport.getShift().getId() + "|" + newVehicle.getId() + "|" + (newEmployee == null ? "-" : newEmployee.getId());
                TransportReport targetReport = transportReportCache.computeIfAbsent(key, k ->
                        (newEmployee == null
                                ? transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeIsNull(oldReport.getReportDate(), oldReport.getShift().getId(), newVehicle.getId())
                                : transportReportRepository.findByReportDateAndShiftIdAndVehicleIdAndEmployeeId(oldReport.getReportDate(), oldReport.getShift().getId(), newVehicle.getId(), newEmployee.getId()))
                                .orElseGet(() -> {
                                    TransportReport newReport = new TransportReport();
                                    newReport.setReportDate(oldReport.getReportDate());
                                    newReport.setShift(oldReport.getShift());
                                    newReport.setVehicle(newVehicle);
                                    newReport.setEmployee(newEmployee);
                                    newReport.setFuelBeginning(oldReport.getFuelBeginning());
                                    newReport.setFuelEnding(oldReport.getFuelEnding());
                                    newReport.setFuelReceived(oldReport.getFuelReceived());
                                    newReport.recalculateFuelUsed();
                                    return newReport;
                                }));

                // Chuyển chuyến sang report đích
                oldReport.getTrips().remove(trip);
                trip.setTransportReport(targetReport);
                targetReport.getTrips().add(trip);

                transportReportsTouched.add(targetReport);
            }

        } else {
            ExcavationReportTrip trip = excavationTripById.get(req.getExcavationReportTripId());
            if (trip == null) {
                throw new ResourceNotFoundException("Không tìm thấy chuyến Khai thác: " + req.getExcavationReportTripId());
            }
            assertExcavationTripAccess(trip);
            assertSideEditPermission("excavation-reports", "Khai thác");

            // Xem chú thích ở nhánh Vận tải phía trên — cùng lý do.
            if (editLockService != null) editLockService.assertEditable(trip.getExcavationReport().getReportDate());
            if (trip.getStatus() == ApprovalStatus.APPROVED) {
                reconciliationDecisionRepository.findByExcavationReportTrip_Id(trip.getId()).ifPresentOrElse(d -> {
                    d.setStatus(ApprovalStatus.PENDING);
                    reconciliationDecisionRepository.save(d);
                    reopenPair(d);
                }, () -> {
                    // duyệt theo khớp tổng mà chuyến không gắn quyết định → mở lại cả nhóm (2026-12-05)
                    LocalDate day = trip.getExcavationReport().getReportDate();
                    reopenGroup(day, buildExcavationKey(trip));
                    reconciliationEventPublisher.publishApproved(Set.of(day));
                });
            }

            if (req.getCargoTypeId() != null) {
                CargoType cargoType = cargoTypeById.get(req.getCargoTypeId());
                if (cargoType == null) {
                    throw new ResourceNotFoundException("Loại hàng không tồn tại: " + req.getCargoTypeId());
                }
                trip.setCargoType(cargoType);
                trip.setCargoGroup(cargoType.getCargoGroup());
            }
            if (req.getTripCount() != null) {
                trip.setTripCount(req.getTripCount());
            }
            if (req.getLoadLevelType() != null) {
                applyLoadLevel(trip.getLoadLevel(), req.getLoadLevelType(), req.getLoadLevelCustomValue());
            }
            // 2026-12-04 — cột Chỉnh sửa: Nơi nhận tải (Vỉa xúc) của chuyến; Tầng nhận tải = TẦNG XÚC ở header báo cáo máy xúc
            // (áp cho mọi chuyến của máy xúc trong ca đó — đúng nơi dữ liệu này được nhập)
            if (req.getReceivingPointId() != null) {
                trip.setReceivingPoint(requireReceivingPoint(req.getReceivingPointId()));
            }
            if (req.getReceivingFloor() != null) {
                trip.getExcavationReport().setExcavationFloor(blankToNull(req.getReceivingFloor()));
            }
            // 2026-12-12 — sửa từ bảng Thống kê sản lượng: trường chuyến Khai thác cũng có
            if (req.getUnloadingPointId() != null) trip.setUnloadingPoint(requireUnloadingPoint(req.getUnloadingPointId()));
            if (req.getDeductionAmount() != null) trip.setDeductionAmount(req.getDeductionAmount());
            if (req.getVehicleId() != null) trip.setVehicle(requireDevice(req.getVehicleId(), "Số xe"));

            // Xem chú thích ở nhánh Vận tải phía trên — cùng lý do.
            trip.setStatus(ApprovalStatus.PENDING);
            syncTripStatusToPending(trip.getId(), false);

            ExcavationReport oldReport = trip.getExcavationReport();
            excavationReportsTouched.add(oldReport);

            boolean employeeChanged = req.getEmployeeId() != null && (oldReport.getEmployee() == null || !req.getEmployeeId().equals(oldReport.getEmployee().getId()));
            // 2026-12-12 — đổi Máy xúc từ bảng thống kê: máy xúc thuộc PHIẾU Khai thác nên chuyến chuyển sang phiếu của máy mới
            boolean excavatorChanged = req.getExcavatorId() != null && !req.getExcavatorId().equals(oldReport.getExcavatorDevice().getId());
            if (employeeChanged || excavatorChanged) {
                User newEmployee = employeeChanged ? employeeById.get(req.getEmployeeId()) : oldReport.getEmployee();
                if (employeeChanged && newEmployee == null) {
                    throw new ResourceNotFoundException("Nhân viên không tồn tại: " + req.getEmployeeId());
                }
                Device newExcavator = excavatorChanged ? requireDevice(req.getExcavatorId(), "Máy xúc") : oldReport.getExcavatorDevice();
                Long newEmployeeId = newEmployee == null ? null : newEmployee.getId();

                String key = oldReport.getReportDate() + "|" + oldReport.getShift().getId() + "|"
                        + newExcavator.getId() + "|" + newEmployeeId;
                ExcavationReport targetReport = excavationReportCache.computeIfAbsent(key, k ->
                        (newEmployeeId == null ? java.util.Optional.<ExcavationReport>empty() : excavationReportRepository
                                .findByReportDateAndShiftIdAndExcavatorDeviceIdAndEmployeeId(
                                        oldReport.getReportDate(), oldReport.getShift().getId(),
                                        newExcavator.getId(), newEmployeeId))
                                .orElseGet(() -> {
                                    ExcavationReport newReport = new ExcavationReport();
                                    newReport.setReportDate(oldReport.getReportDate());
                                    newReport.setShift(oldReport.getShift());
                                    newReport.setExcavatorDevice(newExcavator);
                                    newReport.setExcavationFloor(oldReport.getExcavationFloor());
                                    newReport.setReceivingLocation(oldReport.getReceivingLocation());
                                    newReport.setEmployee(newEmployee);
                                    newReport.setFuelBeginning(oldReport.getFuelBeginning());
                                    newReport.setFuelEnding(oldReport.getFuelEnding());
                                    newReport.setFuelReceived(oldReport.getFuelReceived());
                                    newReport.recalculateFuelUsed();
                                    return newReport;
                                }));

                oldReport.getTrips().remove(trip);
                trip.setExcavationReport(targetReport);
                targetReport.getTrips().add(trip);

                excavationReportsTouched.add(targetReport);
            }
        }
    }

    private void applyLoadLevel(LoadLevel loadLevel, LoadLevelType type, String customValue) {
        loadLevel.setType(type);
        if (type == LoadLevelType.OTHER) {
            if (customValue == null || !customValue.matches("^\\d+/\\d+$")) {
                throw new BadRequestException("Mức tải 'Khác' cần giá trị dạng x/y, ví dụ 1/2");
            }
            loadLevel.setCustomValue(customValue);
        } else {
            loadLevel.setCustomValue(LoadLevel.customValueFor(type, customValue)); // chỉ OTHER giữ x/y
        }
    }

    // ================= SYNC TRIP STATUS =================

    /**
     * Khi report trip chuyển về PENDING (do bị update), đồng bộ reconciliation decision về PENDING.
     * Gọi từ TransportReportService / ExcavationReportService sau khi trip được update.
     *
     * <p>CHỈ đưa {@code decision.status} về PENDING khi nó CHƯA phải
     * REVISION_REQUESTED — nếu đang giữa 1 chu kỳ yêu cầu sửa (decision vẫn
     * REVISION_REQUESTED trong khi CHÍNH trip này vừa được sửa xong, tức
     * người dùng vừa "gửi lại"), phải GIỮ NGUYÊN decision.status để
     * {@link #computeRowStatus} còn nhận biết "đang chờ duyệt lại" (vàng
     * nhạt) một khi CẢ 2 bên đã hết REVISION_REQUESTED. Trước đây set vô
     * điều kiện — xoá mất tín hiệu này ngay khi 1 bên vừa gửi lại, khiến
     * dòng nhảy thẳng về trắng dù bên kia còn chưa sửa. Chốt 2026-09-08.
     */
    public void syncTripStatusToPending(Long tripId, boolean isTransport) {
        ReconciliationDecision decision = null;
        if (isTransport) {
            decision = reconciliationDecisionRepository.findByTransportReportTrip_Id(tripId).orElse(null);
        } else {
            decision = reconciliationDecisionRepository.findByExcavationReportTrip_Id(tripId).orElse(null);
        }
        if (decision != null && decision.getStatus() != ApprovalStatus.REVISION_REQUESTED) {
            boolean wasApproved = decision.getStatus() == ApprovalStatus.APPROVED;
            decision.setStatus(ApprovalStatus.PENDING);
            reconciliationDecisionRepository.save(decision);
            if (wasApproved) {
                reopenPair(decision);
            }
        }
    }

    /**
     * 2026-11-30 (chủ dự án: "cho phép user chỉnh sửa"): sửa/xoá 1 chuyến của cặp ĐÃ KHỚP → MỞ LẠI cả cặp (bên còn lại
     * cũng về PENDING, để hệ thống so lại và tự duyệt lại nếu vẫn khớp — {@link #autoApproveMatched} chỉ duyệt cặp cả hai
     * bên PENDING) và phát tính lại sản lượng các tháng liên quan (chuyến vừa sửa rời khỏi sản lượng cho tới khi khớp lại).
     */
    public void reopenPair(ReconciliationDecision decision) {
        if (decision == null) return;
        Set<LocalDate> dates = new LinkedHashSet<>();
        TransportReportTrip tt = decision.getTransportReportTrip();
        ExcavationReportTrip et = decision.getExcavationReportTrip();
        if (tt != null) {
            dates.add(tt.getTransportReport().getReportDate());
            if (tt.getStatus() == ApprovalStatus.APPROVED) {
                tt.setStatus(ApprovalStatus.PENDING);
                transportReportTripRepository.save(tt);
            }
        }
        if (et != null) {
            dates.add(et.getExcavationReport().getReportDate());
            if (et.getStatus() == ApprovalStatus.APPROVED) {
                et.setStatus(ApprovalStatus.PENDING);
                excavationReportTripRepository.save(et);
            }
        }
        // 2026-12-05 (chủ dự án: "cho phép chỉnh sửa đã chuyến đã khớp số"): quyết định MANUAL = duyệt theo KHỚP TỔNG cả nhóm
        // (vd VT 2+4+3 = KT 9) → sửa một chuyến thì MỞ LẠI mọi chuyến đã duyệt cùng Ngày/Ca/Số xe/Máy xúc, để lượt tự duyệt so
        // lại CẢ NHÓM (còn khớp tổng thì duyệt lại, lệch thì về "chưa khớp") — không để các chuyến còn lại vẫn tính sản lượng.
        if (decision.isManual() && (tt != null || et != null)) {
            String key = tt != null ? buildTransportKey(tt) : buildExcavationKey(et);
            LocalDate date = tt != null ? tt.getTransportReport().getReportDate() : et.getExcavationReport().getReportDate();
            reopenGroup(date, key);
        }
        reconciliationEventPublisher.publishApproved(dates);
    }

    /** Đưa MỌI chuyến đã duyệt (không thuộc nhóm gộp) cùng khoá Ngày/Ca/Số xe/Máy xúc về PENDING để so lại cả nhóm (2026-12-05). */
    void reopenGroup(LocalDate date, String key) {
        for (TransportReportTrip t : transportReportTripRepository.findForReconciliation(date, date, null, null)) {
            if (t.getStatus() == ApprovalStatus.APPROVED && t.getMergeGroup() == null && key.equals(buildTransportKey(t))) {
                t.setStatus(ApprovalStatus.PENDING);
                transportReportTripRepository.save(t);
            }
        }
        for (ExcavationReportTrip e : excavationReportTripRepository.findForReconciliation(date, date, null, null)) {
            if (e.getStatus() == ApprovalStatus.APPROVED && e.getMergeGroup() == null && key.equals(buildExcavationKey(e))) {
                e.setStatus(ApprovalStatus.PENDING);
                excavationReportTripRepository.save(e);
            }
        }
    }

    // ================= GỬI LẠI (đúng theo từng bên đang chờ sửa) =================

    /**
     * Đưa từng bên có mặt trong request về PENDING NẾU bên đó thật sự đang
     * REVISION_REQUESTED — dùng cho nút "Gửi lại" ở màn Đối chiếu. KHÔNG đụng
     * decision.status trực tiếp (khác {@link #saveDecisions}, vốn dùng cho
     * hành động của thống kê viên) — tái dùng đúng
     * {@link #syncTripStatusToPending} để mọi đường "gửi lại" (nút này, và
     * sửa dữ liệu qua nhập liệu bình thường) đi qua đúng 1 điểm chốt.
     */
    @Transactional
    public void resubmitTrips(ReconciliationResubmitRequest request) {
        if (request.getTransportReportTripId() == null && request.getExcavationReportTripId() == null) {
            throw new BadRequestException("Cần ít nhất 1 trong 2: chuyến Vận tải hoặc chuyến Khai thác");
        }
        if (request.getTransportReportTripId() != null) {
            TransportReportTrip trip = transportReportTripRepository.findById(request.getTransportReportTripId())
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Không tìm thấy chuyến Vận tải: " + request.getTransportReportTripId()));
            assertTransportTripAccess(trip);
            if (trip.getStatus() == ApprovalStatus.REVISION_REQUESTED) {
                trip.setStatus(ApprovalStatus.PENDING);
                transportReportTripRepository.save(trip);
                syncTripStatusToPending(trip.getId(), true);
            }
        }
        if (request.getExcavationReportTripId() != null) {
            ExcavationReportTrip trip = excavationReportTripRepository.findById(request.getExcavationReportTripId())
                    .orElseThrow(() -> new ResourceNotFoundException(
                            "Không tìm thấy chuyến Khai thác: " + request.getExcavationReportTripId()));
            assertExcavationTripAccess(trip);
            if (trip.getStatus() == ApprovalStatus.REVISION_REQUESTED) {
                trip.setStatus(ApprovalStatus.PENDING);
                excavationReportTripRepository.save(trip);
                syncTripStatusToPending(trip.getId(), false);
            }
        }
        reconciliationEventPublisher.publishChanged();
    }

    // ================= LỊCH SỬ (xem qua icon "i" ở cột Sai lệch) =================

    public List<ReconciliationHistoryEntryResponse> getHistory(Long transportReportTripId, Long excavationReportTripId) {
        if (transportReportTripId == null && excavationReportTripId == null) {
            throw new BadRequestException("Cần ít nhất 1 trong 2: chuyến Vận tải hoặc chuyến Khai thác");
        }
        // Xác minh phạm vi đơn vị TRƯỚC khi trả lịch sử (Quality Gate lượt 3
        // của Codex, 2026-09-10): trước đây endpoint này truy vấn lịch sử
        // thẳng theo tripId, không load trip để kiểm tra — người có quyền
        // CHỨC NĂNG đọc reconciliation có thể dò/đoán tripId của đơn vị khác
        // để xem snapshot dữ liệu (tên NV, số thẻ lương, loại hàng...) của
        // đơn vị đó.
        if (transportReportTripId != null) {
            TransportReportTrip trip = transportReportTripRepository.findById(transportReportTripId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến Vận tải: " + transportReportTripId));
            assertTransportTripAccess(trip);
        }
        if (excavationReportTripId != null) {
            ExcavationReportTrip trip = excavationReportTripRepository.findById(excavationReportTripId)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chuyến Khai thác: " + excavationReportTripId));
            assertExcavationTripAccess(trip);
        }

        List<ReconciliationDataHistory> entries = new ArrayList<>();
        if (transportReportTripId != null) {
            entries.addAll(reconciliationDataHistoryRepository
                    .findByTripIdAndSideOrderByCreatedAtDesc(transportReportTripId, ReconciliationSide.TRANSPORT));
        }
        if (excavationReportTripId != null) {
            entries.addAll(reconciliationDataHistoryRepository
                    .findByTripIdAndSideOrderByCreatedAtDesc(excavationReportTripId, ReconciliationSide.EXCAVATION));
        }
        return entries.stream()
                .sorted(Comparator.comparing(ReconciliationDataHistory::getCreatedAt, Comparator.nullsLast(Comparator.reverseOrder())))
                .map(h -> ReconciliationHistoryEntryResponse.builder()
                        .id(h.getId())
                        .side(h.getSide())
                        .cargoTypeName(h.getCargoTypeName())
                        .tripCount(h.getTripCount())
                        .loadLevelType(h.getLoadLevelType())
                        .loadLevelCustomValue(h.getLoadLevelCustomValue())
                        .employeeSalaryCode(h.getEmployeeSalaryCode())
                        .employeeFullName(h.getEmployeeFullName())
                        .note(h.getNote())
                        .createdAt(h.getCreatedAt())
                        .build())
                .toList();
    }
}
