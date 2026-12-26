-- 2026-12-26 (chủ dự án: "có bao nhiêu chuyến NKSXLĐ thì tách đúng số dòng DaXit.NK … người dùng cần theo dõi từng chuyến"):
-- mỗi dòng NKSXLĐ có MỘT dòng DaXit.NK riêng. Các dòng đá cùng phiếu, cùng chữ ký chuyến giống hệt nhau (Số chuyến đều 0) nên khoá
-- chống trùng chặn chúng → thêm cột thứ tự dòng đá (1, 2, 3…) vào khoá. Chuyến thường = 0 nên khoá chống trùng của chúng không đổi;
-- dòng đá cũ = 0 (phần mềm tự đánh số lại khi đồng bộ).
ALTER TABLE IF EXISTS transport_report_trips ADD COLUMN IF NOT EXISTS rock_seq integer NOT NULL DEFAULT 0;

ALTER TABLE IF EXISTS transport_report_trips DROP CONSTRAINT IF EXISTS uk_transport_trip_dedup;
DO $$
BEGIN
    IF to_regclass('public.transport_report_trips') IS NOT NULL THEN
        ALTER TABLE transport_report_trips ADD CONSTRAINT uk_transport_trip_dedup UNIQUE (
            transport_report_id, excavation_area_id, excavator_device_id, loading_point_id, unloading_point_id,
            cargo_type_id, trip_count, load_level_type, load_level_custom_value, rainy_day, supplementary_vehicle,
            receiving_floor, unloading_floor, total_route_distance_km, total_route_lift_m, local_slope_distance_km,
            local_slope_m, vehicle_shift, rock_seq);
    END IF;
END $$;
