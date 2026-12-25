-- 2026-12-25 (chủ dự án): gộp 3 tab HS Than (CN-NK) thành một; điều kiện Cung độ toàn tuyến chọn dấu (<, <=, >, >=).
-- Các dòng cũ đều là "cung độ NHỎ HƠN" nên gán dấu "<" — kết quả tính không đổi.
ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS distance_operator VARCHAR(2);
UPDATE fuel_norm_factors SET distance_operator = '<'
 WHERE kind = 'COAL_CN_NK' AND max_distance_km IS NOT NULL AND distance_operator IS NULL;
