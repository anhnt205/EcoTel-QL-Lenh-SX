-- 2026-12-11 (chủ dự án: "tiêu đề, các chữ bên ngoài bảng bạn để động ... thành phần kí cũng để động, chọn người"). Chữ và người ký
-- của một báo cáo, lưu theo tháng. An toàn chạy lại.
CREATE SEQUENCE IF NOT EXISTS public.report_document_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.report_documents (
    id bigint NOT NULL,
    report_key character varying(60) NOT NULL,
    period character varying(7) NOT NULL,
    data jsonb DEFAULT '{}'::jsonb NOT NULL,
    updated_by_name character varying(255),
    updated_at timestamp(6) without time zone,
    CONSTRAINT report_documents_pkey PRIMARY KEY (id),
    CONSTRAINT uk_report_document UNIQUE (report_key, period)
);
