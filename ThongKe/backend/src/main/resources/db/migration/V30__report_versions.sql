-- 2026-12-12 (chủ dự án): bấm Lưu ở màn Báo cáo thì tạo MỘT PHIÊN BẢN báo cáo (Ver.01, 02… theo thứ tự tạo trong từng tháng) để
-- xem / sửa / xóa lại. Mỗi bản giữ chữ + người ký (data) và ảnh chụp số liệu + bộ lọc lúc lưu (snapshot). An toàn chạy lại.
CREATE SEQUENCE IF NOT EXISTS public.report_version_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.report_versions (
    id bigint NOT NULL,
    report_key character varying(60) NOT NULL,
    period character varying(7) NOT NULL,
    version integer NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    snapshot jsonb DEFAULT '{}'::jsonb NOT NULL,
    created_by_name character varying(255),
    created_at timestamp(6) without time zone NOT NULL,
    updated_at timestamp(6) without time zone,
    CONSTRAINT report_versions_pkey PRIMARY KEY (id),
    CONSTRAINT uk_report_version UNIQUE (report_key, period, version)
);

CREATE INDEX IF NOT EXISTS idx_report_versions_key_created ON public.report_versions (report_key, created_at DESC);
