-- 2026-12-03 (chủ dự án: "thêm trường Nâng tải bình quân trước trường KL qua cân", "nhập số",
-- "tạm thời để theo dõi thôi, và bạn cứ ghi Nâng tải bình quân, tôi sẽ bổ sung sau"):
-- chuyến Vận tải có thêm "Nâng tải bình quân" — số nhập tay, KHÔNG tham gia tính sản lượng/nhiên liệu; chuyến cũ để trống.

ALTER TABLE IF EXISTS transport_report_trips ADD COLUMN IF NOT EXISTS average_lift numeric(19, 6);
