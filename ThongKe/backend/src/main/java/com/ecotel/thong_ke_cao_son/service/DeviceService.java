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

import java.util.HashSet;
import java.util.List;
import java.util.Set;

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

    @Transactional(readOnly = true)
    public PageResponse<DeviceResponse> getAll(String keyword, String categoryName, DeviceGroup categoryGroup, Long departmentId, Pageable pageable) {
        Page<DeviceResponse> page = deviceRepository.search(keyword, categoryName, categoryGroup, departmentId, pageable)
                .map(deviceMapper::toResponse);
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public DeviceResponse getById(Long id) {
        return deviceMapper.toResponse(find(id));
    }

    @Transactional
    public DeviceResponse create(DeviceRequest request) {
        String code = assignCode(request, new HashSet<>());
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
        Set<String> reserved = new HashSet<>();
        List<String> assigned = requests.stream().map(r -> assignCode(r, reserved)).toList();
        java.util.Iterator<String> next = assigned.iterator();
        return deviceRepository.saveAll(requests.stream().map(r -> {
                    Device d = new Device();
                    d.setCode(next.next());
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
        // Đổi Số xe sang một số mà thiết bị KHÁC đang hiển thị → chặn (hai xe cùng Số xe trên màn là không phân biệt được)
        String newNumber = hasText(request.getVehicleNumber()) ? request.getVehicleNumber().trim() : device.getCode();
        String oldNumber = hasText(device.getVehicleNumber()) ? device.getVehicleNumber().trim() : device.getCode();
        if (!newNumber.equals(oldNumber) && deviceRepository.existsByDisplayNumber(newNumber, id)) {
            throw new BadRequestException("Số xe / số máy đã tồn tại: " + newNumber);
        }
        apply(device, request);
        return deviceMapper.toResponse(deviceRepository.save(device));
    }

    @Transactional
    public void delete(Long id) {
        deviceRepository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<Device> found = deviceRepository.findAllById(ids);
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
            d.setVehicleRank(r.getVehicleRankId() == null ? null : vehicleRankRepository.findById(r.getVehicleRankId())
                    .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy hạng xe id: " + r.getVehicleRankId())));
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
     * Mã (khóa) của thiết bị MỚI: lấy `code` nếu có, không thì lấy "Số xe / Số máy" (cột đã gộp với Biển số). Mã chỉ đặt lúc tạo,
     * sửa sau đó không đổi mã (mã là khóa tham chiếu của báo cáo, nhập liệu, thuộc tính sản lượng).
     */
    private String newCode(DeviceRequest r) {
        String code = r.getCode() != null && !r.getCode().isBlank() ? r.getCode() : r.getVehicleNumber();
        if (code == null || code.isBlank()) {
            throw new BadRequestException("Số xe / số máy là bắt buộc");
        }
        return code.trim();
    }

    /**
     * Mã cho thiết bị MỚI (2026-12-03, chủ dự án: "tôi tra thì không hiện 101 nhưng báo có rồi").
     * <ul>
     *   <li>Gửi kèm {@code code} (gọi API trực tiếp): giữ quy tắc cũ — mã đó phải chưa ai dùng.</li>
     *   <li>Mã lấy theo Số xe (màn Danh mục): chặn trùng theo Số xe ĐANG HIỂN THỊ. Nếu Số xe chưa ai hiển thị nhưng mã ẩn
     *       trùng mã của thiết bị khác (thiết bị đó đã đổi Số xe, vd mã 101 nhưng Số xe 101A — mã không đổi khi sửa), thiết bị
     *       mới nhận mã kế tiếp còn trống "101_2", "101_3"… Mã vẫn duy nhất; tham chiếu trong CSDL đều theo id.</li>
     * </ul>
     * {@code reserved}: các mã đã cấp trong cùng lượt thêm nhiều dòng.
     */
    private String assignCode(DeviceRequest r, Set<String> reserved) {
        String base = newCode(r);
        if (hasText(r.getCode())) {
            ensureCodeAvailable(base, null);
            reserved.add(base);
            return base;
        }
        if (deviceRepository.existsByDisplayNumber(base, null)) {
            throw new BadRequestException("Số xe / số máy đã tồn tại: " + base);
        }
        String code = base;
        for (int n = 2; reserved.contains(code) || deviceRepository.existsByCode(code); n++) {
            code = base + "_" + n;
        }
        reserved.add(code);
        return code;
    }

    private static boolean hasText(String s) {
        return s != null && !s.isBlank();
    }

    private Device find(Long id) {
        return deviceRepository.findById(id)
                .orElseThrow(() -> new ResourceNotFoundException("Không tìm thấy thiết bị với id: " + id));
    }

    private void ensureCodeAvailable(String code, Long selfId) {
        String trimmed = code.trim();
        boolean taken = selfId == null
                ? deviceRepository.existsByCode(trimmed)
                : deviceRepository.existsByCodeAndIdNot(trimmed, selfId);
        if (taken) {
            throw new BadRequestException("Biển số / mã thiết bị đã tồn tại: " + trimmed);
        }
    }
}
