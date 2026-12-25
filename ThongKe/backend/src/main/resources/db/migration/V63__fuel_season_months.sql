-- 2026-12-26 (chủ dự án): Hệ số ĐMNL theo mùa chọn THÁNG trong năm (1..12) + hệ số, không chọn năm —
-- cứ đến tháng đó mỗi năm là áp hệ số của mùa. Cột season_months lưu các tháng, vd "6, 7, 8, 9".
-- Dòng cũ (theo khoảng tháng/năm) đổi sang các tháng trong năm mà khoảng đó phủ tới; khoảng thời gian của dòng mùa
-- được mở rộng toàn bộ (2000..2099) vì không còn dùng để lọc.
ALTER TABLE fuel_norm_factors ADD COLUMN IF NOT EXISTS season_months VARCHAR(60);

UPDATE fuel_norm_factors f
   SET season_months = m.months
  FROM (
        SELECT s.id, string_agg(s.mo::text, ', ' ORDER BY s.mo) AS months
          FROM (
                SELECT DISTINCT f2.id, extract(month FROM g)::int AS mo
                  FROM fuel_norm_factors f2,
                       LATERAL generate_series(f2.effective_from::timestamp, f2.effective_to::timestamp, interval '1 month') g
                 WHERE f2.kind = 'SEASON'
               ) s
         GROUP BY s.id
       ) m
 WHERE f.id = m.id AND f.kind = 'SEASON' AND f.season_months IS NULL;

UPDATE fuel_norm_factors
   SET effective_from = DATE '2000-01-01', effective_to = DATE '2099-12-01'
 WHERE kind = 'SEASON';
