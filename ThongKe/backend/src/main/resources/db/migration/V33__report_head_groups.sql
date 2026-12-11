-- 2026-12-12 (chủ dự án: "đổ theo dạng cây: dòng đầu là Tên file (Nhóm báo cáo), đổ xuống là tên các sheet (báo cáo), đổ xuống nữa là các version").
-- Thêm cột nhóm báo cáo cho đầu báo cáo, gán nhóm cho 3 báo cáo đã có, và dựng sẵn đầu báo cáo cho từng sheet (đang hiện) của 3 file mẫu
-- mới (bảng số liệu của từng sheet làm sau). Chủ dự án sẽ tự gom lại theo đối tượng xem bằng cách sửa cột "Nhóm báo cáo" ở màn Quản lý.
-- An toàn chạy lại.
ALTER TABLE public.report_heads ADD COLUMN IF NOT EXISTS group_name character varying(255);

UPDATE public.report_heads SET group_name = 'Băng tải – bản kê' WHERE code = 'BANG-TAI' AND group_name IS NULL;
UPDATE public.report_heads SET group_name = 'Đá xúc ra khỏi bunke băng tải' WHERE code = 'XUC-RA-BUNKE' AND group_name IS NULL;
UPDATE public.report_heads SET group_name = '2026-T10 TH SỐ TK BĂNG TẢI' WHERE code = 'TK-BANG-TAI' AND group_name IS NULL;

INSERT INTO public.report_heads (id, code, name, group_name, note, created_at, updated_at)
SELECT nextval('public.report_head_seq'), v.code, v.name, v.grp, 'Dựng từ sheet "' || v.name || '" của file mẫu "' || v.grp || '"; bảng số liệu làm sau', now(), now()
FROM (VALUES
    ('KSX-BC-KHAI-THAC',      'BC KHAI THÁC',                 'BÁO CÁO SẢN LƯỢNG ĐÚNG NGÀY gửi KSX'),
    ('KSX-VAN-CHUYEN-NOI-BO', 'VẬN CHUYỂN NỘI BỘ',            'BÁO CÁO SẢN LƯỢNG ĐÚNG NGÀY gửi KSX'),
    ('KSX-P-A',               'P-A',                          'BÁO CÁO SẢN LƯỢNG ĐÚNG NGÀY gửi KSX'),
    ('NLTH-SAN-LUONG',        'Sản lượng',                    'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-THNL-NGTHU',       'THNL_Ngthu',                   'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-CHENH-LECH-TDIA',  'Chenh lech TDia',              'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-HS-NGAY-MUA',      'HS ngày mưa',                  'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT1',         'QTNL-VT1',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT3',         'QTNL-VT3',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT4',         'QTNL-VT4',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT5',         'QTNL-VT5',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT6',         'QTNL-VT6',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NLTH-QTNL-VT9',         'QTNL-VT9',                     'CÁC BÁO CÁO NLTH + Ngthu Vận tải tháng 9'),
    ('NTNL-TONG-HOP-DNMM',    'TONG HOP + DNMM',              'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CT-KHOAN',         'CT Khoan',                     'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CT-KT3',           'CT KT3',                       'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CTR-KT1',          'CTr KT-1',                     'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CTR-KT2',          'Ctr KT2',                      'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CTR-STTT',         'Ctr STTT',                     'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9'),
    ('NTNL-CKCD',             'CKCĐ',                         'CÁC BÁO CÁO NTNL KHAI THAC Tháng 9')
) AS v(code, name, grp)
WHERE NOT EXISTS (SELECT 1 FROM public.report_heads h WHERE h.code = v.code);
