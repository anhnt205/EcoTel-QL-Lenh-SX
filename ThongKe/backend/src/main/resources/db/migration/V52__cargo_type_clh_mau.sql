-- Chủng loại hàng chọn thêm CLH mẫu 4a / CLH mẫu 5a (2026-12-21) — khoá ngoại vào hai danh mục vừa tạo (V51).
ALTER TABLE public.cargo_types ADD COLUMN IF NOT EXISTS clh_mau_4a_id bigint;
ALTER TABLE public.cargo_types ADD COLUMN IF NOT EXISTS clh_mau_5a_id bigint;
ALTER TABLE public.cargo_types ADD CONSTRAINT fk_cargo_types_clh_mau_4a FOREIGN KEY (clh_mau_4a_id) REFERENCES public.clh_mau_4a_items (id);
ALTER TABLE public.cargo_types ADD CONSTRAINT fk_cargo_types_clh_mau_5a FOREIGN KEY (clh_mau_5a_id) REFERENCES public.clh_mau_5a_items (id);
