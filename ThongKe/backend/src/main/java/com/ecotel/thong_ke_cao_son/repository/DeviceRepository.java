package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.enums.DeviceGroup;
import com.ecotel.thong_ke_cao_son.model.Device;
import org.springframework.data.domain.Page;
import org.springframework.data.domain.Pageable;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.util.Optional;

@Repository
public interface DeviceRepository extends JpaRepository<Device, Long> {

    Optional<Device> findByMongoId(String mongoId);

    Optional<Device> findByCode(String code);

    /** Nạp Excel: mã gõ khác hoa/thường (s4822 ↔ S4822) vẫn nhận ra */
    /** Nạp Excel: so mã không phân biệt hoa/thường, bỏ khoảng trắng và dấu chấm cuối, coi «Ð» (U+00D0) như «Đ» (U+0110). */
    /** Xe / máy theo MÃ (chữ thường) kèm đơn vị quản lý — Đối chiếu Vận tải ↔ Sàng tuyển (2026-12-22). */
    @Query("select d from Device d left join fetch d.department where lower(d.code) in :codes")
    java.util.List<Device> findWithDepartmentByLowerCodeIn(@org.springframework.data.repository.query.Param("codes") java.util.Collection<String> codes);

    @org.springframework.data.jpa.repository.Query(value = "select * from devices x where lower(regexp_replace(regexp_replace(replace(replace(x.code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', '')) = lower(regexp_replace(regexp_replace(replace(replace(:code, 'Ð', 'Đ'), 'ð', 'đ'), '\\s+', '', 'g'), '\\.+$', ''))", nativeQuery = true)
    java.util.List<Device> findAllByCodeIgnoreCase(@org.springframework.data.repository.query.Param("code") String code);

    Optional<Device> findByExternalTaiSanId(String externalTaiSanId);

    boolean existsByCode(String code);

    boolean existsByCodeAndIdNot(String code, Long id);

    /**
     * Có thiết bị nào (trừ {@code selfId}) đang HIỂN THỊ Số xe/Số máy này không: Số xe nếu có, trống thì mã — đúng cách màn
     * Danh mục hiển thị. Khác {@link #existsByCode}: mã không đổi khi sửa Số xe, nên mã ẩn có thể khác Số xe đang thấy.
     */
    @Query("""
        SELECT COUNT(d) > 0 FROM Device d
        WHERE (:selfId IS NULL OR d.id <> :selfId)
          AND ((d.vehicleNumber IS NOT NULL AND TRIM(d.vehicleNumber) <> '' AND TRIM(d.vehicleNumber) = :number)
            OR ((d.vehicleNumber IS NULL OR TRIM(d.vehicleNumber) = '') AND d.code = :number))
        """)
    boolean existsByDisplayNumber(@Param("number") String number, @Param("selfId") Long selfId);

    /**
     * Bảng điều hành (2026-12-19): mọi máy xúc (có Loại máy xúc, chưa thanh lý) + các thiết bị {@code ids} (xe, máy xúc của các
     * chuyến trong ngày), nạp sẵn đơn vị / loại máy / chủng loại xe — một truy vấn, không nạp lười từng máy.
     */
    @Query("""
        SELECT d FROM Device d
        LEFT JOIN FETCH d.department
        LEFT JOIN FETCH d.excavatorType
        LEFT JOIN FETCH d.vehicleType
        LEFT JOIN FETCH d.machineType
        WHERE (d.excavatorType IS NOT NULL AND d.status <> com.ecotel.thong_ke_cao_son.enums.DeviceStatus.RETIRED)
           OR d.id IN :ids
        """)
    java.util.List<Device> findBoardDevices(@Param("ids") java.util.Collection<Long> ids);

    /** Có máy nào đang dùng một trong các gầu xúc này không — chặn xoá gầu xúc đang gán. */
    boolean existsByBucketIdIn(java.util.Collection<Long> bucketIds);

    /** Đổi Gầu xúc của chủng loại máy xúc → ghi lại dung tích gầu cho mọi máy đang gán chủng loại đó. */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Device d SET d.bucketCapacity = :capacity WHERE d.excavatorType.id = :typeId")
    int updateBucketCapacityByExcavatorType(@Param("typeId") Long typeId, @Param("capacity") java.math.BigDecimal capacity);

    /** Xoá chủng loại máy xúc → các máy đang gán được bỏ gán (giữ nguyên dung tích gầu đã có). */
    @org.springframework.data.jpa.repository.Modifying
    @Query("UPDATE Device d SET d.excavatorType = null WHERE d.excavatorType.id IN :typeIds")
    int clearExcavatorType(@Param("typeIds") java.util.Collection<Long> typeIds);

    // Tham số `categoryName` giữ tên cũ cho tương thích API, nhưng THỰC CHẤT lọc theo CHỦNG LOẠI MÁY (machine_types, vd "Máy xúc"),
    // vì từ 2026-11-24 loại thiết bị chỉ còn "Xe"/"Máy" (lọc theo `categoryGroup`).
    @Query("""
        SELECT d FROM Device d
        LEFT JOIN d.department dep
        LEFT JOIN d.category ct
        LEFT JOIN d.material mat
        LEFT JOIN d.machineType mt
        WHERE (:categoryName IS NULL OR :categoryName = '' OR LOWER(mt.name) = LOWER(:categoryName))
          AND (:categoryGroup IS NULL OR ct.group = :categoryGroup)
          AND (:departmentId IS NULL OR dep.id = :departmentId)
          AND (:keyword IS NULL OR :keyword = ''
           OR LOWER(d.code) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(d.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(d.vehicleNumber) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(d.fuelType) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(d.note) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(dep.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(ct.name) LIKE LOWER(CONCAT('%', :keyword, '%'))
           OR LOWER(mat.name) LIKE LOWER(CONCAT('%', :keyword, '%')))
        """)
    Page<Device> search(@Param("keyword") String keyword, @Param("categoryName") String categoryName, @Param("categoryGroup") DeviceGroup categoryGroup, @Param("departmentId") Long departmentId, Pageable pageable);
}
