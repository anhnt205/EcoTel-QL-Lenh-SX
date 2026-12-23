-- 2026-12-23 (chủ dự án gửi công thức cột trắc địa): lưu TĐ.tanL1 (DW) và TĐ.tkmL1 (DX) của từng chuyến.
-- TĐ.Tổng KLVC (tấn) = TĐ.tanL1 × HS.Tdia.Tan, TĐ.Tổng Tkm = TĐ.tkmL1 × HS.Tdia.Tkm (HS = STD ÷ Σ tanL1 / tkmL1 của khoá).
-- Dòng cũ để trống hai cột này; lúc khởi động, tháng còn dòng trống được tính lại theo công thức mới (ProductionStartupCatchUp).
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS td_ton_l1 numeric(19,6);
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS td_tkm_l1 numeric(19,6);
