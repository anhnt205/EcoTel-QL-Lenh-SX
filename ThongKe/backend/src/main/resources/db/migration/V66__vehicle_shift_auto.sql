-- 2026-12-27 (chủ dự án): "Ca xe sẽ được tính tự động: số xe đó trong ca đó chạy thì tính là 1 — xe 921 chạy 3 chuyến (3 dòng) trong
-- 1 ca/ngày thì là 1 ca xe, nhập số 1 vào dòng đầu tiên". Dòng đầu = chuyến có id nhỏ nhất của (ngày, ca, xe); các dòng sau để trống.
-- Dòng DaXit.NK (dòng đá tự sinh) không bao giờ mang Ca xe. Trigger giữ giá trị này đúng ở MỌI đường ghi (nhập tay, import Excel,
-- sửa/xoá chuyến, đổi ngày/ca/xe của phiếu) — ứng dụng không phải gọi gì thêm.

CREATE OR REPLACE FUNCTION tk_vs_refresh_groups(p_d date[], p_s bigint[], p_v bigint[]) RETURNS void
LANGUAGE sql AS $$
    UPDATE transport_report_trips t SET vehicle_shift = x.nv
    FROM (
        SELECT y.id,
               CASE WHEN y.rn = 1 AND NOT y.is_twin THEN 1::smallint ELSE NULL END AS nv
        FROM (
            SELECT t2.id,
                   (c.code IS NOT NULL AND upper(btrim(c.code)) = 'DAXIT.NK') AS is_twin,
                   row_number() OVER (PARTITION BY k.d, k.s, k.v
                                      ORDER BY (c.code IS NOT NULL AND upper(btrim(c.code)) = 'DAXIT.NK'), t2.id) AS rn
            FROM (SELECT DISTINCT d, s, v FROM unnest(p_d, p_s, p_v) AS u(d, s, v)) k
            JOIN transport_reports r ON r.report_date = k.d AND r.shift_id = k.s AND r.vehicle_id = k.v
            JOIN transport_report_trips t2 ON t2.transport_report_id = r.id
            LEFT JOIN cargo_types c ON c.id = t2.cargo_type_id
        ) y
    ) x
    WHERE t.id = x.id AND t.vehicle_shift IS DISTINCT FROM x.nv
$$;

-- Trigger trên chuyến: nhóm (ngày, ca, xe) của các chuyến vừa thêm / sửa / xoá
CREATE OR REPLACE FUNCTION tk_vs_trg_trips() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF; -- chính lệnh cập nhật Ca xe bên dưới sẽ kích hoạt lại trigger
    IF TG_OP = 'INSERT' THEN
        PERFORM tk_vs_refresh_groups(array_agg(g.d), array_agg(g.s), array_agg(g.v))
        FROM (SELECT DISTINCT r.report_date AS d, r.shift_id AS s, r.vehicle_id AS v
              FROM nt JOIN transport_reports r ON r.id = nt.transport_report_id) g;
    ELSIF TG_OP = 'DELETE' THEN
        PERFORM tk_vs_refresh_groups(array_agg(g.d), array_agg(g.s), array_agg(g.v))
        FROM (SELECT DISTINCT r.report_date AS d, r.shift_id AS s, r.vehicle_id AS v
              FROM ot JOIN transport_reports r ON r.id = ot.transport_report_id) g;
    ELSE
        PERFORM tk_vs_refresh_groups(array_agg(g.d), array_agg(g.s), array_agg(g.v))
        FROM (SELECT DISTINCT r.report_date AS d, r.shift_id AS s, r.vehicle_id AS v
              FROM (SELECT transport_report_id FROM ot UNION SELECT transport_report_id FROM nt) q
              JOIN transport_reports r ON r.id = q.transport_report_id) g;
    END IF;
    RETURN NULL;
END $$;

-- Trigger trên phiếu: đổi ngày / ca / xe của phiếu, hoặc xoá phiếu → tính lại cả nhóm cũ lẫn nhóm mới
CREATE OR REPLACE FUNCTION tk_vs_trg_reports() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
    IF pg_trigger_depth() > 1 THEN RETURN NULL; END IF;
    IF TG_OP = 'DELETE' THEN
        PERFORM tk_vs_refresh_groups(array_agg(g.d), array_agg(g.s), array_agg(g.v))
        FROM (SELECT DISTINCT report_date AS d, shift_id AS s, vehicle_id AS v FROM ot) g;
    ELSE
        PERFORM tk_vs_refresh_groups(array_agg(g.d), array_agg(g.s), array_agg(g.v))
        FROM (SELECT report_date AS d, shift_id AS s, vehicle_id AS v FROM ot
              UNION SELECT report_date, shift_id, vehicle_id FROM nt) g;
    END IF;
    RETURN NULL;
END $$;

-- Điền sẵn cho toàn bộ dữ liệu hiện có (trước khi gắn trigger)
UPDATE transport_report_trips t SET vehicle_shift = x.nv
FROM (
    SELECT y.id, CASE WHEN y.rn = 1 AND NOT y.is_twin THEN 1::smallint ELSE NULL END AS nv
    FROM (
        SELECT t2.id,
               (c.code IS NOT NULL AND upper(btrim(c.code)) = 'DAXIT.NK') AS is_twin,
               row_number() OVER (PARTITION BY r.report_date, r.shift_id, r.vehicle_id
                                  ORDER BY (c.code IS NOT NULL AND upper(btrim(c.code)) = 'DAXIT.NK'), t2.id) AS rn
        FROM transport_report_trips t2
        JOIN transport_reports r ON r.id = t2.transport_report_id
        LEFT JOIN cargo_types c ON c.id = t2.cargo_type_id
    ) y
) x
WHERE t.id = x.id AND t.vehicle_shift IS DISTINCT FROM x.nv;

DROP TRIGGER IF EXISTS tk_vs_trips_ins ON transport_report_trips;
DROP TRIGGER IF EXISTS tk_vs_trips_upd ON transport_report_trips;
DROP TRIGGER IF EXISTS tk_vs_trips_del ON transport_report_trips;
DROP TRIGGER IF EXISTS tk_vs_reports_upd ON transport_reports;
DROP TRIGGER IF EXISTS tk_vs_reports_del ON transport_reports;

CREATE TRIGGER tk_vs_trips_ins AFTER INSERT ON transport_report_trips
    REFERENCING NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION tk_vs_trg_trips();
CREATE TRIGGER tk_vs_trips_upd AFTER UPDATE ON transport_report_trips
    REFERENCING OLD TABLE AS ot NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION tk_vs_trg_trips();
CREATE TRIGGER tk_vs_trips_del AFTER DELETE ON transport_report_trips
    REFERENCING OLD TABLE AS ot FOR EACH STATEMENT EXECUTE FUNCTION tk_vs_trg_trips();
CREATE TRIGGER tk_vs_reports_upd AFTER UPDATE ON transport_reports
    REFERENCING OLD TABLE AS ot NEW TABLE AS nt FOR EACH STATEMENT EXECUTE FUNCTION tk_vs_trg_reports();
CREATE TRIGGER tk_vs_reports_del AFTER DELETE ON transport_reports
    REFERENCING OLD TABLE AS ot FOR EACH STATEMENT EXECUTE FUNCTION tk_vs_trg_reports();
