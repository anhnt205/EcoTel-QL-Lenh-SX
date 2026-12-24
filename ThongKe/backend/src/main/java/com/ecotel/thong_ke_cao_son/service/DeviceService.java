package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.DeviceRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.DeviceResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.enums.DeviceStatus;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.mapper.DeviceMapper;
import com.ecotel.thong_ke_cao_son.model.Device;
import com.ecotel.thong_ke_cao_son.model.DeviceType;
import com.ecotel.thong_ke_cao_son.model.ExcavatorBucket;
import com.ecotel.thong_ke_cao_son.model.ExcavatorType;
import com.ecotel.thong_ke_cao_son.repository.DepartmentRepository;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorBucketRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceModelRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceRepository;
import com.ecotel.thong_ke_cao_son.repository.DeviceTypeRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleCategoryClassRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleFuelClassRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleRankRepository;
import com.ecotel.thong_ke_cao_son.repository.VehicleTypeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

/**
 * Danh mục thiết bị (Xe / Máy): đọc + thêm/sửa/xóa tay.
 *
 * <p>Lưu ý: thiết bị đồng bộ từ QL-TAISAN ({@code TaiSanSyncService}) vẫn có thể bị đồng bộ ghi đè
 * các trường nguồn (tên, loại, công suất...) ở lần đồng bộ kế tiếp; thiết bị nhập tay không có
 * {@code externalTaiSanId} nên không bị đồng bộ đụng tới.
 */
@Service
@RequiredArgsConstructor
public class DeviceService {

    private final DeviceRepository deviceRepository;
    private final DeviceMapper deviceMapper;
    private final DeviceTypeRepository deviceTypeRepository;
    private final DeviceModelRepository deviceModelRepository;
    private final DepartmentRepository departmentRepository;
    private final VehicleFuelClassRepository fuelClassRepository;
    private final VehicleCategoryClassRepository categoryClassRepository;
    private final VehicleTypeRepository vehicleTypeRepository;
    private final com.ecotel.thong_ke_cao_son.repository.MachineTypeRepository machineTypeRepository;
    private final com.ecotel.thong_ke_cao_son.repository.ExcavatorTypeRepository excavatorTypeRepository;
    private final VehicleCategoryClassService categoryClassService;
    private final VehicleRankRepository vehicleRankRepository;
    private final ExcavatorBucketRepository bucketRepository;
    private final CatalogDeletionService catalogDeletions;
    private final org.springframework.jdbc.core.JdbcTemplate jdbc;
    /** Màn Xe chỉ HIỂN THỊ hạng xe: hạng đang hiệu lực hôm nay của danh mục Hạng xe theo thời gian (2026-12-24). */
    private final VehicleRankPeriodService vehicleRankPeriodService;

    /** Bảng DỮ LIỆU THẬT tham chiếu tới xe — còn dòng ở đây thì không được xoá xe (mất truy vết sản lượng). */
    public static final java.util.Set<String> BUSINESS_TABLES = java.util.Set.of(
            "excavation_reports", "transport_reports", "excavation_report_trips", "transport_report_trips");
    /** Bảng CẤU HÌNH riêng của xe — xoá xe thì xoá kèm (không có chuyến nào dựa vào). */
    private static final java.util.List<String[]> OWNED_CONFIG = java.util.List.of(
            new String[]{"mud_split_coefficients", "vehicle_device_id"}, new String[]{"shift_norms", "excavator_device_id"},
            new String[]{"vehicle_rank_periods", "device_id"});

