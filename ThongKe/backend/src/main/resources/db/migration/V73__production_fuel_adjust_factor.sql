-- 2026-12-28 (chủ dự án: hiện cột "Hệ số điều chỉnh NLĐM tháng" ở Sản lượng thống kê).
-- Lưu đúng hệ số đã nhân ra NLĐM hiện hành lúc tính; numeric không giới hạn số lẻ vì hệ số là TÍCH các tháng, không làm tròn.
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS fuel_adjust_factor numeric;
