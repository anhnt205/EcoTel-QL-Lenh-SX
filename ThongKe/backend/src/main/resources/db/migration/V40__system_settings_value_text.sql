-- 2026-12-17 (chủ dự án: tiêu đề cột biểu Năng suất khoan "để dạng text nhập, có thể thêm xoá được", "3 nhóm phải giống nhau"):
-- mẫu cột lưu dùng chung trong system_settings (khoá 'layout.khoan.<tên>', giá trị JSON) — 500 ký tự không đủ → text.
ALTER TABLE system_settings ALTER COLUMN setting_value TYPE text;
