-- 2026-12-20 (chủ dự án, bảng rà soát mục H.13: "QTNL-VT3 (ko còn vận tải này bỏ)" — "bỏ vt này e nhé"):
-- Phân xưởng Vận tải 3 không còn → gỡ báo cáo "QTNL-VT3" (nhóm "CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9", V33 thêm) khỏi Đầu báo cáo.
-- Không bảng nào tham chiếu khoá ngoại tới report_heads; các bản đã lưu (nếu có) giữ nguyên theo mã báo cáo, thêm lại dòng này là xem lại được.
-- (Không sửa V33 — đã chạy trên máy chủ.) An toàn chạy lại.
DELETE FROM public.report_heads WHERE code = 'NLTH-QTNL-VT3';
