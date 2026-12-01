-- Tỷ trọng (QA) và Tỷ trọng (không QA) không bắt buộc nhập đủ cả hai: cho phép NULL.
ALTER TABLE public.density_parameters ALTER COLUMN density_dry DROP NOT NULL;
ALTER TABLE public.density_parameters ALTER COLUMN density_wet DROP NOT NULL;
