package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ReconciliationSearchRequest;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ReconciliationRowResponse;
import com.ecotel.thong_ke_cao_son.model.*;
import com.ecotel.thong_ke_cao_son.repository.*;
import org.junit.jupiter.api.DisplayName;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;
import org.springframework.data.domain.PageRequest;
import org.springframework.data.domain.Pageable;

import java.time.LocalDate;
import java.util.ArrayList;
import java.util.List;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

/**
 * {@code ReconciliationService.search()} — ghép cặp Vận tải/Khai thác khi
 * NHIỀU chuyến cùng khoá (ngày+ca+xe+máy xúc). Quality Gate lượt 2 của Codex
 * (2026-09-10): thuật toán ghép dùng {@code Deque.poll()} theo đúng THỨ TỰ
 * repository trả về — trước đây {@code TransportReportTripRepository
 * .findForReconciliation} KHÔNG có {@code ORDER BY} nên Postgres không đảm
 * bảo thứ tự ổn định giữa các lần gọi, khiến "ai ghép với ai" không xác định
 * khi nhiều chuyến trùng khoá. Đã sửa bằng cách thêm {@code ORDER BY
 * r.reportDate, t.id} (khớp {@code ExcavationReportTripRepository}).
 *
 * <p>Test này mock repository trả về danh sách ĐÃ SẮP XẾP (đúng như sau khi
 * sửa) và xác nhận việc ghép cặp bám đúng thứ tự đó — chuyến Vận tải id=1
 * LUÔN ghép với chuyến Khai thác id=1 (không phải id=2), id=2 ghép id=2 —
 * khoá lại hợp đồng "đầu vào có thứ tự -> ghép cặp xác định" mà tính đúng
 * đắn của thuật toán {@code poll()} phụ thuộc vào.
 *
 * <p>Chạy thuần Mockito — repository/DB thật không có trong CI (project rule
 * mục 3), nên phần "Postgres có thật sự ORDER BY đúng không" phải verify
 * sống qua preview (đã làm), không phải qua unit test.
 */
@ExtendWith(MockitoExtension.class)
class ReconciliationServicePairingTest {

    @Mock private TransportReportTripRepository transportReportTripRepository;
    @Mock private ExcavationReportTripRepository excavationReportTripRepository;
    @Mock private ReconciliationDecisionRepository reconciliationDecisionRepository;
    @Mock private ReconciliationDataHistoryRepository reconciliationDataHistoryRepository;
    @Mock private CargoTypeRepository cargoTypeRepository;
    @Mock private UserRepository userRepository;
    @Mock private TransportReportRepository transportReportRepository;
    @Mock private ExcavationReportRepository excavationReportRepository;
    @Mock private ReconciliationEventPublisher reconciliationEventPublisher;

    private ReconciliationService newService() {
        return new ReconciliationService(transportReportTripRepository, excavationReportTripRepository,
                reconciliationDecisionRepository, reconciliationDataHistoryRepository, cargoTypeRepository,
                userRepository, transportReportRepository, excavationReportRepository, reconciliationEventPublisher);
    }

    private static Shift shift(long id) {
        Shift s = new Shift();
        s.setId(id);
        s.setName(1);
        return s;
    }

    private static Device device(long id, String code) {
        Device d = new Device();
        d.setId(id);
        d.setCode(code);
        d.setName(code);
        return d;
    }

    private static User employee(long id) {
        User u = new User();
        u.setId(id);
        u.setSalaryCode("NV" + id);
        u.setFullName("Nhân viên " + id);
        return u;
    }

    private static CargoType cargoType(long id) {
        CargoType c = new CargoType();
        c.setId(id);
        c.setName("Đất");
        return c;
    }

    /** Cùng khoá (ngày+ca+xe+máy xúc) cho MỌI trip — mục đích của test là buộc chúng cạnh tranh ghép cặp. */
    private static TransportReportTrip transportTrip(long id, LocalDate date, Shift shift, Device vehicle,
                                                       Device excavator, User emp) {
        return transportTrip(id, id, date, shift, vehicle, excavator, emp);
    }

