-- 2026-12-12 (chủ dự án gửi "Biên bản nghiệm thu CTPX.xls", sheet T10 "BÁO CÁO CÁC CHỈ TIÊU KHỐI LƯỢNG THỰC HIỆN").
-- Giao diện nhận ra mẫu theo MÃ 'BBNT-CTPX-CHI-TIEU'. An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'BBNT-CTPX-CHI-TIEU', 'Các chỉ tiêu khối lượng thực hiện', 'Biên bản nghiệm thu CTPX',
       'Bốc xúc theo đơn vị xúc (KT1, KT2, KT3, CKCĐ, STTT) và vận chuyển theo PXVT: than, đất sản xuất, đất PA, đất công nghệ; quy tắc lấy số liệu của từng dòng chọn được', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'BBNT-CTPX-CHI-TIEU');
