-- 2026-12-25 (chủ dự án): danh mục HS Than (CN-NK) chọn SPNT/CN TRƯỚC, rồi mới đến các điều kiện bên dưới.
-- Dòng nào chưa chọn SPNT/CN được engine hiểu là Than_CN (đúng hành vi cũ), nên thêm cột không làm đổi kết quả nào đã có.
ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS acceptance_product_id BIGINT REFERENCES acceptance_products(id);
-- Gán sẵn Than_CN cho các dòng HS Than đang có để màn danh mục hiện đúng giá trị.
UPDATE fuel_norm_factors f
   SET acceptance_product_id = (SELECT a.id FROM acceptance_products a WHERE a.code = 'Than_CN' LIMIT 1)
 WHERE f.kind = 'COAL_CN_NK' AND f.acceptance_product_id IS NULL;
