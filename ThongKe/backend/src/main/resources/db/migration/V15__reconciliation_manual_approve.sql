-- 2026-12-04 — DUYỆT TAY ở Đối chiếu (chủ dự án: "mỗi chuyến còn liên quan cung độ khác, nên tôi nghĩ user sẽ tự so và duyệt
-- thôi, không cần gộp làm gì, vì sẽ dựa theo từng chuyến của vận tải để tính sản lượng"; "bạn để nút tick duyệt nhé (cho phép
-- duyệt hàng loạt)"). Quyết định do NGƯỜI DÙNG duyệt sau khi tự so: chuyến Vận tải được tính sản lượng kể cả khi không có
-- chuyến Khai thác ghép 1–1 (vd Vận tải báo rời 2 + 4 + 3, Khai thác báo tổng 9).
ALTER TABLE IF EXISTS reconciliation_decisions ADD COLUMN IF NOT EXISTS manual boolean NOT NULL DEFAULT false;
