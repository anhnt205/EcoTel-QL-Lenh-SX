package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.VehicleRankPeriodRequests;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.VehicleRank;
import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankPeriodRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import com.ecotel.thong_ke_cao_son.service.production.VehicleRankTimeline;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.PageImpl;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.time.LocalDate;
import java.time.YearMonth;
import java.time.format.DateTimeFormatter;
import java.util.*;

/**
 * Danh mục HẠNG XE THEO THỜI GIAN — xem {@link VehicleRankPeriod}. Bảng nhỏ (vài trăm xe × vài khoảng) → nạp hết, lọc/phân trang trong bộ
 * nhớ như các danh mục theo tháng. Lưu xong thì TỰ TÍNH LẠI sản lượng + nhiên liệu các tháng bị ảnh hưởng (hạng xe đổi khoá ĐMNL, hệ số
 * ĐMNL theo hạng, dòng HS điều chỉnh NLĐM).
 */
@Service
@RequiredArgsConstructor
public class VehicleRankPeriodService {

    /** Tính lại tối đa ngần này tháng gần nhất của một lần lưu (khoảng nhập rất dài không kéo cả chục năm tính lại). */
    static final int MAX_RECALC_MONTHS = 36;
    private static final DateTimeFormatter VN = DateTimeFormatter.ofPattern("dd/MM/yyyy");

    private final VehicleRankPeriodRepository repository;
    private final DeviceRepository deviceRepository;
    private final VehicleRankRepository vehicleRankRepository;
    private final ReconciliationEventPublisher eventPublisher;

    /** Bộ tra hạng theo ngày cho engine / báo cáo — một truy vấn. */
    @Transactional(readOnly = true)
    public VehicleRankTimeline timeline() {
        List<Map.Entry<Long, VehicleRankTimeline.Span>> spans = repository.findAllWithRefs().stream()
                .map(p -> Map.entry(p.getDevice().getId(),
                        new VehicleRankTimeline.Span(p.getEffectiveFrom(), p.getEffectiveTo(), p.getVehicleRank())))
                .toList();
        return VehicleRankTimeline.of(spans);
    }

    /** Hạng đang hiệu lực HÔM NAY của các xe (màn Xe chỉ hiển thị); xe không có khoảng nào chứa hôm nay thì không có trong kết quả. */
    @Transactional(readOnly = true)
    public Map<Long, VehicleRank> ranksOn(Collection<Long> deviceIds, LocalDate day) {
        if (deviceIds == null || deviceIds.isEmpty()) return Map.of();
        Map<Long, VehicleRank> out = new HashMap<>();
        for (VehicleRankPeriod p : repository.findCovering(deviceIds, day)) out.put(p.getDevice().getId(), p.getVehicleRank());
        return out;
    }

    @Transactional(readOnly = true)
    public PageResponse<Map<String, Object>> getAll(String keyword, Pageable pageable) {
        String kw = keyword == null ? "" : keyword.trim().toLowerCase(Locale.ROOT);
        List<Map<String, Object>> all = repository.findAllWithRefs().stream()
                .map(VehicleRankPeriodService::toResponse)
                .filter(r -> kw.isEmpty() || r.values().stream()
                        .anyMatch(v -> v instanceof String s && s.toLowerCase(Locale.ROOT).contains(kw)))
                .toList();
        int from = (int) Math.min(pageable.getOffset(), all.size());
        int to = Math.min(from + pageable.getPageSize(), all.size());
        Page<Map<String, Object>> page = new PageImpl<>(all.subList(from, to), pageable, all.size());
        return PageResponse.from(page);
    }

