-- 2026-12-12 (chủ dự án gửi mẫu "2026-T10-TH SỐ TK BĂNG TẢI.xlsx": mỗi sheet một tháng → một báo cáo, tháng chọn bằng ô lọc).
-- Giao diện nhận ra mẫu theo MÃ 'TK-BANG-TAI'. Có sẵn đầu báo cáo tên chứa "thống kê" và "băng tải" (không phải Băng tải – Bản kê) thì gán mã
-- cho nó, giữ nguyên tên; chưa có thì thêm mới. An toàn chạy lại.
UPDATE public.report_heads
SET code = 'TK-BANG-TAI', updated_at = now()
WHERE id = (
    SELECT id FROM public.report_heads
    WHERE code NOT IN ('BANG-TAI', 'XUC-RA-BUNKE') AND lower(name) LIKE '%thống kê%' AND lower(name) LIKE '%băng tải%'
    ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'TK-BANG-TAI');

INSERT INTO public.report_heads (id, code, name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'TK-BANG-TAI', 'Tổng hợp số liệu thống kê băng tải', 'Sản lượng đất đá đổ bunke băng tải (m3) theo máy xúc, chủng loại hàng và ngày', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'TK-BANG-TAI');
