-- 2026-12-22 (chủ dự án): nhóm "BÁO CÁO SẢN LƯỢNG ĐÚNG NGÀY gửi KSX" "đổi thành Báo cáo sản lượng gửi ĐKSX, gồm báo cáo PA,
-- Báo cáo khai thác, Vận chuyển nội bộ, Theo dõi xúc bùn moong - CN".
UPDATE report_heads SET group_name = 'Báo cáo sản lượng gửi ĐKSX', updated_at = now()
WHERE code IN ('KSX-P-A', 'KSX-BC-KHAI-THAC', 'KSX-VAN-CHUYEN-NOI-BO', 'KSX-BUN-MOONG-CN');
UPDATE report_heads SET name = 'PA', updated_at = now() WHERE code = 'KSX-P-A';
UPDATE report_heads SET name = 'Báo cáo khai thác', updated_at = now() WHERE code = 'KSX-BC-KHAI-THAC';
UPDATE report_heads SET name = 'Vận chuyển nội bộ', updated_at = now() WHERE code = 'KSX-VAN-CHUYEN-NOI-BO';
UPDATE report_heads SET name = 'Theo dõi xúc bùn moong - CN', updated_at = now() WHERE code = 'KSX-BUN-MOONG-CN';
