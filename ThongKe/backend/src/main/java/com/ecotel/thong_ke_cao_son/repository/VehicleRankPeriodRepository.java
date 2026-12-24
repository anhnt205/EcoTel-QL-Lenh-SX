package com.ecotel.thong_ke_cao_son.repository;

import com.ecotel.thong_ke_cao_son.model.VehicleRankPeriod;
import org.springframework.data.jpa.repository.JpaRepository;
import org.springframework.data.jpa.repository.Query;
import org.springframework.data.repository.query.Param;
import org.springframework.stereotype.Repository;

import java.time.LocalDate;
import java.util.Collection;
import java.util.List;

@Repository
public interface VehicleRankPeriodRepository extends JpaRepository<VehicleRankPeriod, Long> {

    /** Toàn bộ danh mục kèm xe + hạng + nhóm hạng (bảng nhỏ: vài trăm xe × vài khoảng) — engine nạp một lần cho cả lượt tính. */
    @Query("""
        SELECT p FROM VehicleRankPeriod p
        JOIN FETCH p.device d
        LEFT JOIN FETCH d.department
        LEFT JOIN FETCH d.vehicleType
        JOIN FETCH p.vehicleRank r
        LEFT JOIN FETCH r.vehicleRankGroup
        ORDER BY p.effectiveFrom DESC, p.id
        """)
    List<VehicleRankPeriod> findAllWithRefs();

    /** Khoảng đang hiệu lực vào ngày {@code day} của các xe đã cho (màn Xe hiện hạng hôm nay). */
    @Query("""
        SELECT p FROM VehicleRankPeriod p
        JOIN FETCH p.vehicleRank r
        WHERE p.device.id IN :deviceIds AND p.effectiveFrom <= :day AND p.effectiveTo >= :day
        """)
    List<VehicleRankPeriod> findCovering(@Param("deviceIds") Collection<Long> deviceIds, @Param("day") LocalDate day);

    @Query("""
        SELECT p FROM VehicleRankPeriod p
        WHERE p.device.id = :deviceId
          AND p.effectiveFrom <= :to AND p.effectiveTo >= :from
          AND p.id NOT IN :excludeIds
        """)
    List<VehicleRankPeriod> findOverlapping(@Param("deviceId") Long deviceId, @Param("from") LocalDate from,
                                            @Param("to") LocalDate to, @Param("excludeIds") Collection<Long> excludeIds);
}
