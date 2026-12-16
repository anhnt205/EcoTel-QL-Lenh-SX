-- 2026-12-17 (chủ dự án, file so_t_cd.xlsx: "tạo 1 báo cáo Soát CĐ để kéo được các thông tin như file"): đầu báo cáo "Soát CĐ" — bảng gom theo Máy xúc / Ca / Nơi nhận tải /
-- Tầng nhận / Tầng dỡ / Nơi dỡ tải / Chủng loại hàng / CĐ toàn tuyến / Nâng tải / Chênh cao thanh toán NL, cộng số chuyến (dựng bằng Báo cáo động, bố cục sẵn
-- theo mã 'SOAT-CD' ở giao diện). An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'SOAT-CD', 'Soát CĐ', 'Báo cáo động (tùy chỉnh)',
       'Soát cung độ: số chuyến theo máy xúc, ca, nơi nhận / dỡ tải, tầng, chủng loại hàng, cung độ, nâng tải, chênh cao thanh toán nhiên liệu', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = 'SOAT-CD');