    /** Lưu một lượt (Thêm mới / Sửa / Sao chép) trong một giao dịch — xem {@link VehicleRankPeriodRequests.Batch}. */
    @Transactional
    public List<Map<String, Object>> saveBatch(VehicleRankPeriodRequests.Batch b) {
        LocalDate gFrom = b.getGroupFrom();
        LocalDate gTo = b.getGroupTo();
        if (gFrom.isAfter(gTo)) throw new BadRequestException("Thời gian chung: Từ ngày phải trước hoặc bằng Đến ngày");
        if (b.getRows().isEmpty()) throw new BadRequestException("Chưa có dòng nào để lưu");

        Set<LocalDate> touched = new HashSet<>();
        // 1) xoá các dòng bị bỏ
        List<VehicleRankPeriod> removed = b.getRemoveIds().isEmpty() ? List.of() : repository.findAllById(b.getRemoveIds());
        for (VehicleRankPeriod p : removed) touched.addAll(months(p.getEffectiveFrom(), p.getEffectiveTo()));
        repository.deleteAll(removed);
        repository.flush();

        // 2) kiểm từng dòng + chồng ngày trong chính lượt này
        List<VehicleRankPeriodRequests.Row> rows = b.getRows();
        Map<Long, Device> devices = new HashMap<>();
        Map<Long, VehicleRank> ranks = new HashMap<>();
        for (int i = 0; i < rows.size(); i++) {
            VehicleRankPeriodRequests.Row r = rows.get(i);
            String at = "Dòng " + (i + 1) + ": ";
            if (r.getEffectiveFrom().isAfter(r.getEffectiveTo())) throw new BadRequestException(at + "Từ ngày phải trước hoặc bằng Đến ngày");
            if (r.getEffectiveFrom().isBefore(gFrom) || r.getEffectiveTo().isAfter(gTo)) {
                throw new BadRequestException(at + "Thời gian riêng " + range(r.getEffectiveFrom(), r.getEffectiveTo())
                        + " phải nằm trong Thời gian chung " + range(gFrom, gTo));
            }
            Device d = devices.computeIfAbsent(r.getDeviceId(), id -> deviceRepository.findById(id)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy xe với id: " + id)));
            if (d.getCategory() != null && d.getCategory().getGroup() != null && d.getCategory().getGroup() != DeviceGroup.XE) {
                throw new BadRequestException(at + "\"" + label(d) + "\" không phải xe");
            }
            ranks.computeIfAbsent(r.getVehicleRankId(), id -> vehicleRankRepository.findById(id)
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hạng xe với id: " + id)));
            for (int j = 0; j < i; j++) {
                VehicleRankPeriodRequests.Row o = rows.get(j);
                if (Objects.equals(o.getDeviceId(), r.getDeviceId()) && overlaps(o.getEffectiveFrom(), o.getEffectiveTo(), r.getEffectiveFrom(), r.getEffectiveTo())) {
                    throw new BadRequestException(at + "xe \"" + label(d) + "\" chồng ngày với dòng " + (j + 1));
                }
            }
        }
        // 3) chồng ngày với các dòng KHÁC đã lưu (lượt khác) — bỏ qua các dòng chính lượt này đang sửa
        List<Long> own = new ArrayList<>(rows.stream().map(VehicleRankPeriodRequests.Row::getId).filter(Objects::nonNull).toList());
        if (own.isEmpty()) own.add(-1L); // NOT IN () rỗng không hợp lệ
        for (int i = 0; i < rows.size(); i++) {
            VehicleRankPeriodRequests.Row r = rows.get(i);
            List<VehicleRankPeriod> clash = repository.findOverlapping(r.getDeviceId(), r.getEffectiveFrom(), r.getEffectiveTo(), own);
            if (!clash.isEmpty()) {
                VehicleRankPeriod c = clash.get(0);
                throw new BadRequestException("Dòng " + (i + 1) + ": xe \"" + label(devices.get(r.getDeviceId())) + "\" đã có hạng trong khoảng "
                        + range(c.getEffectiveFrom(), c.getEffectiveTo()) + " (Thời gian chung " + range(c.getGroupFrom(), c.getGroupTo())
                        + ") — thời gian mới " + range(r.getEffectiveFrom(), r.getEffectiveTo()) + " chồng ngày");
            }
        }

        // 4) ghi
        List<VehicleRankPeriod> saved = new ArrayList<>();
        for (VehicleRankPeriodRequests.Row r : rows) {
            VehicleRankPeriod e;
            if (r.getId() != null) {
                e = repository.findById(r.getId())
                        .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy dòng hạng xe với id: " + r.getId()));
                if (!Objects.equals(e.getDevice().getId(), r.getDeviceId()) || !Objects.equals(e.getVehicleRank().getId(), r.getVehicleRankId())
                        || !e.getEffectiveFrom().equals(r.getEffectiveFrom()) || !e.getEffectiveTo().equals(r.getEffectiveTo())) {
                    touched.addAll(months(e.getEffectiveFrom(), e.getEffectiveTo()));
                    touched.addAll(months(r.getEffectiveFrom(), r.getEffectiveTo()));
                }
            } else {
                e = new VehicleRankPeriod();
                touched.addAll(months(r.getEffectiveFrom(), r.getEffectiveTo()));
            }
            e.setGroupFrom(gFrom);
            e.setGroupTo(gTo);
            e.setDevice(devices.get(r.getDeviceId()));
            e.setVehicleRank(ranks.get(r.getVehicleRankId()));
            e.setEffectiveFrom(r.getEffectiveFrom());
            e.setEffectiveTo(r.getEffectiveTo());
            e.setNote(r.getNote() == null || r.getNote().isBlank() ? null : r.getNote().trim());
            saved.add(repository.save(e));
        }
        recalc(touched);
        return saved.stream().map(VehicleRankPeriodService::toResponse).toList();
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<VehicleRankPeriod> found = repository.findAllById(ids);
        Set<LocalDate> touched = new HashSet<>();
        for (VehicleRankPeriod p : found) touched.addAll(months(p.getEffectiveFrom(), p.getEffectiveTo()));
        repository.deleteAll(found);
        recalc(touched);
        return BulkDeleteResponse.builder().requestedCount(ids.size()).deletedCount(found.size()).build();
    }

    // ── phụ trợ ─────────────────────────────────────────────────────────────

    /** Báo tính lại các tháng bị ảnh hưởng (chạy nền sau commit — ProductionAutoRecalculateListener). */
    private void recalc(Set<LocalDate> monthStarts) {
        if (monthStarts.isEmpty()) return;
        eventPublisher.publishApproved(new TreeSet<>(monthStarts));
    }

    /** Ngày đầu các tháng của [from, to], bỏ tháng tương lai, giữ tối đa {@link #MAX_RECALC_MONTHS} tháng gần nhất. */
    static List<LocalDate> months(LocalDate from, LocalDate to) {
        YearMonth now = YearMonth.now();
        YearMonth last = YearMonth.from(to).isAfter(now) ? now : YearMonth.from(to);
        YearMonth first = YearMonth.from(from);
        if (first.isBefore(last.minusMonths(MAX_RECALC_MONTHS - 1L))) first = last.minusMonths(MAX_RECALC_MONTHS - 1L);
        List<LocalDate> out = new ArrayList<>();
        for (YearMonth m = first; !m.isAfter(last); m = m.plusMonths(1)) out.add(m.atDay(1));
        return out;
    }

    private static boolean overlaps(LocalDate aFrom, LocalDate aTo, LocalDate bFrom, LocalDate bTo) {
        return !aFrom.isAfter(bTo) && !bFrom.isAfter(aTo);
    }

    private static String range(LocalDate from, LocalDate to) {
        return VN.format(from) + " – " + VN.format(to);
    }

    /** "Số xe" như màn Xe: Số xe, trống thì mã thiết bị. */
    static String label(Device d) {
        if (d == null) return "";
        String n = d.getVehicleNumber();
        return n != null && !n.isBlank() ? n.trim() : d.getCode();
    }

    private static Map<String, Object> toResponse(VehicleRankPeriod p) {
        Map<String, Object> out = new LinkedHashMap<>();
        out.put("id", p.getId());
        out.put("groupFrom", p.getGroupFrom().toString());
        out.put("groupTo", p.getGroupTo().toString());
        out.put("deviceId", p.getDevice().getId());
        out.put("vehicleNumber", label(p.getDevice()));
        // Đơn vị quản lý + Chủng loại xe — màn Hạng xe hiện cạnh Số xe (2026-12-24, chủ dự án: "màn hạng xe đó hiển thị cả đơn vị nhé",
        // "cả chủng loại xe nữa")
        Device d = p.getDevice();
        out.put("departmentName", d.getDepartment() == null ? null : d.getDepartment().getName());
        out.put("vehicleTypeName", d.getVehicleType() == null ? null
                : d.getVehicleType().getName() != null && !d.getVehicleType().getName().isBlank() ? d.getVehicleType().getName() : d.getVehicleType().getCode());
        out.put("vehicleRankId", p.getVehicleRank().getId());
        out.put("vehicleRankCode", p.getVehicleRank().getCode());
        out.put("effectiveFrom", p.getEffectiveFrom().toString());
        out.put("effectiveTo", p.getEffectiveTo().toString());
        out.put("note", p.getNote());
        return out;
    }
}
