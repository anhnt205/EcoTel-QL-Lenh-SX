-- 2026-12-19 (chủ dự án, qua phiên Lệnh): "Đưa thành một mục riêng báo cáo thống kê nhé. Nhóm mục báo cáo hiện tại lại để không làm mất."
-- 13 biểu Bảng 5 HĐ 9197 (V45 thêm vào Đầu báo cáo) chuyển sang mục menu riêng "Báo cáo thống kê" — danh sách nằm trong mã giao diện
-- (modules/report/stat/statReports.ts), không còn ở report_heads. Xoá đúng 13 dòng V45 đã thêm để mục Báo cáo cũ trở lại như trước.
-- (Không sửa V45 — đã chạy trên máy chủ.) An toàn chạy lại.
DELETE FROM public.report_heads WHERE code IN (
    'HD9197-1.1', 'HD9197-1.2', 'HD9197-1.3', 'HD9197-1.4', 'HD9197-1.5', 'HD9197-1.6', 'HD9197-1.7', 'HD9197-1.8',
    'HD9197-2.1', 'HD9197-2.2', 'HD9197-2.3', 'HD9197-2.4', 'HD9197-2.5');
