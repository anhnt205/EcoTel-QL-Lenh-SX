-- 2026-12-18 (chủ dự án: "bỏ bắt buộc nhập Nơi nhận tải ở Nhập liệu vận tải"): chuyến Vận tải có thể chưa có Nơi nhận tải.
ALTER TABLE transport_report_trips ALTER COLUMN loading_point_id DROP NOT NULL;
