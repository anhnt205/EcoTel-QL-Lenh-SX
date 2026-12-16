-- 2026-12-16 — Khối PXVT6 của báo cáo quyết toán nhiên liệu (xe nước, xe phục vụ 1 / 2, xe cầu-melo, đội xe VP…) GÕ TAY
-- (chủ dự án: "chỗ PXVT6 bạn để gõ tay nhé", "ở bên dưới ấy"). Các xe này không có trong Thống kê sản lượng nên mỗi dòng là một
-- bản ghi nhập tay theo THÁNG; `section` = nhóm dòng (vd 'PXVT6', 'Đội xe VP') để cộng riêng từng nhóm.
CREATE TABLE IF NOT EXISTS fuel_settlement_manual_rows (
    id             bigserial PRIMARY KEY,
    month_key      varchar(7)   NOT NULL,   -- yyyy-MM
    section        varchar(100) NOT NULL,
    sort_no        integer      NOT NULL DEFAULT 0,
    name           varchar(200) NOT NULL,
    note           varchar(300),
    km_pv          numeric(19, 3),          -- Km tưới nước / phục vụ
    pump_hours     numeric(19, 3),          -- Giờ bơm, phục vụ
    engine_hours   numeric(19, 3),          -- Giờ nổ máy
    fuel_norm      numeric(19, 3),          -- NLĐM (lít)
    actual_liters  numeric(19, 3),          -- Thực hiện (lít)
    shift_vehicles integer,                 -- Ca xe
    petrol         boolean      NOT NULL DEFAULT false,  -- xe chạy xăng: lít không cộng vào tổng nhóm (báo cáo mẫu), vẫn cộng vào CỘNG cuối
    updated_at     timestamp
);
CREATE INDEX IF NOT EXISTS ix_fuel_settlement_manual_month ON fuel_settlement_manual_rows (month_key);
