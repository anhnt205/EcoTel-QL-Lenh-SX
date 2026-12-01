-- 2026-11-30 (chủ dự án: "xoá hết logic kỳ"; "kỳ = khoảng thời gian chọn khi xuất báo cáo, phần mềm tự lấy số liệu
-- theo khoảng đó"): sản lượng TỰ TÍNH theo THÁNG của chuyến đã duyệt, KHÔNG gắn với Kỳ báo cáo nữa.
--  - production_results / survey_coefficients: report_period_id thôi bắt buộc (dòng tính theo tháng để NULL).
--  - survey_coefficients.calc_month: ngày đầu tháng của lượt tính theo tháng (màn Áp trắc địa đọc theo tháng).
-- Dữ liệu cũ (gắn kỳ) giữ nguyên; Hibernate ddl-auto=update KHÔNG bỏ NOT NULL nên phải đổi ở đây.
ALTER TABLE production_results ALTER COLUMN report_period_id DROP NOT NULL;
ALTER TABLE survey_coefficients ALTER COLUMN report_period_id DROP NOT NULL;
ALTER TABLE survey_coefficients ADD COLUMN IF NOT EXISTS calc_month date;
CREATE INDEX IF NOT EXISTS ix_survey_coefficient_month ON survey_coefficients (kind, calc_month);
CREATE INDEX IF NOT EXISTS ix_production_result_date ON production_results (production_date);
