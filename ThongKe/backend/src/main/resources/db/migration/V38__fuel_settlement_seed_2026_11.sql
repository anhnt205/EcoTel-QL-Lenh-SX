-- 2026-12-16 — Nạp SỐ LIỆU MẪU tháng 11/2026 của báo cáo quyết toán nhiên liệu (chủ dự án gửi báo cáo số 9892/BC-TCS-KT, tháng 11
-- năm 2026: "số liệu trong bảng bạn lấy đi"). Chỉ số lít THỰC HIỆN (gõ tay) của từng phân xưởng × loại xe. Vận chuyển và NLĐM trong báo cáo lấy từ Thống kê sản lượng nên không nạp ở đây.
-- An toàn khi chạy lại / khi đã có số nhập: ON CONFLICT DO NOTHING + chỉ nạp cho đơn vị CÓ trong danh mục (JOIN departments theo mã);
-- Khối PXVT6 / Đội xe VP KHÔNG nạp số: chủ dự án muốn tự nhập; dòng mẫu (chỉ tên) do máy chủ tạo sẵn khi mở tháng chưa có dòng nào.

INSERT INTO fuel_settlement_actuals (month_key, dept_code, vehicle_key, actual_liters, updated_at)
SELECT '2026-11', d.code, v.vehicle_key, v.liters, now()
FROM (VALUES
    ('VT1', 'CAT773E_C',    92363),
    ('VT1', 'CAT777D_C',   305898),
    ('VT1', 'CAT777E_C',   329867),
    ('VT1', 'CAT777_A',     42363),
    ('VT1', 'CAT777_B',    255316),
    ('VT4', 'HD785-7_C',   764231),
    ('VT4', 'HD785-7_B',   135943),
    ('VT4', 'CAT777E_C',   149111),
    ('VT4', 'VOLVOA40F_C',  38951),
    ('VT4', 'VOLVOA40G_B',  21510),
    ('VT5', 'CAT773E_C',   136593),
    ('VT5', 'CAT777_B',    306383),
    ('VT5', 'CAT777E_C',   459055),
    ('VT5', 'CAT777D_C',   183887),
    ('VT6', 'ScaniaP340_C', 26774),
    ('VT9', 'HD465-7R_C',  450933),
    ('VT9', 'HD785-7_C',   104571),
    ('VT9', 'HD785-7_B',   177058),
    ('VT9', 'CAT777E_C',   313413)
) AS v(dept_code, vehicle_key, liters)
JOIN departments d ON d.code = v.dept_code
ON CONFLICT (month_key, dept_code, vehicle_key) DO NOTHING;

