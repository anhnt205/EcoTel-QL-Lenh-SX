-- 2026-12-10 (chủ dự án: "máy xúc không bắt buộc nhập" ở Nhập liệu Vận tải): chuyến Vận tải có thể chưa có Máy xúc.
-- Khoá chống trùng uk_transport_trip_dedup giữ nguyên (đã chứa sẵn nhiều cột cho phép NULL; chống trùng thật do tầng ứng dụng).
ALTER TABLE IF EXISTS transport_report_trips ALTER COLUMN excavator_device_id DROP NOT NULL;
