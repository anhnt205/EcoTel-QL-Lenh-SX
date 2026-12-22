import { AlertTriangle, Check } from "lucide-react";

/**
 * Biểu tượng cột KẾT QUẢ dùng CHUNG cho hai màn Đối chiếu (Vận tải ↔ Khai thác và Vận tải ↔ Sàng tuyển).
 * 2026-12-23 (chủ dự án: "nút tick 2 màn đối chiếu đang khác nhau … tick đúng ấy"): trước đây mỗi màn tự vẽ — một màn tick xanh dương,
 * màn kia tick xanh lá có viền. Muốn đổi màu/hình dấu khớp thì sửa MỘT chỗ ở đây.
 */
export function MatchIcon({ title = "Khớp" }: { title?: string }) {
  return (
    <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-blue-100 text-blue-700 dark:bg-blue-950 dark:text-blue-400" title={title}>
      <Check className="h-3.5 w-3.5 stroke-[3]" />
    </div>
  );
}

/** Sai lệch / chỉ có một bên */
export function MismatchIcon({ title }: { title?: string }) {
  return (
    <div className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-400" title={title}>
      <AlertTriangle className="h-3.5 w-3.5 fill-amber-500 text-amber-100" />
    </div>
  );
}
