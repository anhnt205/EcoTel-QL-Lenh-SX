-- 2026-12-12 (chủ dự án: "thiết kế để dạng danh sách báo cáo, chứ không để tab thế"): báo cáo "Băng tải – Bản kê" là một dòng trong
-- danh sách báo cáo; giao diện nhận ra nội dung theo MÃ 'BANG-TAI'. An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'BANG-TAI', 'Băng tải – Bản kê', 'Khối lượng đất đá đổ vào bunke băng tải, theo nhóm vỉa', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'BANG-TAI');
