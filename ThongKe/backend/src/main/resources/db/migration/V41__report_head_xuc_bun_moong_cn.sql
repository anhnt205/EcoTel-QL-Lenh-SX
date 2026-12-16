-- 2026-12-17 (chủ dự án: biểu "Theo dõi xúc bùn moong - CN": lọc theo nơi nhận tải có chữ PA.BUN và chủng loại hàng đuôi CN, kéo số theo máy xúc).
-- Thêm đầu báo cáo dựng từ bảng tính (mô hình bảng ở frontend/.../sheet/models/KSX-BUN-MOONG-CN.json). An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'KSX-BUN-MOONG-CN', 'Theo dõi xúc bùn moong - CN', 'BÁO CÁO SẢN LƯỢNG ĐÚNG NGÀY gửi KSX',
       'Biểu theo mẫu của chủ dự án: vỉa/kho có chữ PA.BUN, chủng loại hàng đuôi CN; số kéo từ kết quả tính sản lượng theo máy xúc', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = 'KSX-BUN-MOONG-CN');
