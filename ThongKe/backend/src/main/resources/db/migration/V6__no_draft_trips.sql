-- 2026-11-30 (chủ dự án: "bỏ nút Báo chuyến, user muốn khi nhập vào thì 2 bên sẽ nhìn thấy số liệu của nhau"):
-- lưu chuyến là vào Đối chiếu ngay (PENDING) — không còn trạng thái NHÁP. Chuyến đang NHÁP chuyển một lần sang PENDING.
-- Giá trị 'DRAFT' vẫn được ràng buộc CHECK cho phép (V4) để không vỡ dữ liệu/mã cũ.
UPDATE transport_report_trips SET status = 'PENDING' WHERE status = 'DRAFT';
UPDATE excavation_report_trips SET status = 'PENDING' WHERE status = 'DRAFT';
