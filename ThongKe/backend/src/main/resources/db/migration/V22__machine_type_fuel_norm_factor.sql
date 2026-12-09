-- 2026-12-09 (chủ dự án: "với chủng loại máy khoan thêm cho tôi trường nhập Hệ số định mức nhiên liệu"):
-- cột nhập tay trên danh mục Chủng loại máy; trống = chưa khai (không có giá trị mặc định).
ALTER TABLE machine_types ADD COLUMN IF NOT EXISTS fuel_norm_factor numeric(19,6);
