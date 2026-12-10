-- 2026-12-11 (chủ dự án: "Tạo menu Báo cáo cho tôi, để tôi tạo các đầu báo cáo"). Cùng khuôn seam_groups; an toàn chạy lại.
CREATE SEQUENCE IF NOT EXISTS public.report_head_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.report_heads (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT report_heads_pkey PRIMARY KEY (id),
    CONSTRAINT uk_report_head_code UNIQUE (code)
);