    /** Như trên, nhưng cho phép tách rời id của trip khỏi id của CargoType — dùng để mô phỏng "khớp theo NỘI DUNG, không phải theo id". */
    private static TransportReportTrip transportTrip(long id, long cargoTypeId, LocalDate date, Shift shift,
                                                       Device vehicle, Device excavator, User emp) {
        TransportReport report = new TransportReport();
        report.setReportDate(date);
        report.setShift(shift);
        report.setVehicle(vehicle);
        report.setEmployee(emp);

        TransportReportTrip trip = new TransportReportTrip();
        trip.setId(id);
        trip.setTransportReport(report);
        trip.setExcavationArea(new ExcavationArea());
        trip.setExcavator(excavator);
        trip.setLoadingPoint(new ReceivingPoint());
        trip.setUnloadingPoint(new UnloadingPoint());
        trip.setCargoType(cargoType(cargoTypeId));
        trip.setTripCount(1);
        trip.setRainyDay(false);
        trip.setSupplementaryVehicle(false);
        return trip;
    }

    private static ExcavationReportTrip excavationTrip(long id, LocalDate date, Shift shift, Device vehicle,
                                                         Device excavator, User emp) {
        return excavationTrip(id, id, date, shift, vehicle, excavator, emp);
    }

    private static ExcavationReportTrip excavationTrip(long id, long cargoTypeId, LocalDate date, Shift shift,
                                                         Device vehicle, Device excavator, User emp) {
        ExcavationReport report = new ExcavationReport();
        report.setReportDate(date);
        report.setShift(shift);
        report.setExcavatorDevice(excavator);
        report.setEmployee(emp);

        ExcavationReportTrip trip = new ExcavationReportTrip();
        trip.setId(id);
        trip.setExcavationReport(report);
        trip.setVehicle(vehicle);
        trip.setCargoType(cargoType(cargoTypeId));
        trip.setTripCount(1);
        return trip;
    }

