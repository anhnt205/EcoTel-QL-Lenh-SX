-- Danh mục CLH mẫu 5a / CLH mẫu 4a (2026-12-21): Mã, Tên, Ghi chú — cùng khuôn với TTL CLH.
CREATE SEQUENCE IF NOT EXISTS public.clh_mau_5a_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE IF NOT EXISTS public.clh_mau_5a_items (
    id bigint NOT NULL PRIMARY KEY,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT uk_clh_mau_5a_code UNIQUE (code)
);

CREATE SEQUENCE IF NOT EXISTS public.clh_mau_4a_seq START WITH 1 INCREMENT BY 50;
CREATE TABLE IF NOT EXISTS public.clh_mau_4a_items (
    id bigint NOT NULL PRIMARY KEY,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT uk_clh_mau_4a_code UNIQUE (code)
);
