-- 2026-12-20 (chủ dự án: "tắt nhập bắt buộc số thẻ lương" ở Nhập liệu Vận tải): phiếu vận tải được phép KHÔNG có thẻ lương.
-- Khoá (ngày, ca, xe, thẻ lương) của Postgres coi NULL là khác nhau → thêm chỉ mục riêng để phiếu không-thẻ-lương cùng (ngày, ca, xe)
-- vẫn chỉ có MỘT (chuyến mới được thêm vào phiếu đó, như phiếu có thẻ lương).
ALTER TABLE transport_reports ALTER COLUMN employee_id DROP NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS uk_transport_report_key_no_employee
    ON transport_reports (report_date, shift_id, vehicle_id) WHERE employee_id IS NULL;
