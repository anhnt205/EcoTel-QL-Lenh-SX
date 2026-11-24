package com.ecotel.thong_ke_cao_son.service;

import com.ecotel.thong_ke_cao_son.dto.request.ExcavatorTypeRequest;
import com.ecotel.thong_ke_cao_son.dto.response.BulkDeleteResponse;
import com.ecotel.thong_ke_cao_son.dto.response.PageResponse;
import com.ecotel.thong_ke_cao_son.dto.response.ExcavatorTypeResponse;
import com.ecotel.thong_ke_cao_son.exception.BadRequestException;
import com.ecotel.thong_ke_cao_son.exception.ResourceNotFoundException;
import com.ecotel.thong_ke_cao_son.mapper.ExcavatorTypeMapper;
import com.ecotel.thong_ke_cao_son.model.ExcavatorType;
import com.ecotel.thong_ke_cao_son.repository.ExcavatorTypeRepository;
import lombok.RequiredArgsConstructor;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

import java.util.List;

@Service
@RequiredArgsConstructor
public class ExcavatorTypeService {

    private final ExcavatorTypeRepository repository;
    private final ExcavatorTypeMapper mapper;
    private final com.ecotel.thong_ke_cao_son.repository.DeviceRepository deviceRepository;

    @Transactional(readOnly = true)
    public PageResponse<ExcavatorTypeResponse> getAll(String keyword, Pageable pageable) {
        Page<ExcavatorTypeResponse> page = repository.search(keyword, pageable).map(mapper::toResponse);
        return PageResponse.from(page);
    }

    @Transactional(readOnly = true)
    public ExcavatorTypeResponse getById(Long id) {
        return mapper.toResponse(find(id));
    }

    @Transactional
    public ExcavatorTypeResponse create(ExcavatorTypeRequest request) {
        ensureCodeAvailable(request.getCode(), null);
        return mapper.toResponse(repository.save(mapper.toEntity(request)));
    }

    /** Tạo nhiều bản ghi trong một lần — màn "Thêm mới" cho nhập nhiều dòng. */
    @Transactional
    public List<ExcavatorTypeResponse> bulkCreate(List<ExcavatorTypeRequest> requests) {
        // Chặn trùng mã NGAY TRONG danh sách gửi lên: ràng buộc UNIQUE của DB
        // không bắt được xung đột giữa các dòng của cùng một lần insert.
        List<String> codes = requests.stream().map(ExcavatorTypeRequest::getCode).toList();
        if (codes.stream().distinct().count() != codes.size()) {
            throw new BadRequestException("Có mã chủng loại máy xúc bị trùng nhau trong danh sách gửi lên");
        }
        requests.forEach(r -> ensureCodeAvailable(r.getCode(), null));
        return repository.saveAll(requests.stream().map(mapper::toEntity).toList())
                .stream().map(mapper::toResponse).toList();
    }

    @Transactional
    public ExcavatorTypeResponse update(Long id, ExcavatorTypeRequest request) {
        ExcavatorType entity = find(id);
        ensureCodeAvailable(request.getCode(), id);
        mapper.updateEntity(entity, request);
        ExcavatorType saved = repository.save(entity);
        // Gầu xúc của máy chỉ đọc, lấy theo chủng loại máy xúc: đổi dung tích ở đây thì máy đang gán cũng đổi theo
        deviceRepository.updateBucketCapacityByExcavatorType(saved.getId(), saved.getBucketCapacity());
        return mapper.toResponse(saved);
    }

    @Transactional
    public void delete(Long id) {
        ExcavatorType e = find(id);
        deviceRepository.clearExcavatorType(List.of(id));
        repository.delete(e);
    }

    @Transactional
    public BulkDeleteResponse bulkDelete(List<Long> ids) {
        List<ExcavatorType> found = repository.findAllById(ids);
        if (!found.isEmpty()) deviceRepository.clearExcavatorType(found.stream().map(ExcavatorType::getId).toList());
        repository.deleteAll(found);
        return BulkDeleteResponse.builder()
                .requestedCount(ids.size())
                .deletedCount(found.size())
                .build();
    }

    private ExcavatorType find(Long id) {
        return repository.findById(id).orElseThrow(
                () -> new ResourceNotFoundException("Không tìm thấy chủng loại máy xúc với id: " + id));
    }

    private void ensureCodeAvailable(String code, Long selfId) {
        boolean taken = selfId == null
                ? repository.findByCode(code).isPresent()
                : repository.existsByCodeAndIdNot(code, selfId);
        if (taken) {
            throw new BadRequestException("Mã chủng loại máy xúc đã tồn tại: " + code);
        }
    }
}
