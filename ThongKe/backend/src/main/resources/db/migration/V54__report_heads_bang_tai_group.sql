-- 2026-12-22 (chủ dự án: "cho 3 báo cáo này thuộc nhóm Băng tải"): Khối lượng đất đá đổ vào bunke băng tải, Đá xúc ra khỏi bunke băng tải,
-- Tổng hợp số liệu thống kê băng tải về chung một nhóm "Băng tải" ở Danh sách báo cáo (trước là 3 nhóm riêng).
UPDATE report_heads SET group_name = 'Băng tải', updated_at = now()
WHERE code IN ('BANG-TAI', 'XUC-RA-BUNKE', 'TK-BANG-TAI');
