-- 2026-12-12 (chủ dự án: "tiếp tục đến báo cáo thứ 2, làm y vậy chỉ khác mẫu báo cáo", kèm file Excel mẫu "đá xúc ra khỏi bunke băng tải").
-- Giao diện nhận ra mẫu theo MÃ 'XUC-RA-BUNKE'. Nếu người dùng đã tạo sẵn một đầu báo cáo có chữ "bunke" trong TÊN (không phải Băng tải – Bản kê)
-- thì gán mã này cho nó, GIỮ NGUYÊN tên; chưa có thì thêm mới. Không đụng tới đầu báo cáo khác. An toàn chạy lại.
UPDATE public.report_heads
SET code = 'XUC-RA-BUNKE', updated_at = now()
WHERE id = (
    SELECT id FROM public.report_heads
    WHERE code <> 'BANG-TAI' AND lower(name) LIKE '%bunke%'
    ORDER BY id LIMIT 1)
  AND NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'XUC-RA-BUNKE');

INSERT INTO public.report_heads (id, code, name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'XUC-RA-BUNKE', 'Đá xúc ra khỏi bunke băng tải', 'Tổng hợp sản lượng đá xúc ra khỏi bunke băng tải, xe Cao Sơn vận chuyển ra bãi thải', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'XUC-RA-BUNKE');