    /**
     * Xoá xe: còn phiếu / chuyến thật → báo rõ bằng tiếng Việt; chỉ còn cấu hình (hệ số tách bùn, định mức ca) → xoá kèm.
     * Trước đây vi phạm khoá ngoại ở CSDL → thông báo chung chung dù hộp xác nhận ghi "không có nơi nào đang sử dụng" (2026-12-10).
     */
    private void prepareDelete(List<Device> devices) {
        for (Device d : devices) {
            List<CatalogDeletionService.Usage> real = catalogDeletions.usage("devices", d.getId()).stream()
                    .filter(u -> BUSINESS_TABLES.contains(u.table())).toList();
            if (!real.isEmpty()) {
                String where = real.stream().map(u -> u.label() + ": " + u.count()).reduce((a, b) -> a + "; " + b).orElse("");
                throw new BadRequestException("Không xóa được xe \"" + d.getCode() + "\": xe đã có dữ liệu thật (" + where
                        + "). Hãy xóa hoặc chuyển các phiếu đó sang xe khác trước.");
            }
        }
        for (Device d : devices) for (String[] t : OWNED_CONFIG) jdbc.update("delete from " + t[0] + " where " + t[1] + " = ?", d.getId());
    }

    @Transactional(readOnly = true)
    public PageResponse<DeviceResponse> getAll(String keyword, String categoryName, DeviceGroup categoryGroup, Long departmentId, Pageable pageable) {
        Page<DeviceResponse> page = deviceRepository.search(keyword, categoryName, categoryGroup, departmentId, pageable)
                .map(deviceMapper::toResponse);
        withCurrentRanks(page.getContent());
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public DeviceResponse getById(Long id) {
        DeviceResponse r = deviceMapper.toResponse(find(id));
        withCurrentRanks(List.of(r));
        return r;
    }

    /** Thay Hạng xe/máy hiển thị bằng hạng đang hiệu lực hôm nay (nếu xe có khoảng chứa hôm nay ở danh mục Hạng xe theo thời gian). */
    private void withCurrentRanks(List<DeviceResponse> rows) {
        if (rows.isEmpty()) return;
        var today = vehicleRankPeriodService.ranksOn(rows.stream().map(DeviceResponse::getId).toList(), java.time.LocalDate.now());
        for (DeviceResponse r : rows) {
            com.ecotel.thong_ke_cao_son.model.VehicleRank rank = today.get(r.getId());
            if (rank == null) continue;
            r.setVehicleRankId(rank.getId());
            r.setVehicleRankName(rank.getCode());
        }
    }

    @Transactional
    public DeviceResponse create(DeviceRequest request) {
        String code = newCode(request);
        ensureNumberAvailable(code, null);
        Device device = new Device();
        device.setCode(code);
        apply(device, request);
        if (device.getStatus() == null) {
            device.setStatus(DeviceStatus.AVAILABLE);
        }
        return deviceMapper.toResponse(deviceRepository.save(device));
    }

    /** Tạo nhiều thiết bị trong một lần (màn Thêm mới nhập nhiều dòng). */
    @Transactional
    public List<DeviceResponse> bulkCreate(List<DeviceRequest> requests) {
        List<String> codes = requests.stream().map(this::newCode).toList();
        if (codes.stream().distinct().count() != codes.size()) {
            throw new BadRequestException("Có biển số / mã thiết bị bị trùng nhau trong danh sách gửi lên");
        }
        codes.forEach(c -> ensureNumberAvailable(c, null));
        return deviceRepository.saveAll(requests.stream().map(r -> {
                    Device d = new Device();
                    d.setCode(newCode(r));
                    apply(d, r);
                    if (d.getStatus() == null) {
                        d.setStatus(DeviceStatus.AVAILABLE);
                    }
                    return d;
                }).toList())
                .stream().map(deviceMapper::toResponse).toList();
    }

    @Transactional
    public DeviceResponse update(Long id, DeviceRequest request) {
        Device device = find(id);
        // MÃ = SỐ XE (2026-12-03, chủ dự án: "bạn lấy mã id là mã số xe luôn"): đổi Số xe thì mã đổi theo — thay quy tắc cũ
        // #14 "sửa không đổi mã". Mọi tham chiếu trong CSDL tới thiết bị đều theo id nên đổi mã không làm rơi dữ liệu.
        if (hasText(request.getVehicleNumber())) {
            String number = request.getVehicleNumber().trim();
            if (!number.equals(device.getCode())) {
                ensureNumberAvailable(number, id);
                device.setCode(number);
            }
        }
        apply(device, request);
        return deviceMapper.toResponse(deviceRepository.save(device));
    }

    @Transactional
    public void delete(Long id) {
        Device device = find(id);
        prepareDelete(List.of(device));
        deviceRepository.delete(device);
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<Device> found = deviceRepository.findAllById(ids);
        prepareDelete(found);
        deviceRepository.deleteAll(found);
        return BulkDeleteResponse.builder().requestedCount(ids.size()).deletedCount(found.size()).build();
    }

    private void apply(Device d, DeviceRequest r) {
        d.setName(r.getName());
        d.setVehicleNumber(r.getVehicleNumber() == null ? null : r.getVehicleNumber().trim());
        d.setFuelType(r.getFuelType());
        d.setCapacity(r.getCapacity());
        d.setNote(r.getNote());
        if (r.getStatus() != null) {
            d.setStatus(r.getStatus());
        }
        // Loại thiết bị / chủng loại: chỉ ghi khi biểu mẫu có gửi (màn Xe không còn hai ô này => giữ nguyên giá trị cũ khi sửa).
        if (r.getCategoryId() != null) {
            d.setCategory(deviceTypeRepository.findById(r.getCategoryId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy loại thiết bị với id: " + r.getCategoryId())));
        } else if (d.getCategory() == null && r.getCategoryGroup() != null) {
            // Thiết bị mới không chọn loại: gán loại đầu tiên của nhóm (XE/MAY) để thiết bị vẫn thuộc đúng danh mục Xe/Máy.
            // Nhóm chưa có loại nào (DB mới/đã dọn): tự tạo 1 loại mặc định thay vì báo lỗi — người dùng không cần biết "loại thiết bị".
            d.setCategory(deviceTypeRepository.findFirstByGroupOrderByIdAsc(r.getCategoryGroup())
                    .orElseGet(() -> {
                        DeviceType t = new DeviceType();
                        t.setGroup(r.getCategoryGroup());
                        t.setName(r.getCategoryGroup() == DeviceGroup.XE ? "Xe" : "Máy");
                        t.setCode(r.getCategoryGroup().name());
                        return deviceTypeRepository.save(t);
                    }));
        }
        if (r.getMaterialId() != null) {
            d.setMaterial(deviceModelRepository.findById(r.getMaterialId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủng loại với id: " + r.getMaterialId())));
        }
        d.setDepartment(r.getDepartmentId() == null ? null : departmentRepository.findById(r.getDepartmentId())
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy đơn vị với id: " + r.getDepartmentId())));
        applyProductionAttributes(d, r);
    }

    /**
     * Ghi bộ thuộc tính sản lượng theo nhóm màn (XE / MAY): THAY THẾ các trường của nhóm đó theo nội dung biểu mẫu
     * (ô trống = xoá). Không có nhóm thì không đụng tới. Trường {@code vehicleClass} (chuỗi cũ, đã khai tử) giữ nguyên.
     */
    private void applyProductionAttributes(Device d, DeviceRequest r) {
        if (r.getCategoryGroup() == DeviceGroup.XE) {
            d.setCarRenovation(r.getCarRenovation());
            d.setQualityLevel(r.getQualityLevel());
            d.setFuelClass(r.getFuelClassId() == null ? null : fuelClassRepository.findById(r.getFuelClassId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủng loại xe + DMNL id: " + r.getFuelClassId())));
            d.setVehicleType(r.getVehicleTypeId() == null ? null : vehicleTypeRepository.findById(r.getVehicleTypeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủng loại xe id: " + r.getVehicleTypeId())));
            // Hạng xe/máy của XE: KHÔNG ghi từ màn Xe nữa — nhập ở danh mục Hạng xe theo thời gian, màn Xe chỉ hiển thị (2026-12-24, chủ
            // dự án: "Cho 1 danh mục riêng đi, chỗ màn Xe chỉ để hiển thị thôi"). Hạng đang lưu trên xe giữ nguyên: là hạng của những ngày
            // chưa khai khoảng nào ở danh mục mới (dữ liệu trước đây).
            // Chủng loại xe + Phân loại: TỰ NỐI "<Chủng loại xe (NL)>_<Nhóm hạng xe>" (vd CAT773E_C), không nhập tay (2026-11-24)
            d.setCategoryClass(categoryClassService.ensureFor(d.getFuelClass(), d.getVehicleRank()));
        } else if (r.getCategoryGroup() == DeviceGroup.MAY) {
            // Chủng loại máy (danh mục Chủng loại máy): ô trống = bỏ gán
            d.setMachineType(r.getMachineTypeId() == null ? null : machineTypeRepository.findById(r.getMachineTypeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủng loại máy id: " + r.getMachineTypeId())));
            // Gầu xúc chọn từ danh mục: ô trống = bỏ gán gầu, nhưng KHÔNG xoá dung tích gầu cũ (dữ liệu đồng bộ từ DSMAY).
            ExcavatorBucket bucket = r.getBucketId() == null ? null : bucketRepository.findById(r.getBucketId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy gầu xúc id: " + r.getBucketId()));
            d.setBucket(bucket);
            // Hạng xe/máy: danh mục dùng chung cho Xe và Máy; ô trống = bỏ gán
            d.setVehicleRank(r.getVehicleRankId() == null ? null : vehicleRankRepository.findById(r.getVehicleRankId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hạng xe/máy id: " + r.getVehicleRankId())));
            // Chủng loại máy xúc (danh mục Chủng loại máy xúc): ô trống = bỏ gán
            ExcavatorType excavatorType = r.getExcavatorTypeId() == null ? null : excavatorTypeRepository.findById(r.getExcavatorTypeId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy chủng loại máy xúc id: " + r.getExcavatorTypeId()));
            ExcavatorType prevExcavatorType = d.getExcavatorType();
            d.setExcavatorType(excavatorType);
            // Gầu xúc (m³) của máy CHỈ ĐỌC (2026-11-24): lấy theo chủng loại máy xúc đã gán; chưa gán thì giữ nguyên giá trị hiện có
            // (dữ liệu đồng bộ từ DSMAY); gầu cũ (bucketId, đã bỏ khỏi giao diện) chỉ còn dùng khi gọi API trực tiếp.
            if (excavatorType != null) {
                d.setBucketCapacity(excavatorType.getBucketCapacity());
            } else if (prevExcavatorType != null) {
                // Bỏ chọn chủng loại máy xúc đã gán → Gầu xúc (lấy theo chủng loại đó) cũng bỏ theo
                d.setBucketCapacity(null);
            } else if (bucket != null && bucket.getCapacity() != null) {
                d.setBucketCapacity(bucket.getCapacity());
            }
        }
    }

    /**
     * Mã (khóa) của thiết bị MỚI: lấy `code` nếu có (gọi API trực tiếp), không thì = "Số xe / Số máy". Từ 2026-12-03 mã luôn
     * đi theo Số xe: sửa Số xe thì mã đổi theo (xem {@link #update}).
     */
    private String newCode(DeviceRequest r) {
        String code = r.getCode() != null && !r.getCode().isBlank() ? r.getCode() : r.getVehicleNumber();
        if (code == null || code.isBlank()) {
            throw new BadRequestException("Số xe / số máy là bắt buộc");
        }
        return code.trim();
    }

    /**
     * Số xe/Số máy (= mã) {@code number} còn trống không, trừ chính thiết bị {@code selfId}: chưa thiết bị nào mang MÃ đó và chưa
     * thiết bị nào HIỂN THỊ Số xe đó (dữ liệu cũ có thể còn Số xe khác mã).
     */
    private void ensureNumberAvailable(String number, Long selfId) {
        String n = number.trim();
        boolean codeTaken = selfId == null ? deviceRepository.existsByCode(n) : deviceRepository.existsByCodeAndIdNot(n, selfId);
        if (codeTaken || deviceRepository.existsByDisplayNumber(n, selfId)) {
            throw new BadRequestException("Số xe / số máy đã tồn tại: " + n);
        }
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private Device find(Long id) {
        return deviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thiết bị với id: " + id));
    }

}
