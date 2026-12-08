-- 2026-12-08 (chủ dự án: "Đảm bảo luôn nhanh" — docs/PERFORMANCE_CONVENTIONS.md, nợ P4):
-- lượt tự duyệt Đối chiếu chạy sau MỖI lần lưu và tìm "các ngày còn chuyến chờ duyệt" (findDistinctPendingReportDates).
-- Về lâu dài phần lớn chuyến đã duyệt → chỉ mục RIÊNG phần đang chờ (partial) giữ truy vấn này nhỏ dù bảng lên hàng trăm nghìn dòng.
CREATE INDEX IF NOT EXISTS ix_transport_trip_pending ON transport_report_trips (transport_report_id) WHERE status = 'PENDING';
CREATE INDEX IF NOT EXISTS ix_excavation_trip_pending ON excavation_report_trips (excavation_report_id) WHERE status = 'PENDING';
