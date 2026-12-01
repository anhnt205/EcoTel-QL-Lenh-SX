-- 2026-11-30 (chủ dự án): form Nhập liệu Khai thác theo Phân loại (Than/Đất), các cột khối lượng TỰ TÍNH.
-- Chạy TRƯỚC Hibernate ddl-auto=update: các bảng danh mục mới (xit_coefficients, mud_split_coefficients, shift_norms)
-- và khoá ngoại do Hibernate tự tạo; ở đây chỉ làm những việc Hibernate update KHÔNG làm được.

-- 1. Phiếu Khai thác: Nơi chất tải / Số thẻ lương không còn bắt buộc (form mới không có hai trường này; phiếu cũ giữ nguyên).
ALTER TABLE IF EXISTS excavation_reports ALTER COLUMN receiving_location_id DROP NOT NULL;
ALTER TABLE IF EXISTS excavation_reports ALTER COLUMN employee_id DROP NOT NULL;

-- 2. Chuyến Khai thác: các trường mới (đều không bắt buộc).
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS classification_id bigint;
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS excavation_area_id bigint;
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS receiving_point_id bigint;
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS unloading_point_id bigint;
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS survey_factor numeric(19, 6);
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS survey_factor_soil numeric(19, 6);
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS survey_factor_mud numeric(19, 6);

-- 3. Khoá chống trùng chuyến: thêm Khu vực xúc, Nơi dỡ tải (vỉa/kho), Nơi chuyển đến — cùng xe/hàng/số chuyến nhưng
--    khác nơi là hai dòng hợp lệ.
ALTER TABLE IF EXISTS excavation_report_trips DROP CONSTRAINT IF EXISTS uk_excavation_trip_dedup;
DO $$
BEGIN
    IF to_regclass('public.excavation_report_trips') IS NOT NULL THEN
        ALTER TABLE excavation_report_trips ADD CONSTRAINT uk_excavation_trip_dedup UNIQUE (
            excavation_report_id, vehicle_device_id, cargo_type_id, trip_count, load_level_type, load_level_custom_value,
            excavation_area_id, receiving_point_id, unloading_point_id);
    END IF;
END $$;
