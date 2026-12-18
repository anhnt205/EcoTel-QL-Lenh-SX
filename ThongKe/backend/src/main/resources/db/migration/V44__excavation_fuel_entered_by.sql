-- Người NHẬP NHIÊN LIỆU của phiếu máy xúc (khác Người nhập chuyến — hai người nhập riêng, chủ dự án 2026-12-18)
ALTER TABLE excavation_reports ADD COLUMN IF NOT EXISTS fuel_entered_by_id BIGINT REFERENCES users(id);
