-- 2026-12-12 (chủ dự án): báo cáo đầu tiên đổi tên thành "Khối lượng đất đá đổ vào bunke băng tải".
-- Chỉ đổi khi còn tên mặc định cũ — người dùng đã tự đặt tên khác thì giữ nguyên.
UPDATE report_heads
   SET name = 'Khối lượng đất đá đổ vào bunke băng tải'
 WHERE code = 'BANG-TAI' AND name = 'Băng tải – Bản kê';