    /** Stub chung: decision/history rỗng cho mọi id trong danh sách — dùng lại ở nhiều test. */
    private void stubEmptyDecisionsAndHistory(List<Long> transportIds, List<Long> excavationIds) {
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(transportIds)).thenReturn(List.of());
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(excavationIds)).thenReturn(List.of());
        when(reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                com.ecotel.thong_ke_cao_son.enums.ReconciliationSide.TRANSPORT, transportIds)).thenReturn(List.of());
        when(reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                com.ecotel.thong_ke_cao_son.enums.ReconciliationSide.EXCAVATION, excavationIds)).thenReturn(List.of());
    }

    @Test
    @DisplayName("3 chuyến Vận tải + 3 chuyến Khai thác CÙNG khoá, đầu vào đã sắp xếp -> ghép đúng theo thứ tự (id 1-1, 2-2, 3-3)")
    void pairsDeterministicallyByRepositoryOrderWhenMultipleTripsShareTheSameKey() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);

        // Đầu vào ĐÃ sắp xếp theo id tăng dần — đúng những gì ORDER BY r.reportDate, t.id
        // giờ đảm bảo ở tầng repository (không test được thật ở đây, xem javadoc lớp).
        List<TransportReportTrip> transportTrips = List.of(
                transportTrip(1L, date, shift, vehicle, excavator, emp),
                transportTrip(2L, date, shift, vehicle, excavator, emp),
                transportTrip(3L, date, shift, vehicle, excavator, emp));
        List<ExcavationReportTrip> excavationTrips = List.of(
                excavationTrip(1L, date, shift, vehicle, excavator, emp),
                excavationTrip(2L, date, shift, vehicle, excavator, emp),
                excavationTrip(3L, date, shift, vehicle, excavator, emp));

        when(transportReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(transportTrips);
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(excavationTrips);
        when(reconciliationDecisionRepository.findByTransportReportTrip_IdIn(List.of(1L, 2L, 3L)))
                .thenReturn(List.of());
        when(reconciliationDecisionRepository.findByExcavationReportTrip_IdIn(List.of(1L, 2L, 3L)))
                .thenReturn(List.of());
        when(reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                com.ecotel.thong_ke_cao_son.enums.ReconciliationSide.TRANSPORT, List.of(1L, 2L, 3L)))
                .thenReturn(List.of());
        when(reconciliationDataHistoryRepository.findDistinctTripIdBySideAndTripIdIn(
                com.ecotel.thong_ke_cao_son.enums.ReconciliationSide.EXCAVATION, List.of(1L, 2L, 3L)))
                .thenReturn(List.of());

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);

        Pageable pageable = PageRequest.of(0, 20);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, pageable);

        List<Long> transportIdsInOrder = new ArrayList<>();
        List<Long> excavationIdsInOrder = new ArrayList<>();
        for (ReconciliationRowResponse row : result.getContent()) {
            transportIdsInOrder.add(row.getTransportReportTripId());
            excavationIdsInOrder.add(row.getExcavationReportTripId());
        }

        assertThat(transportIdsInOrder).containsExactly(1L, 2L, 3L);
        // Đúng hợp đồng poll() theo thứ tự chèn: chuyến Vận tải id=N ghép ĐÚNG
        // chuyến Khai thác id=N khi cả hai repository trả về theo cùng thứ tự
        // tăng dần (ORDER BY r.reportDate, t.id ở cả hai phía).
        assertThat(excavationIdsInOrder).containsExactly(1L, 2L, 3L);
    }

    @Test
    @DisplayName("2 bên nhập CÙNG khoá theo THỨ TỰ KHÁC NHAU (id không tương ứng) -> vẫn ghép ĐÚNG theo nội dung (cargoType), không theo id (Quality Gate lượt 3)")
    void pairsByContentEvenWhenTwoSidesInsertInDifferentOrder() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);

        // Vận tải nhập "chuyến cargoType=5" (id transport=1) RỒI "chuyến
        // cargoType=7" (id transport=2). Khai thác nhập NGƯỢC LẠI: "chuyến
        // cargoType=7" trước (id excavation=1), "chuyến cargoType=5" sau (id
        // excavation=2) — ĐÚNG kịch bản thật Codex nêu: 2 sequence ID độc
        // lập, không có quan hệ thứ tự. Ghép theo id/insertion-order (thuật
        // toán CŨ) sẽ ghép NHẦM (transport id=1 với excavation id=1, dù
        // cargoType lệch 5 vs 7) — ghép theo NỘI DUNG (thuật toán MỚI) phải
        // ra đúng transport(cargoType=5)-excavation(cargoType=5).
        TransportReportTrip transport1 = transportTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        TransportReportTrip transport2 = transportTrip(2L, 7L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation1 = excavationTrip(1L, 7L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation2 = excavationTrip(2L, 5L, date, shift, vehicle, excavator, emp);

        List<Long> transportIds = List.of(1L, 2L);
        List<Long> excavationIds = List.of(1L, 2L);
        when(transportReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(transport1, transport2));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(excavation1, excavation2));
        stubEmptyDecisionsAndHistory(transportIds, excavationIds);

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, PageRequest.of(0, 20));

        var byTransportId = result.getContent().stream()
                .collect(java.util.stream.Collectors.toMap(ReconciliationRowResponse::getTransportReportTripId, r -> r));

        assertThat(byTransportId.get(1L).getExcavationReportTripId()).as("transport(cargoType=5) phải ghép excavation(cargoType=5) = id 2, KHÔNG phải id 1").isEqualTo(2L);
        assertThat(byTransportId.get(2L).getExcavationReportTripId()).as("transport(cargoType=7) phải ghép excavation(cargoType=7) = id 1, KHÔNG phải id 2").isEqualTo(1L);
        assertThat(byTransportId.get(1L).getPairingAmbiguous()).as("ghép được CHÍNH XÁC theo nội dung -> KHÔNG mơ hồ").isFalse();
        assertThat(byTransportId.get(2L).getPairingAmbiguous()).isFalse();
    }

    @Test
    @DisplayName("Ghép phần còn lại theo Loại hàng giống nhau trước (không theo thứ tự nhập) — hai bên ghi ngược thứ tự vẫn nằm cùng hàng")
    void leftoversPairBySameCargoFirst_notByEntryOrder() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);
        // Số chuyến khác nhau ở mọi cặp → không cặp nào khớp đủ; Vận tải [hàng 5, hàng 9], Khai thác ghi NGƯỢC [hàng 9, hàng 5]
        TransportReportTrip t1 = transportTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        TransportReportTrip t2 = transportTrip(2L, 9L, date, shift, vehicle, excavator, emp);
        t1.setTripCount(2);
        t2.setTripCount(3);
        ExcavationReportTrip e1 = excavationTrip(1L, 9L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip e2 = excavationTrip(2L, 5L, date, shift, vehicle, excavator, emp);
        e1.setTripCount(4);
        e2.setTripCount(5);

        when(transportReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(t1, t2));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(e1, e2));
        stubEmptyDecisionsAndHistory(List.of(1L, 2L), List.of(1L, 2L));

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, PageRequest.of(0, 20));

        assertThat(result.getContent()).hasSize(2);
        for (ReconciliationRowResponse row : result.getContent()) {
            assertThat(row.getExcavationReportTripId()).as("hàng 5 (Vận tải 1) ↔ hàng 5 (Khai thác 2), hàng 9 ↔ hàng 9")
                    .isEqualTo(row.getTransportReportTripId() == 1L ? 2L : 1L);
        }
    }

    @Test
    @DisplayName("Nhiều ứng viên cùng khoá, KHÔNG cái nào khớp nội dung -> ambiguity THẬT, vẫn trả đủ dòng nhưng đánh dấu pairingAmbiguous")
    void flagsGenuineAmbiguityWhenNoCandidateMatchesByContent() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);

        // 2 chuyến Vận tải CÙNG cargoType=5 (không phân biệt được với nhau
        // theo nội dung), 2 chuyến Khai thác CÙNG cargoType=9 (khác hẳn cả
        // hai bên Vận tải) — không có ứng viên nào isMatched với transport
        // nào cả => ambiguity thật sự theo đúng định nghĩa, không phải lỗi.
        TransportReportTrip transport1 = transportTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        TransportReportTrip transport2 = transportTrip(2L, 5L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation1 = excavationTrip(1L, 9L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation2 = excavationTrip(2L, 9L, date, shift, vehicle, excavator, emp);

        List<Long> transportIds = List.of(1L, 2L);
        List<Long> excavationIds = List.of(1L, 2L);
        when(transportReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(transport1, transport2));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(excavation1, excavation2));
        stubEmptyDecisionsAndHistory(transportIds, excavationIds);

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, PageRequest.of(0, 20));

        assertThat(result.getContent()).hasSize(2);
        assertThat(result.getContent()).as("vẫn phải ghép đủ — không được để trống dòng dù mơ hồ")
                .allMatch(row -> row.getExcavationReportTripId() != null);
        assertThat(result.getContent()).as("cả 2 dòng đều phải đánh dấu mơ hồ — không có tín hiệu nội dung nào phân biệt được")
                .allMatch(row -> Boolean.TRUE.equals(row.getPairingAmbiguous()));
    }

    @Test
    @DisplayName("2 ứng viên Khai thác CÙNG khớp nội dung với 1 chuyến Vận tải -> ambiguous (Quality Gate lượt 4 — lỗi thật ở bản trước: chỉ dừng ở ứng viên khớp ĐẦU TIÊN)")
    void flagsAmbiguityWhenMultipleCandidatesAllMatchByContent() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);

        // 1 chuyến Vận tải, 2 chuyến Khai thác CÙNG khoá VÀ CÙNG khớp đủ 4
        // trường isMatched (cargoType/tripCount/loadLevel/employee) với
        // chuyến Vận tải đó — không có căn cứ nào để chọn excavation1 thay
        // vì excavation2 (hay ngược lại), dù cả hai đều "khớp". Bản trước
        // (lượt 3) chỉ duyệt tới ứng viên khớp ĐẦU TIÊN rồi dừng, không kiểm
        // tra còn ứng viên nào khác cũng khớp — chọn excavation1, đánh dấu
        // SAI thành ambiguous=false dù không có bằng chứng đó là đúng cặp.
        TransportReportTrip transport1 = transportTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation1 = excavationTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation2 = excavationTrip(2L, 5L, date, shift, vehicle, excavator, emp);

        List<Long> transportIds = List.of(1L);
        List<Long> excavationIds = List.of(1L, 2L);
        when(transportReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(transport1));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(excavation1, excavation2));
        stubEmptyDecisionsAndHistory(transportIds, excavationIds);

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, PageRequest.of(0, 20));

        // Ghép 1 chuyến Vận tải -> tối đa 1 dòng có transportReportTripId=1;
        // chuyến Khai thác còn lại (không được chọn) rơi vào dòng riêng
        // (nhánh "remaining" trong search()).
        ReconciliationRowResponse transportRow = result.getContent().stream()
                .filter(r -> Long.valueOf(1L).equals(r.getTransportReportTripId()))
                .findFirst().orElseThrow();

        assertThat(transportRow.getExcavationReportTripId()).as("vẫn phải ghép 1 trong 2, không để trống")
                .isIn(1L, 2L);
        assertThat(transportRow.getPairingAmbiguous())
                .as("2 ứng viên cùng khớp -> không có căn cứ chọn 1 trong 2 -> PHẢI ambiguous=true")
                .isTrue();
    }

    @Test
    @DisplayName("2 chuyến Vận tải CÙNG khoá VÀ cùng khớp nội dung, chỉ 1 chuyến Khai thác phù hợp -> ambiguous (Quality Gate lượt 5 — chiều NGƯỢC LẠI, lỗi thật ở bản trước: chỉ xử lý 1 chiều Vận tải -> Khai thác)")
    void flagsAmbiguityWhenMultipleTransportsCompeteForOneExcavation() {
        LocalDate date = LocalDate.of(2026, 9, 10);
        Shift shift = shift(1L);
        Device vehicle = device(10L, "468");
        Device excavator = device(20L, "P17");
        User emp = employee(1L);

        // Đúng kịch bản Codex nêu: 2 chuyến Vận tải CÙNG khoá + CÙNG nội
        // dung (không phân biệt được với nhau), chỉ 1 chuyến Khai thác phù
        // hợp. Bản trước (chỉ xử lý chiều Vận tải -> Khai thác) ghép chuyến
        // Vận tải XỬ LÝ TRƯỚC (thứ tự lặp bất kỳ) với chuyến Khai thác đó
        // rồi đánh dấu ambiguous=false — SAI, vì chuyến Vận tải còn lại
        // cũng khớp y hệt, không có căn cứ chọn chuyến nào.
        TransportReportTrip transport1 = transportTrip(1L, 5L, date, shift, vehicle, excavator, emp);
        TransportReportTrip transport2 = transportTrip(2L, 5L, date, shift, vehicle, excavator, emp);
        ExcavationReportTrip excavation1 = excavationTrip(1L, 5L, date, shift, vehicle, excavator, emp);

        List<Long> transportIds = List.of(1L, 2L);
        List<Long> excavationIds = List.of(1L);
        when(transportReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(transport1, transport2));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null))
                .thenReturn(List.of(excavation1));
        stubEmptyDecisionsAndHistory(transportIds, excavationIds);

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        PageResponse<ReconciliationRowResponse> result = newService().search(request, PageRequest.of(0, 20));

        // 1 trong 2 chuyến Vận tải ghép được với excavation1 (ambiguous),
        // chuyến còn lại rơi vào dòng riêng (không còn ứng viên Khai thác).
        ReconciliationRowResponse pairedRow = result.getContent().stream()
                .filter(r -> r.getExcavationReportTripId() != null)
                .findFirst().orElseThrow();

        assertThat(pairedRow.getTransportReportTripId()).as("vẫn phải ghép 1 trong 2, không để trống")
                .isIn(1L, 2L);
        assertThat(pairedRow.getPairingAmbiguous())
                .as("2 chuyến Vận tải cùng cạnh tranh 1 chuyến Khai thác -> không có căn cứ chọn chuyến nào -> PHẢI ambiguous=true")
                .isTrue();
        assertThat(result.getContent()).hasSize(2);
    }

    @Test
    @DisplayName("vehicleSummary (2026-11-30): cộng số chuyến theo Ngày+Ca+Số xe+Máy xúc — 3+2 Vận tải = 5 Khai thác là khớp; xe chỉ có Vận tải thì lệch đủ số")
    void vehicleSummary_sumsTripsPerVehicleExcavatorShift() {
        LocalDate date = LocalDate.of(2026, 11, 5);
        Shift s1 = shift(1);
        Device v10 = device(10, "468");
        Device v11 = device(11, "469");
        Device ex = device(20, "P17");
        User emp = employee(1);
        TransportReportTrip t1 = transportTrip(1, date, s1, v10, ex, emp);
        t1.setTripCount(3);
        TransportReportTrip t2 = transportTrip(2, date, s1, v10, ex, emp);
        t2.setTripCount(2);
        TransportReportTrip t3 = transportTrip(3, date, s1, v11, ex, emp);
        t3.setTripCount(4);
        ExcavationReportTrip e1 = excavationTrip(1, date, s1, v10, ex, emp);
        e1.setTripCount(5);
        when(transportReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(t1, t2, t3));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(e1));

        ReconciliationSearchRequest req = new ReconciliationSearchRequest();
        req.setFromDate(date);
        req.setToDate(date);
        var rows = newService().vehicleSummary(req);

        assertThat(rows).hasSize(2);
        var r468 = rows.get(0);
        assertThat(r468.getVehicleCode()).isEqualTo("468");
        assertThat(r468.getTransportTrips()).isEqualTo(5);
        assertThat(r468.getExcavationTrips()).isEqualTo(5);
        assertThat(r468.getDifference()).isZero();
        assertThat(r468.isMatched()).isTrue();
        assertThat(r468.getTransportRows()).isEqualTo(2);
        var r469 = rows.get(1);
        assertThat(r469.getExcavationTrips()).isNull();
        assertThat(r469.getDifference()).isEqualTo(4);
        assertThat(r469.isMatched()).isFalse();
    }

    @Test
    @DisplayName("2026-12-04 — Khớp = 5 ô: Loại hàng, Số chuyến, Roda, Nơi nhận tải, Tầng nhận tải (Khai thác: Tầng xúc, so theo SỐ '+310' = 310)")
    void matchedNeedsReceivingPointAndFloor() {
        LocalDate date = LocalDate.of(2026, 10, 31);
        Shift shift = shift(1L);
        User emp = employee(1L);
        Device excavator = device(20L, "P12");
        ReceivingPoint via13 = new ReceivingPoint();
        via13.setId(5L);
        via13.setName("Vỉa 13/1.");
        ReceivingPoint via14 = new ReceivingPoint();
        via14.setId(6L);
        via14.setName("Vỉa 14/1.");

        // xe 108: cùng Nơi nhận tải + Tầng (310 ↔ "+310") → khớp
        Device v108 = device(10L, "108");
        TransportReportTrip t1 = transportTrip(1L, date, shift, v108, excavator, emp);
        t1.setLoadingPoint(via13);
        t1.setReceivingFloor(310);
        ExcavationReportTrip e1 = excavationTrip(1L, date, shift, v108, excavator, emp);
        e1.setReceivingPoint(via13);
        e1.getExcavationReport().setExcavationFloor("+310");
        // xe 911: lệch Nơi nhận tải → không khớp
        Device v911 = device(11L, "911");
        TransportReportTrip t2 = transportTrip(2L, date, shift, v911, excavator, emp);
        t2.setLoadingPoint(via13);
        t2.setReceivingFloor(310);
        ExcavationReportTrip e2 = excavationTrip(2L, date, shift, v911, excavator, emp);
        e2.setReceivingPoint(via14);
        e2.getExcavationReport().setExcavationFloor("310");
        // xe 912: lệch Tầng nhận tải → không khớp
        Device v912 = device(12L, "912");
        TransportReportTrip t3 = transportTrip(3L, date, shift, v912, excavator, emp);
        t3.setLoadingPoint(via13);
        t3.setReceivingFloor(295);
        ExcavationReportTrip e3 = excavationTrip(3L, date, shift, v912, excavator, emp);
        e3.setReceivingPoint(via13);
        e3.getExcavationReport().setExcavationFloor("+310");

        when(transportReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(t1, t2, t3));
        when(excavationReportTripRepository.findForReconciliation(date, date, null, null)).thenReturn(List.of(e1, e2, e3));
        stubEmptyDecisionsAndHistory(List.of(1L, 2L, 3L), List.of(1L, 2L, 3L));

        ReconciliationSearchRequest request = new ReconciliationSearchRequest();
        request.setFromDate(date);
        request.setToDate(date);
        var rows = newService().search(request, PageRequest.of(0, 20)).getContent().stream()
                .collect(java.util.stream.Collectors.toMap(ReconciliationRowResponse::getVehicleCode, r -> r));

        assertThat(rows.get("108").getMatched()).isTrue();
        assertThat(rows.get("108").getExcavationData().getReceivingPointName()).isEqualTo("Vỉa 13/1.");
        assertThat(rows.get("108").getExcavationData().getReceivingFloor()).isEqualTo("+310");
        assertThat(rows.get("108").getTransportData().getReceivingFloor()).isEqualTo("310");
        assertThat(rows.get("911").getMatched()).isFalse();
        assertThat(rows.get("912").getMatched()).isFalse();
        assertThat(ReconciliationService.normalizeFloor(" +310 ")).isEqualTo("310");
        assertThat(ReconciliationService.normalizeFloor("-150 m")).isEqualTo("-150");
        assertThat(ReconciliationService.normalizeFloor("")).isNull();
        // cột Chỉnh sửa: Tầng nhận tải Vận tải lưu SỐ nguyên
        assertThat(ReconciliationService.parseFloorInt("+310")).isEqualTo(310);
        assertThat(ReconciliationService.parseFloorInt(" ")).isNull();
        org.assertj.core.api.Assertions.assertThatThrownBy(() -> ReconciliationService.parseFloorInt("abc"))
                .isInstanceOf(com.ecotel.thong_ke_cao_son.exception.BadRequestException.class);
    }
}
