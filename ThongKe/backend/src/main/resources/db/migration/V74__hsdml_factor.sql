-- 2026-12-28 (chủ dự án): danh mục HSDML (khoá Chủng loại xe (NL) + Hạng xe + Phân loại; hệ số KC / CS) và các cột nhiên liệu
-- sau cột Trắc địa ở Sản lượng thống kê. NLĐM đã ĐCHS theo tháng = HSDML × Tổng NLĐM hiện hành_Ngthu (cột EF của sheet tinh toan).
ALTER TABLE fuel_norm_factors DROP CONSTRAINT IF EXISTS fuel_norm_factors_kind_check;
ALTER TABLE fuel_norm_factors ADD CONSTRAINT fuel_norm_factors_kind_check
    CHECK (kind IN ('SEASON', 'VEHICLE_RANK', 'CAR_RENOVATION', 'COAL_CN_NK', 'BSNL', 'COAL_CONVERT', 'HSDML'));

ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS factor_cs numeric(19, 6);
ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS classification varchar(10);
ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS rank_letter varchar(10);
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS hsdml_factor numeric(19, 6);

-- 30 khoá đúng bảng EO:EQ của sheet tinh toan (tất cả KC = CS = 1); factor = KC, factor_cs = CS.
CREATE SEQUENCE IF NOT EXISTS fuel_norm_factor_seq START WITH 1 INCREMENT BY 50;
INSERT INTO fuel_norm_factors (id, kind, effective_from, effective_to, vehicle_type_match, rank_letter, classification,
                               factor, factor_cs, priority, created_at, updated_at)
SELECT nextval('fuel_norm_factor_seq'), 'HSDML', DATE '2020-01-01', DATE '2099-12-01', k.xe, k.hang, pl.loai, 1, 1, 0, now(), now()
FROM (VALUES ('CAT773E','C'), ('CAT777D','C'), ('CAT777','A'), ('CAT777','B'), ('CAT777E','B'), ('CAT777E','C'),
             ('HD465-7','C'), ('HD465-7R','C'), ('HD785-7','A'), ('HD785-7','B'), ('HD785-7','C'), ('ScaniaP340','C'),
             ('VOLVOA40G','A'), ('VOLVOA40G','B'), ('VOLVOA40F','C')) AS k(xe, hang)
CROSS JOIN (VALUES ('DAT'), ('Than')) AS pl(loai)
WHERE NOT EXISTS (SELECT 1 FROM fuel_norm_factors WHERE kind = 'HSDML');
