-- 2026-12-28 (chủ dự án: "Để thời gian là Năm, chọn khu vực xúc, khóa, hệ số … làm giống Hệ số điều chỉnh NLDM, khác đầu số thôi"):
-- HSDML chuyển từ danh mục theo khoảng tháng (fuel_norm_factors) sang lưới theo NĂM, mã "HSDML", cột HS.CS / HS.KC — cùng cơ chế
-- với HS điều chỉnh NLĐM. Dữ liệu đang có được chép sang các năm đã có sản lượng (và 2026); bản cũ giữ ở bảng bak_fuel_norm_hsdml_v75.
CREATE TABLE IF NOT EXISTS bak_fuel_norm_hsdml_v75 AS SELECT * FROM fuel_norm_factors WHERE kind = 'HSDML';

CREATE TEMP TABLE tmp_hsdml ON COMMIT DROP AS
SELECT DISTINCT ON (y.y, k.row_key) y.y, k.row_key, k.factor AS kc, k.factor_cs AS cs
FROM (SELECT 2026 AS y
      UNION SELECT DISTINCT extract(year FROM production_date)::int FROM production_results WHERE production_date IS NOT NULL) y
JOIN (SELECT btrim(vehicle_type_match) || '_' || left(btrim(rank_letter), 1) || '_' || classification AS row_key,
             factor, factor_cs, effective_from, effective_to, id
      FROM fuel_norm_factors WHERE kind = 'HSDML') k
  ON k.effective_from <= make_date(y.y, 12, 31) AND k.effective_to >= make_date(y.y, 1, 1)
ORDER BY y.y, k.row_key, k.effective_from DESC, k.id DESC;

INSERT INTO matrix_definitions (id, code, name, row_axis_label, col_axis_label, value_label, col_source_path,
                                numeric_row_axis, numeric_col_axis, value_scale, note, effective_from, effective_to, created_at, updated_at)
SELECT nextval('matrix_definition_seq'), 'HSDML', 'HSDML', 'Chủng loại xe + hạng + phân loại', 'Khu vực xúc', 'hệ số', '/excavation-areas',
       false, false, 6, 'HSDML năm ' || t.y, make_date(t.y, 1, 1), make_date(t.y, 12, 31), now(), now()
FROM (SELECT DISTINCT y FROM tmp_hsdml) t
WHERE NOT EXISTS (SELECT 1 FROM matrix_definitions d WHERE d.code = 'HSDML' AND d.effective_from = make_date(t.y, 1, 1));

INSERT INTO matrix_axis_entries (id, axis, entry_key, label, sort_order, definition_id)
SELECT nextval('matrix_axis_entry_seq'), 'ROW', t.row_key, t.row_key, row_number() OVER (PARTITION BY t.y ORDER BY t.row_key), d.id
FROM tmp_hsdml t
JOIN matrix_definitions d ON d.code = 'HSDML' AND d.effective_from = make_date(t.y, 1, 1);

INSERT INTO matrix_axis_entries (id, axis, entry_key, label, sort_order, definition_id)
SELECT nextval('matrix_axis_entry_seq'), 'COL', c.k, c.label, c.ord, d.id
FROM matrix_definitions d
CROSS JOIN (VALUES ('HS.CS', 'HSDML — CS', 1), ('HS.KC', 'HSDML — KC', 2)) AS c(k, label, ord)
WHERE d.code = 'HSDML';

INSERT INTO matrix_cells (id, definition_id, row_key, col_key, value)
SELECT nextval('matrix_cell_seq'), d.id, t.row_key, v.col, v.val
FROM tmp_hsdml t
JOIN matrix_definitions d ON d.code = 'HSDML' AND d.effective_from = make_date(t.y, 1, 1)
CROSS JOIN LATERAL (VALUES ('HS.CS', t.cs), ('HS.KC', t.kc)) AS v(col, val)
WHERE v.val IS NOT NULL;

DELETE FROM fuel_norm_factors WHERE kind = 'HSDML';
