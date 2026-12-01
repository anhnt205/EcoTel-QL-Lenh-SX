-- 2026-11-30 (chủ dự án: "phần hệ thống sẽ cài đặt đến ngày nào đó hàng tháng thì sẽ khoá không cho chỉnh sửa nữa"):
-- bảng cài đặt hệ thống dạng khoá–giá trị. Khoá đầu tiên: 'edit_lock_day' = ngày khoá sổ hằng tháng (1..28, trống = không khoá).
CREATE TABLE IF NOT EXISTS system_settings (
    setting_key   varchar(100) PRIMARY KEY,
    setting_value varchar(500),
    updated_at    timestamp,
    updated_by    varchar(150)
);
