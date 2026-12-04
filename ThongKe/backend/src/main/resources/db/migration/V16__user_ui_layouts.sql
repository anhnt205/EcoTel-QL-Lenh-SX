-- 2026-12-04 — BỐ CỤC GIAO DIỆN THEO TỪNG TÀI KHOẢN (chủ dự án: "cho phép kéo thả các cột nhập liệu trong Nhập liệu khai thác và
-- Nhập liệu Vận tải (lưu lần cuối chứ không phải thoát ra là mất)", "lưu theo từng account, ai sắp xếp kéo thả sao thì lưu dấu
-- lại", "để sau họ vào không cần kéo thả lại", "kéo thứ tự nhé").
-- Một dòng = một tài khoản × một bảng (vd 'transport-flat-entry'); layout_value = JSON (thứ tự cột). Chỉ là tuỳ chọn hiển thị,
-- không phải dữ liệu nghiệp vụ.
CREATE TABLE IF NOT EXISTS user_ui_layouts (
    user_id      varchar(100) NOT NULL,
    layout_key   varchar(100) NOT NULL,
    layout_value text,
    updated_at   timestamp,
    PRIMARY KEY (user_id, layout_key)
);
