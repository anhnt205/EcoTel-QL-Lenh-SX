-- 2026-12-28 (chủ dự án: "Nhập liệu vận tải sẽ tách thành Nội bộ / Thuê ngoài"): phiếu do đơn vị thuê ngoài nhập mang cờ outsourced.
-- Phiếu cũ đều là nội bộ (false). Khoá phiếu tách theo cờ để hai bên không gộp vào nhau.
ALTER TABLE transport_reports ADD COLUMN IF NOT EXISTS outsourced boolean NOT NULL DEFAULT false;

ALTER TABLE transport_reports DROP CONSTRAINT IF EXISTS uk_transport_report_key;
ALTER TABLE transport_reports ADD CONSTRAINT uk_transport_report_key UNIQUE (report_date, shift_id, vehicle_id, employee_id, outsourced);

DROP INDEX IF EXISTS uk_transport_report_key_no_employee;
CREATE UNIQUE INDEX uk_transport_report_key_no_employee ON transport_reports (report_date, shift_id, vehicle_id, outsourced) WHERE employee_id IS NULL;
