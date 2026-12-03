-- 2026-12-03 (chủ dự án: "gộp luôn vào danh mục mô hình hiện tại" — Hệ số tách bùn theo xe gộp vào Mô hình):
-- mỗi dòng Mô hình có LOẠI GIÁ TRỊ: MO_HINH (mặc định — Mô hình m3/chuyến; với hàng bùn = Bùn nguyên khối) hoặc
-- BUN_KR (Bùn khối rời m3/chuyến theo chủng loại xe).
ALTER TABLE IF EXISTS model_periods ADD COLUMN IF NOT EXISTS value_kind varchar(20) NOT NULL DEFAULT 'MO_HINH';
