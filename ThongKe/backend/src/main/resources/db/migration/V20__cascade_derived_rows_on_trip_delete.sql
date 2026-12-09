-- 2026-12-09 (chủ dự án: "phần duyệt chỉ là check khớp số thôi … cho phép họ xóa sửa tùy ý, số liệu lại update lại thôi").
-- Lỗi thật trên 6883: xoá chuyến Vận tải ĐÃ KHỚP bị chặn vì dòng sản lượng (số liệu TÍNH RA từ chuyến) còn trỏ tới chuyến.
-- Dữ liệu tính ra / lịch sử đối chiếu đi theo bản gốc: xoá chuyến thì xoá theo, sản lượng được tính lại sau đó.
ALTER TABLE production_results DROP CONSTRAINT IF EXISTS fk6c6y1eq2lriac5s4usmqel9ww;
ALTER TABLE production_results
    ADD CONSTRAINT fk6c6y1eq2lriac5s4usmqel9ww FOREIGN KEY (transport_trip_id)
    REFERENCES transport_report_trips (id) ON DELETE CASCADE;

ALTER TABLE reconciliation_data_history DROP CONSTRAINT IF EXISTS fkljstr7kryk346bb32ynsmjwlf;
ALTER TABLE reconciliation_data_history
    ADD CONSTRAINT fkljstr7kryk346bb32ynsmjwlf FOREIGN KEY (reconciliation_decision_id)
    REFERENCES reconciliation_decisions (id) ON DELETE CASCADE;

-- xoá chuyến phải tìm được dòng con ngay, không quét cả bảng
CREATE INDEX IF NOT EXISTS ix_production_results_transport_trip ON production_results (transport_trip_id);
CREATE INDEX IF NOT EXISTS ix_reconciliation_history_decision ON reconciliation_data_history (reconciliation_decision_id);
