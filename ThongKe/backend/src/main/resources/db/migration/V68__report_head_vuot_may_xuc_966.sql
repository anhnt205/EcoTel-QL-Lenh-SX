-- 2026-12-27 (chủ dự án): "làm báo cáo Vượt máy xúc (966) như ảnh" — m3 từng máy xúc theo ngày × ca so với ĐM xúc QĐ 966 (danh mục Năng suất xúc (966)).
-- Khoá lưu "vuot-may-xuc" (frontend/src/modules/report/conveyor/unitViews.ts, API /pivot/excavator-over).
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'NTNL-VUOT-MAY-XUC-966', 'Vượt máy xúc (966)', 'Biên bản nghiệm thu nhiên liệu Khai thác',
       'm3 từng máy xúc theo ngày × ca so với ĐM xúc QĐ 966 (danh mục Năng suất xúc (966)) theo chủng loại và hạng máy; m3 vượt = max(0, m3 − ĐM)', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = 'NTNL-VUOT-MAY-XUC-966');
