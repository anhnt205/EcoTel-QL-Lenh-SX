-- 2026-12-25 (chủ dự án): cột "Hậu tố" cho 3 danh mục Nơi dỡ tải / Nhóm chủng loại hàng / Chủng loại hàng.
-- Hậu tố được nối vào cuối khoá "Nhóm vỉa + Máy xúc". Để trống = giữ quy tắc cố định cũ (Băng tải -> BK, ĐĐLT.via -> ĐĐLT,
-- tỷ trọng 2,25 -> 2,25, mã bắt đầu bằng "dthai" -> dthai), nên thêm cột không làm đổi khoá nào đã có.
ALTER TABLE unloading_points ADD COLUMN IF NOT EXISTS suffix VARCHAR(30);
ALTER TABLE cargo_groups     ADD COLUMN IF NOT EXISTS suffix VARCHAR(30);
ALTER TABLE cargo_types      ADD COLUMN IF NOT EXISTS suffix VARCHAR(30);
