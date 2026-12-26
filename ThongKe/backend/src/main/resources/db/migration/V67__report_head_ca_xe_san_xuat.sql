-- 2026-12-27 (chủ dự án): "Tạo Báo cáo Ca xe sản xuất thuộc danh mục Biên bản nghiệm thu Vận tải, mẫu như tôi đưa" — bảng chéo: mỗi dòng một xe,
-- cột chia theo Ngày › Ca, ô = Số chuyến (frontend/src/modules/report/conveyor/unitViews.ts, khoá lưu "ca-xe-sx").
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'NLTH-CA-XE-SX', 'Ca xe sản xuất', 'Biên bản nghiệm thu nhiên liệu Vận tải',
       'Bảng chéo Số hiệu xe × Ngày › Ca (Số chuyến), lọc PXVT / loại hàng / khu vực xúc / SP nghiệm thu / Đất-Than', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = 'NLTH-CA-XE-SX');
