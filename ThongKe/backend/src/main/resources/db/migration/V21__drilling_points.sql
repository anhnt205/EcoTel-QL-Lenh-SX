-- 2026-12-09 (chủ dự án: "thêm danh mục Vị trí khoan vào nhóm Vị trí, gồm Mã vị trí khoan, Vị trí khoan, Ghi chú").
-- Cùng khuôn bảng pickup_points (Nơi chất tải): mã duy nhất, tên, ghi chú.
CREATE SEQUENCE IF NOT EXISTS public.drilling_point_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.drilling_points (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT drilling_points_pkey PRIMARY KEY (id),
    CONSTRAINT uk_drilling_point_code UNIQUE (code)
);
