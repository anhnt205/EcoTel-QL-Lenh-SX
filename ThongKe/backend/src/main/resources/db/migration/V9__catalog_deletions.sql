-- 2026-11-30 (chủ dự án: "cho phép xóa, tuy nhiên bạn phải hiện xem data này đang được sử dụng ở đâu, khi xóa sẽ xóa ở danh
-- mục nhưng vẫn lưu truy vết ở những chỗ liên quan thay vì mất dữ liệu"): XOÁ MỀM danh mục đang được dùng.
-- Bản ghi danh mục KHÔNG bị xoá khỏi bảng (các chuyến / hệ số… vẫn giữ liên kết); nó được ghi vào đây, ẩn khỏi danh sách
-- danh mục + ô chọn, và mã / tên được gắn hậu tố "(đã xoá #id)" để chỗ tham chiếu thấy rõ. Giá trị gốc lưu ở đây.
CREATE TABLE IF NOT EXISTS catalog_deletions (
    id            bigserial PRIMARY KEY,
    table_name    varchar(100) NOT NULL,
    record_id     bigint       NOT NULL,
    original_code varchar(500),
    original_name varchar(500),
    usage_summary text,
    deleted_at    timestamp    NOT NULL DEFAULT now(),
    deleted_by    varchar(200),
    CONSTRAINT uk_catalog_deletion UNIQUE (table_name, record_id)
);
