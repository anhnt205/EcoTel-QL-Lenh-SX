-- 2026-12-13 (chủ dự án: "clone sang 1 báo cáo riêng, đặt là Báo cáo động (tùy chỉnh)").
-- Bản nhân đôi của báo cáo "Các chỉ tiêu khối lượng thực hiện" để tự dựng bảng: tiêu đề, cột, dòng, rồi chọn từng cột / dòng lấy dữ liệu từ danh mục nào.
-- Giao diện nhận ra mẫu theo MÃ 'BAO-CAO-DONG-TUY-CHINH'. An toàn chạy lại.
INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), 'BAO-CAO-DONG-TUY-CHINH', 'Báo cáo động (tùy chỉnh)', 'Báo cáo động (tùy chỉnh)',
       'Tự dựng bảng: thêm / bớt / đổi tên cột và dòng, chọn từng cột và dòng lấy dữ liệu từ danh mục hoặc trường lọc nào của bảng Báo chuyến', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads WHERE code = 'BAO-CAO-DONG-TUY-CHINH');
