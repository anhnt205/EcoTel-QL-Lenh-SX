package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.VehicleCategoryClassRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.VehicleCategoryClassResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.mapper.VehicleCategoryClassMapper;
import com.ecotel.thong_ke_cao_son.model.VehicleCategoryClass;
import com.ecotel.thong_ke_cao_son.repository.VehicleCategoryClassRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class VehicleCategoryClassService {

    private final VehicleCategoryClassRepository repository;
    private final VehicleCategoryClassMapper mapper;

    @Transactional(readOnly = true)
    public PageResponse<VehicleCategoryClassResponse> getAll(String keyword, Pageable pageable) {
        Page<VehicleCategoryClassResponse> page = repository.search(keyword, pageable).map(mapper::toResponse);
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public VehicleCategoryClassResponse getById(Long id) {
        return mapper.toResponse(find(id));
    }

    /**
     * Chủng loại xe + Phân loại của MỘT xe = "<mã Chủng loại xe (NL)>_<mã Nhóm hạng xe của Hạng xe>" (vd CAT773E_C) — tự nối, không nhập tay
     * (chủ dự án chốt 2026-11-24, sửa lại: nối với Chủng loại xe (NL), không phải Chủng loại xe). Tìm theo mã, chưa có thì tạo mới (tên = mã).
     * Thiếu Chủng loại xe (NL) hoặc Hạng xe → null.
     */
    @Transactional
    public VehicleCategoryClass ensureFor(com.ecotel.thong_ke_cao_son.model.VehicleFuelClass fuelClass, com.ecotel.thong_ke_cao_son.model.VehicleRank rank) {
        if (fuelClass == null || rank == null || rank.getVehicleRankGroup() == null) return null;
        String code = fuelClass.getCode() + "_" + rank.getVehicleRankGroup().getCode();
        return repository.findByCode(code).orElseGet(() -> {
            VehicleCategoryClass c = new VehicleCategoryClass();
            c.setCode(code);
            c.setName(code);
            return repository.save(c);
        });
    }

    @Transactional
    public VehicleCategoryClassResponse create(VehicleCategoryClassRequest request) {
        ensureCodeAvailable(request.getCode(), null);
        return mapper.toResponse(repository.save(mapper.toEntity(request)));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<VehicleCategoryClassResponse> bulkCreate(List<VehicleCategoryClassRequest> requests) {
        // Chặn trùng mã NGAY TRONG danh sách gửi lên: ràng buộc UNIQUE của DB
        // không bắt được xung đột giữa các dòng của cùng một lần insert.
        List<String> codes = requests.stream().map(VehicleCategoryClassRequest::getCode).toList();
        if (codes.stream().distinct().count() != codes.size()) {
            throw new BadRequestException("Có mã chủng loại xe + phân loại bị trùng nhau trong danh sách gửi lên");
        }
        requests.forEach(r -> ensureCodeAvailable(r.getCode(), null));
        return repository.saveAll(requests.stream().map(mapper::toEntity).toList())
                .stream().map(mapper::toResponse).toList();
    }

    @Transactional
    public VehicleCategoryClassResponse update(Long id, VehicleCategoryClassRequest request) {
        VehicleCategoryClass entity = find(id);
        ensureCodeAvailable(request.getCode(), id);
        mapper.updateEntity(entity, request);
        return mapper.toResponse(repository.save(entity));
    }

    @Transactional
    public void delete(Long id) {
        repository.delete(find(id));
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<VehicleCategoryClass> found = repository.findAllById(ids);
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    private VehicleCategoryClass find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy chủng loại xe + phân loại với id: " + id));
    }

    private void ensureCodeAvailable(String code, Long selfId) {
        boolean taken = selfId == null
                ? repository.findByCode(code).isPresent()
                : repository.existsByCodeAndIdNot(code, selfId);
        if (taken) {
            throw new BadRequestException("Mã chủng loại xe + phân loại đã tồn tại: " + code);
        }
    }
}
