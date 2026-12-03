-- 2026-12-04 — GỘP CHUYẾN Ở ĐỐI CHIẾU do NGƯỜI DÙNG tự gộp (chủ dự án: "chỉ cho phép gộp chuyến với các dòng có tổng
-- chuyến bằng nhau, các trường khác cũng phải để khớp…", "người dùng tự gộp chuyến chứ không được gộp tự động").
-- Một nhóm gộp = nhiều chuyến Vận tải + nhiều chuyến Khai thác cùng Ngày/Ca/Số xe/Máy xúc, cùng Loại hàng/Roda/Nơi nhận
-- tải/Tầng nhận tải, tổng số chuyến hai bên bằng nhau → cả nhóm được DUYỆT. Mã nhóm ghi trên từng chuyến (cả hai bên).
ALTER TABLE IF EXISTS transport_report_trips ADD COLUMN IF NOT EXISTS merge_group varchar(40);
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS merge_group varchar(40);
CREATE INDEX IF NOT EXISTS ix_transport_trip_merge_group ON transport_report_trips (merge_group) WHERE merge_group IS NOT NULL;
CREATE INDEX IF NOT EXISTS ix_excavation_trip_merge_group ON excavation_report_trips (merge_group) WHERE merge_group IS NOT NULL;
