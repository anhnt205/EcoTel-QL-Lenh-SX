-- 2026-12-23 (chủ dự án): nhóm "CÁC BÁO CÁO NTNL KHAI THAC" "sửa thành nhóm Biên bản nghiệm thu nhiên liệu Khai thác. Bên dưới là
-- Công trường STTT, Công trường Khoan, Cơ khí cầu đường, Công trường khai thác 1, 2, 3, Báo cáo quyết toán nhiên liệu Khai thác".
-- (Thứ tự trong nhóm xếp ở giao diện — frontend/src/modules/report/headOrder.ts; id / số thứ tự của từng biểu giữ nguyên.)
UPDATE report_heads SET group_name = 'Biên bản nghiệm thu nhiên liệu Khai thác', updated_at = now()
WHERE code IN ('NTNL-CTR-STTT', 'NTNL-CT-KHOAN', 'NTNL-CKCD', 'NTNL-CTR-KT1', 'NTNL-CTR-KT2', 'NTNL-CT-KT3', 'NTNL-TONG-HOP-DNMM');
UPDATE report_heads SET name = 'Công trường STTT', updated_at = now() WHERE code = 'NTNL-CTR-STTT';
UPDATE report_heads SET name = 'Công trường Khoan', updated_at = now() WHERE code = 'NTNL-CT-KHOAN';
UPDATE report_heads SET name = 'Cơ khí cầu đường', updated_at = now() WHERE code = 'NTNL-CKCD';
UPDATE report_heads SET name = 'Công trường khai thác 1', updated_at = now() WHERE code = 'NTNL-CTR-KT1';
UPDATE report_heads SET name = 'Công trường khai thác 2', updated_at = now() WHERE code = 'NTNL-CTR-KT2';
UPDATE report_heads SET name = 'Công trường khai thác 3', updated_at = now() WHERE code = 'NTNL-CT-KT3';
UPDATE report_heads SET name = 'Báo cáo quyết toán nhiên liệu Khai thác', updated_at = now() WHERE code = 'NTNL-TONG-HOP-DNMM';

-- 2026-12-23 (chủ dự án): nhóm "CÁC BÁO CÁO NLTH + Ngthu Vận tải" → "nhóm Biên bản nghiệm thu nhiên liệu Vận tải gồm Bảng tổng hợp sản lượng tháng,
-- Hệ số ngày mưa, Chênh lệch trắc địa, Quyết toán nhiên liệu Phân xưởng vận tải 1, 4, 5, 6, 9, Báo cáo quyết toán nhiên liệu Vận tải".
UPDATE report_heads SET group_name = 'Biên bản nghiệm thu nhiên liệu Vận tải', updated_at = now()
WHERE code IN ('NLTH-SAN-LUONG', 'NLTH-HS-NGAY-MUA', 'NLTH-CHENH-LECH-TDIA', 'NLTH-QTNL-VT1', 'NLTH-QTNL-VT4', 'NLTH-QTNL-VT5', 'NLTH-QTNL-VT6', 'NLTH-QTNL-VT9', 'NLTH-THNL-NGTHU');
UPDATE report_heads SET name = 'Bảng tổng hợp sản lượng tháng', updated_at = now() WHERE code = 'NLTH-SAN-LUONG';
UPDATE report_heads SET name = 'Hệ số ngày mưa', updated_at = now() WHERE code = 'NLTH-HS-NGAY-MUA';
UPDATE report_heads SET name = 'Chênh lệch trắc địa', updated_at = now() WHERE code = 'NLTH-CHENH-LECH-TDIA';
UPDATE report_heads SET name = 'Quyết toán nhiên liệu Phân xưởng vận tải 1', updated_at = now() WHERE code = 'NLTH-QTNL-VT1';
UPDATE report_heads SET name = 'Quyết toán nhiên liệu Phân xưởng vận tải 4', updated_at = now() WHERE code = 'NLTH-QTNL-VT4';
UPDATE report_heads SET name = 'Quyết toán nhiên liệu Phân xưởng vận tải 5', updated_at = now() WHERE code = 'NLTH-QTNL-VT5';
UPDATE report_heads SET name = 'Quyết toán nhiên liệu Phân xưởng vận tải 6', updated_at = now() WHERE code = 'NLTH-QTNL-VT6';
UPDATE report_heads SET name = 'Quyết toán nhiên liệu Phân xưởng vận tải 9', updated_at = now() WHERE code = 'NLTH-QTNL-VT9';
UPDATE report_heads SET name = 'Báo cáo quyết toán nhiên liệu Vận tải', updated_at = now() WHERE code = 'NLTH-THNL-NGTHU';
