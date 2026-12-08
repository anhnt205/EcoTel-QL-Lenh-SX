import { memo, type ReactNode } from "react";

/**
 * Khối giao diện GHI NHỚ theo danh sách điều kiện `deps` (2026-12-08, hiệu năng — chủ dự án: "Khi chọn 200 dòng ấn chỉnh sửa thì
 * bị treo và giật … rà soát mọi case đảm bảo thao tác nhanh nhất có thể").
 *
 * Dùng cho từng DÒNG của biểu nhập nhiều dòng: gõ một ô chỉ đổi đối tượng của đúng dòng đó → chỉ dòng đó vẽ lại (trước: mọi dòng ×
 * mọi ô, kể cả hàng nghìn ô combo, vẽ lại mỗi phím gõ). `children` là HÀM, chỉ được gọi khi một phần tử của `deps` đổi (so bằng
 * Object.is) — vì vậy `deps` PHẢI liệt kê đủ mọi thứ phần giao diện bên trong đọc (dữ liệu dòng, vị trí, cột, danh mục, lỗi…).
 */
export const MemoBlock = memo(
  function MemoBlock({ children }: { deps: readonly unknown[]; children: () => ReactNode }) {
    return <>{children()}</>;
  },
  (a, b) => a.deps.length === b.deps.length && a.deps.every((d, i) => Object.is(d, b.deps[i])),
);
