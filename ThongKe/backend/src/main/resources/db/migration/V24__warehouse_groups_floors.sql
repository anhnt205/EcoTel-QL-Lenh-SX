-- 2026-12-09 (chủ dự án: "Thêm danh mục Nhóm kho xuất, Nhóm kho nhập (giống Nhóm vỉa), danh mục Tầng nhập; ở Nơi nhận tải chọn thêm
-- Nhóm kho xuất; ở Nơi dỡ tải chọn thêm Nhóm kho nhập và Tầng nhập").
-- Ba bảng cùng khuôn seam_groups (mã duy nhất, tên, ghi chú) + các cột tham chiếu (nullable) ở receiving_points / unloading_points.
-- Viết an toàn chạy lại / DB do Hibernate dựng sẵn: IF NOT EXISTS / IF EXISTS và kiểm tra khoá ngoại trước khi thêm.
CREATE SEQUENCE IF NOT EXISTS public.warehouse_export_group_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS public.warehouse_import_group_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;
CREATE SEQUENCE IF NOT EXISTS public.import_floor_seq START WITH 1 INCREMENT BY 50 NO MINVALUE NO MAXVALUE CACHE 1;

CREATE TABLE IF NOT EXISTS public.warehouse_export_groups (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT warehouse_export_groups_pkey PRIMARY KEY (id),
    CONSTRAINT uk_warehouse_export_group_code UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS public.warehouse_import_groups (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT warehouse_import_groups_pkey PRIMARY KEY (id),
    CONSTRAINT uk_warehouse_import_group_code UNIQUE (code)
);

CREATE TABLE IF NOT EXISTS public.import_floors (
    id bigint NOT NULL,
    code character varying(255) NOT NULL,
    created_at timestamp(6) without time zone,
    name character varying(255) NOT NULL,
    note text,
    updated_at timestamp(6) without time zone,
    CONSTRAINT import_floors_pkey PRIMARY KEY (id),
    CONSTRAINT uk_import_floor_code UNIQUE (code)
);

ALTER TABLE IF EXISTS public.receiving_points
    ADD COLUMN IF NOT EXISTS warehouse_export_group_id bigint;
ALTER TABLE IF EXISTS public.unloading_points
    ADD COLUMN IF NOT EXISTS warehouse_import_group_id bigint,
    ADD COLUMN IF NOT EXISTS import_floor_id bigint;

DO $$
BEGIN
    IF to_regclass('public.receiving_points') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_receiving_point_warehouse_export_group') THEN
        ALTER TABLE public.receiving_points ADD CONSTRAINT fk_receiving_point_warehouse_export_group
            FOREIGN KEY (warehouse_export_group_id) REFERENCES public.warehouse_export_groups(id);
    END IF;
    IF to_regclass('public.unloading_points') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_unloading_point_warehouse_import_group') THEN
        ALTER TABLE public.unloading_points ADD CONSTRAINT fk_unloading_point_warehouse_import_group
            FOREIGN KEY (warehouse_import_group_id) REFERENCES public.warehouse_import_groups(id);
    END IF;
    IF to_regclass('public.unloading_points') IS NOT NULL
       AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_unloading_point_import_floor') THEN
        ALTER TABLE public.unloading_points ADD CONSTRAINT fk_unloading_point_import_floor
            FOREIGN KEY (import_floor_id) REFERENCES public.import_floors(id);
    END IF;
END $$;

-- Chỉ mục cho cột khoá ngoại (tra "đang dùng ở đâu" khi xoá nhóm/tầng + nối bảng khi lọc).
CREATE INDEX IF NOT EXISTS idx_receiving_points_warehouse_export_group ON public.receiving_points (warehouse_export_group_id);
CREATE INDEX IF NOT EXISTS idx_unloading_points_warehouse_import_group ON public.unloading_points (warehouse_import_group_id);
CREATE INDEX IF NOT EXISTS idx_unloading_points_import_floor ON public.unloading_points (import_floor_id);
