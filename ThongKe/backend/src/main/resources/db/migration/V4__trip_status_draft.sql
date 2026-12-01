-- Thêm trạng thái DRAFT ("Chưa báo") cho chuyến Khai thác / Vận tải (2026-11-27: Lưu = nháp, "Báo chuyến" mới gửi sang Đối chiếu).
-- Hibernate ddl-auto=update KHÔNG sửa ràng buộc CHECK đã có, nên phải đổi bằng migration.
-- Dữ liệu cũ giữ nguyên trạng thái (đã báo trước đây = PENDING/APPROVED/REVISION_REQUESTED).
ALTER TABLE excavation_report_trips DROP CONSTRAINT IF EXISTS excavation_report_trips_status_check;
ALTER TABLE excavation_report_trips ADD CONSTRAINT excavation_report_trips_status_check
    CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED', 'REVISION_REQUESTED'));

ALTER TABLE transport_report_trips DROP CONSTRAINT IF EXISTS transport_report_trips_status_check;
ALTER TABLE transport_report_trips ADD CONSTRAINT transport_report_trips_status_check
    CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED', 'REVISION_REQUESTED'));
