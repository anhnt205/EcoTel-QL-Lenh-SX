-- 2026-12-16 — Chủ dự án muốn TỰ NHẬP khối PXVT6 / Đội xe VP của báo cáo Quyết toán nhiên liệu, không dùng số mẫu đã nạp ở V38.
-- Xóa ĐÚNG các dòng mẫu tháng 2026-11 còn nguyên giá trị như V38 đã nạp (dòng người dùng đã sửa số thì giữ). Tháng chưa còn dòng nào thì
-- máy chủ tự tạo lại các dòng trống (chỉ tên) khi mở báo cáo. Không sửa V38 vì nó đã chạy trên máy chủ (đổi nội dung sẽ sai checksum Flyway).
DELETE FROM fuel_settlement_manual_rows m
USING (VALUES
    ('PXVT6',     'Xe nước',                  91510::numeric, 91233::numeric),
    ('PXVT6',     'Xe phục vụ 1, cứu thương', 20174,          23579),
    ('PXVT6',     'Xe cầu, melo',             15752,          15069),
    ('PXVT6',     'Xe phục vụ 2',             359,            361),
    ('PXVT6',     'Xe phục vụ 2 (chạy xăng)', 3148,           3127),
    ('Đội xe VP', 'Đội xe VP',                2537,           2538)
) AS s(section, name, fuel_norm, actual_liters)
WHERE m.month_key = '2026-11' AND m.section = s.section AND m.name = s.name
  AND m.fuel_norm = s.fuel_norm AND m.actual_liters = s.actual_liters;
