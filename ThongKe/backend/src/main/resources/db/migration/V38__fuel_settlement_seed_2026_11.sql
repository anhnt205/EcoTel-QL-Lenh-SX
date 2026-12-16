-- 2026-12-16 — Nạp SỐ LIỆU MẪU tháng 11/2026 của báo cáo quyết toán nhiên liệu (chủ dự án gửi báo cáo số 9892/BC-TCS-KT, tháng 11
-- năm 2026: "số liệu trong bảng bạn lấy đi"). Chỉ phần GÕ TAY: (1) số lít THỰC HIỆN của từng phân xưởng × loại xe, (2) khối PXVT6 /
-- Đội xe VP. Vận chuyển và NLĐM trong báo cáo lấy từ Thống kê sản lượng nên không nạp ở đây.
-- An toàn khi chạy lại / khi đã có số nhập: (1) ON CONFLICT DO NOTHING + chỉ nạp cho đơn vị CÓ trong danh mục (JOIN departments theo mã);
-- (2) chỉ nạp khi tháng 2026-11 chưa có dòng gõ tay nào.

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

INSERT INTO fuel_settlement_manual_rows
    (month_key, section, sort_no, name, note, km_pv, pump_hours, engine_hours, fuel_norm, actual_liters, shift_vehicles, petrol, updated_at)
SELECT '2026-11', v.section, v.sort_no, v.name, v.note, v.km_pv, v.pump_hours, v.engine_hours, v.fuel_norm, v.actual_liters, v.shift_vehicles, v.petrol, now()
FROM (VALUES
    ('PXVT6', 1, 'Xe nước',                    CAST(NULL AS varchar), 27363::numeric, 210.5::numeric, NULL::numeric, 91510::numeric, 91233::numeric, 496, false),
    ('PXVT6', 2, 'Xe phục vụ 1, cứu thương',   NULL,                  27508,          NULL,           1.48,          20174,          23579,          649, false),
    ('PXVT6', 3, 'Xe cầu, melo',               NULL,                  NULL,           2237.5,         NULL,          15752,          15069,          439, false),
    ('PXVT6', 4, 'Xe phục vụ 2',               NULL,                  1494,           NULL,           NULL,          359,            361,            22,  false),
    ('PXVT6', 5, 'Xe phục vụ 2 (chạy xăng)',   NULL,                  15039,          NULL,           NULL,          3148,           3127,           187, true),
    ('Đội xe VP', 1, 'Đội xe VP',              'Máy cắt cỏ sd: 53 lít xăng; S/d: 4169 lít xăng; ĐM: 4169 lít xăng',
                                                                      NULL,           NULL,           NULL,          2537,           2538,           NULL::integer, false)
) AS v(section, sort_no, name, note, km_pv, pump_hours, engine_hours, fuel_norm, actual_liters, shift_vehicles, petrol)
WHERE NOT EXISTS (SELECT 1 FROM fuel_settlement_manual_rows WHERE month_key = '2026-11');
