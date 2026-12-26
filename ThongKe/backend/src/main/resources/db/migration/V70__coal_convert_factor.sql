-- 2026-12-27 (chủ dự án): Hệ số THAN QUY ĐỔI — M3 than quy đổi = Tổng KLVC (tấn) ÷ hệ số (2,03), chỉ cho Phân loại Than;
-- M3 tính vượt = M3 than quy đổi nếu khác 0, không thì Tổng m3 (báo cáo Vượt máy xúc dùng số này).

-- 1) nhóm hệ số mới trong bảng fuel_norm_factors: Hibernate đã tạo CHECK theo danh sách enum cũ và ddl-auto=update không sửa lại
ALTER TABLE fuel_norm_factors DROP CONSTRAINT IF EXISTS fuel_norm_factors_kind_check;
ALTER TABLE fuel_norm_factors ADD CONSTRAINT fuel_norm_factors_kind_check
    CHECK (kind IN ('SEASON', 'VEHICLE_RANK', 'CAR_RENOVATION', 'COAL_CN_NK', 'BSNL', 'COAL_CONVERT'));

-- 2) cột kết quả sản lượng (cũng được Hibernate tự thêm; IF NOT EXISTS để chạy được ở cả hai thứ tự)
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS m3_coal_converted numeric(19, 6);
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS m3_excess numeric(19, 6);
ALTER TABLE production_results ADD COLUMN IF NOT EXISTS coal_convert_factor numeric(19, 6);

-- 3) dòng khởi tạo 2,03 (mọi thời gian) để báo cáo ra số ngay; người dùng sửa / thêm dòng ở danh mục "Hệ số than quy đổi".
--    id lấy nextval của dãy Hibernate (allocationSize 50): cả khối 50 số thuộc về lần lấy này, dùng số cuối khối nên không trùng id Hibernate cấp.
CREATE SEQUENCE IF NOT EXISTS fuel_norm_factor_seq START WITH 1 INCREMENT BY 50;
INSERT INTO fuel_norm_factors (id, kind, effective_from, effective_to, factor, priority, note, created_at, updated_at)
SELECT nextval('fuel_norm_factor_seq'), 'COAL_CONVERT', DATE '2020-01-01', DATE '2099-12-01', 2.03, 0,
       'Hệ số than quy đổi: M3 than quy đổi = Tổng KLVC (tấn) ÷ 2,03', now(), now()
WHERE NOT EXISTS (SELECT 1 FROM fuel_norm_factors WHERE kind = 'COAL_CONVERT');
