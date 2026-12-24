-- 2026-12-24 (chủ dự án: "2 hệ số kia thì theo từng tháng nhé, sẽ gồm 1 số tính từ phần mềm, user vào tự nhập số tự nhập (bạn gen tự động
-- theo từng tháng)"): danh mục Hệ số trừ đá / Hệ số than nhập kho tự tạo một dòng cho mỗi tháng có kết quả sản lượng NKSXLĐ, số tự nhập để trống
-- tới khi user nhập → các cột số tự nhập phải cho phép NULL. Bảng do Hibernate ddl-auto dựng nên dùng IF EXISTS (CSDL mới: bảng chưa có, Hibernate
-- tạo sau với cột đã cho phép NULL).
ALTER TABLE IF EXISTS coal_coefficients ALTER COLUMN kcs DROP NOT NULL;
ALTER TABLE IF EXISTS coal_coefficients ALTER COLUMN than_tke_tru_da DROP NOT NULL;
ALTER TABLE IF EXISTS rock_deduction_coefficients ALTER COLUMN rock_ton DROP NOT NULL;
