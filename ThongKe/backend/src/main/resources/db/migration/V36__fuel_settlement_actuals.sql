-- 2026-12-16 — BÁO CÁO QUYẾT TOÁN NHIÊN LIỆU các phân xưởng vận tải (chủ dự án: "Thực hiện (lít) — nhập tay nhé, cho phép nhập tay").
-- Số lít THỰC HIỆN không có trong bảng Thống kê sản lượng (chỉ có định mức) nên nhập tay theo THÁNG × ĐƠN VỊ × LOẠI XE
-- (loại xe = "Chủng loại xe_Nhóm hạng xe", vd CAT773E_C). Chỉ là số nhập, không phải dữ liệu tính toán — bảng riêng, không
-- sửa kết quả sản lượng.
CREATE TABLE IF NOT EXISTS fuel_settlement_actuals (
    month_key       varchar(7)   NOT NULL,   -- yyyy-MM
    dept_code       varchar(100) NOT NULL,   -- mã đơn vị quản lý xe ('' = chưa gán đơn vị)
    vehicle_key     varchar(150) NOT NULL,   -- Chủng loại xe_Nhóm hạng xe ('' = xe chưa khai chủng loại)
    actual_liters   numeric(19, 3) NOT NULL,
    updated_at      timestamp,
    PRIMARY KEY (month_key, dept_code, vehicle_key)
);
