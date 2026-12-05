-- 2026-12-05 (chủ dự án: "khi xoá danh mục thì ở những chỗ có sử dụng dữ liệu phải được giữ nguyên, chỉ trường hợp đổi nội
-- dung dữ liệu thì mới ăn theo, để có tính lưu vết"): xoá mềm KHÔNG còn gắn hậu tố "(đã xoá #id)" vào mã / tên nữa.
-- Trả lại mã / tên gốc cho các mục đã xoá trước đây — chỉ khi chưa có mục khác đang dùng lại đúng mã / tên đó.
DO $$
DECLARE
    r   record;
    col text;
    val text;
BEGIN
    FOR r IN SELECT table_name, record_id, original_code, original_name FROM catalog_deletions LOOP
        IF to_regclass(r.table_name) IS NULL THEN
            CONTINUE;
        END IF;
        FOREACH col IN ARRAY ARRAY['code', 'name'] LOOP
            val := CASE col WHEN 'code' THEN r.original_code ELSE r.original_name END;
            IF val IS NULL OR NOT EXISTS (
                SELECT 1 FROM information_schema.columns
                WHERE table_schema = current_schema() AND table_name = r.table_name AND column_name = col
                  AND (data_type LIKE '%char%' OR data_type = 'text')) THEN
                CONTINUE;
            END IF;
            EXECUTE format('UPDATE %I x SET %I = $1 WHERE x.id = $2 AND x.%I = $3 '
                           || 'AND NOT EXISTS (SELECT 1 FROM %I y WHERE y.%I = $1 AND y.id <> $2)',
                           r.table_name, col, col, r.table_name, col)
                USING val, r.record_id, val || ' (đã xoá #' || r.record_id || ')';
        END LOOP;
    END LOOP;
END $$;
