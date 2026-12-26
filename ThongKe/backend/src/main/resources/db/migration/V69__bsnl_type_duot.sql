-- 2026-12-27: thêm loại BSNL "D.uot" (FuelBsnlType.DUOT).
-- Hibernate tạo CHECK theo danh sách giá trị enum lúc đó và ddl-auto=update KHÔNG sửa lại → thêm dòng Hệ số BSNL loại D.uot bị từ chối ("ngoài phạm vi cho phép").
ALTER TABLE fuel_norm_factors DROP CONSTRAINT IF EXISTS fuel_norm_factors_bsnl_type_check;
ALTER TABLE fuel_norm_factors ADD CONSTRAINT fuel_norm_factors_bsnl_type_check
    CHECK (bsnl_type IS NULL OR bsnl_type IN ('RODA', 'RAINY_DAY', 'SUPPLEMENTARY', 'MAINTENANCE', 'OTHER', 'SPNT', 'MUD', 'DUOT'));

-- Cột BSNL D.uot của kết quả sản lượng (cũng được Hibernate tự thêm; IF NOT EXISTS để chạy được ở cả hai thứ tự)
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS bsnl_duot numeric(19, 6);
