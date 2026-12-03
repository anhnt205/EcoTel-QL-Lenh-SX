-- 2026-12-03 (chủ dự án: "thêm cho tôi cột Người nhập chuyến ở cuối bảng nhé (thẻ lương - Tên)",
-- "ai nhập thì người đó mới được phép chỉnh sửa", "áp dụng cho cả khai thác"):
-- mỗi chuyến Vận tải / Khai thác ghi tài khoản đã nhập. Chuyến cũ để trống (trước đây không ghi lại).

ALTER TABLE IF EXISTS transport_report_trips ADD COLUMN IF NOT EXISTS created_by_id bigint;
ALTER TABLE IF EXISTS excavation_report_trips ADD COLUMN IF NOT EXISTS created_by_id bigint;

DO $$
BEGIN
    IF to_regclass('public.transport_report_trips') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_transport_trip_created_by') THEN
        ALTER TABLE transport_report_trips ADD CONSTRAINT fk_transport_trip_created_by
            FOREIGN KEY (created_by_id) REFERENCES users(id);
    END IF;
    IF to_regclass('public.excavation_report_trips') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_excavation_trip_created_by') THEN
        ALTER TABLE excavation_report_trips ADD CONSTRAINT fk_excavation_trip_created_by
            FOREIGN KEY (created_by_id) REFERENCES users(id);
    END IF;
END $$;
