-- Mô hình theo Khu vực xúc: thêm cột khu vực (NULL = áp cho mọi khu vực; bản ghi cũ giữ NULL).
ALTER TABLE public.model_periods ADD COLUMN IF NOT EXISTS excavation_area_id bigint;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'fk_model_periods_excavation_area') THEN
        ALTER TABLE public.model_periods
            ADD CONSTRAINT fk_model_periods_excavation_area FOREIGN KEY (excavation_area_id) REFERENCES public.excavation_areas(id);
    END IF;
END $$;

CREATE INDEX IF NOT EXISTS ix_model_period_area_lookup
    ON public.model_periods USING btree (cargo_type_id, excavation_area_id, effective_from, effective_to);
