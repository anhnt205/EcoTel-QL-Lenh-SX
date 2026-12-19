-- QĐ-26 (chủ dự án chốt 2026-12-19): "dữ liệu báo cáo hãy lấy theo thông tin của nhập liệu vận tải".
-- Sản lượng tính theo tháng gồm cả chuyến Vận tải đã báo (không phải nháp) nhưng chưa duyệt đối chiếu.
-- Cột này đánh dấu dòng kết quả của chuyến CHƯA DUYỆT (tạm tính) để báo cáo / màn hình phân biệt được.
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS provisional boolean NOT NULL DEFAULT false;
