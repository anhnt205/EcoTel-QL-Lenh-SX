-- Danh mục Hệ số Than TKE trừ đá / KCS có 2 LOẠI (2026-12-22, chủ dự án): 1 = chuyến khu vực xúc CS, 2 = chuyến khu vực xúc KC.
-- Các dòng đã có (T10, T11/2026) đang áp cho than CS → loại 1. Không chồng lấn thời gian TRONG CÙNG loại (kiểm ở tầng dịch vụ).
ALTER TABLE public.coal_coefficients ADD COLUMN IF NOT EXISTS coefficient_type varchar(10) NOT NULL DEFAULT '1';
