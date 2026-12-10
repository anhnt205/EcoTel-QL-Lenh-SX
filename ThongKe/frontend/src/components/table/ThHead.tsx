import type { ReactNode } from "react";

/**
 * Nội dung ô tiêu đề của BẢNG NHẬP LIỆU trong hộp thoại Tạo mới / Chỉnh sửa Danh mục (2026-12-10, chủ dự án: "tất cả các danh
 * mục/menu có tạo mới/chỉnh sửa thì tiêu đề cột đều lọc/sao chép"; "tôi thấy có nút lọc / sao chép đâu").
 * Lỗi cũ: nút Lọc (phễu) và ⋯ (điền/sao chép cột) nối đuôi chữ tiêu đề, cột hẹp thì chữ dài đẩy nút ra ngoài ô và bị cắt mất.
 * Nay chữ tiêu đề co lại bằng "…" (rê chuột xem đủ), nút (children) luôn nằm cạnh và không bao giờ bị cắt.
 */
export function ThHead({ label, center, children }: { label: ReactNode; center?: boolean; children?: ReactNode }) {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 2, minWidth: 0, justifyContent: center ? "center" : "flex-start" }}>
      <span title={typeof label === "string" ? label : undefined} style={{ minWidth: 0, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
        {label}
      </span>
      <span style={{ display: "inline-flex", alignItems: "center", flex: "none" }}>{children}</span>
    </div>
  );
}
