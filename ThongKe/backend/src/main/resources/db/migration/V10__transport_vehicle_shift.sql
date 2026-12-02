-- 2026-12-01 (chủ dự án: "Thêm cho tôi trường Ca xe, chọn 1 trong 3 option: 1, 2, 3"; "để trước ô Xe bổ túc"):
-- chuyến Vận tải có thêm "Ca xe" (1/2/3, không bắt buộc — chuyến cũ để trống).

ALTER TABLE IF EXISTS transport_report_trips ADD COLUMN IF NOT EXISTS vehicle_shift smallint;

ALTER TABLE IF EXISTS transport_report_trips DROP CONSTRAINT IF EXISTS ck_transport_trip_vehicle_shift;
DO $$
BEGIN
    IF to_regclass('public.transport_report_trips') IS NOT NULL THEN
        ALTER TABLE transport_report_trips ADD CONSTRAINT ck_transport_trip_vehicle_shift
            CHECK (vehicle_shift IS NULL OR vehicle_shift BETWEEN 1 AND 3);
    END IF;
END $$;

-- Khoá chống trùng chuyến: thêm Ca xe — cùng xe/hàng/tuyến nhưng khác Ca xe là hai dòng hợp lệ.
ALTER TABLE IF EXISTS transport_report_trips DROP CONSTRAINT IF EXISTS uk_transport_trip_dedup;
DO $$
BEGIN
    IF to_regclass('public.transport_report_trips') IS NOT NULL THEN
        ALTER TABLE transport_report_trips ADD CONSTRAINT uk_transport_trip_dedup UNIQUE (
            transport_report_id, excavation_area_id, excavator_device_id, loading_point_id, unloading_point_id,
            cargo_type_id, trip_count, load_level_type, load_level_custom_value, rainy_day, supplementary_vehicle,
            receiving_floor, unloading_floor, total_route_distance_km, total_route_lift_m, local_slope_distance_km,
            local_slope_m, vehicle_shift);
    END IF;
END $$;
