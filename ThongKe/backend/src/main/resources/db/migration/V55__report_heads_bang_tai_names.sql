-- 2026-12-22 (chủ dự án): đổi tên hai biểu nhóm Băng tải
--   biểu 02: "biểu 02 đổi tên file thành Tổng hợp sản lượng đá xúc khỏi bunke băng tải"
--   biểu 03: "biểu 03 là Tổng hợp số liệu thống kê sản lượng đất đá đổ vào bunke băng tải"
UPDATE report_heads SET name = 'Tổng hợp sản lượng đá xúc khỏi bunke băng tải', updated_at = now() WHERE code = 'XUC-RA-BUNKE';
UPDATE report_heads SET name = 'Tổng hợp số liệu thống kê sản lượng đất đá đổ vào bunke băng tải', updated_at = now() WHERE code = 'TK-BANG-TAI';
