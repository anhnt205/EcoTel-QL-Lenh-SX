// 2026-12-09 (chủ dự án: "khi tôi tải lên, id dòng nào bị xóa thì ở pm cũng sẽ bị xóa"): máy chủ báo các chuyến có trong file
// lúc tải xuống mà nay mất dòng; hỏi trước khi xoá vì người dùng cũng hay xoá bớt dòng chỉ để file gọn lại.
import type { ConfirmOptions } from "@/components/ui/confirm-dialog";

/** ASK = có dòng bị bỏ thì máy chủ chưa ghi gì; DELETE = nhập và xoá; KEEP = nhập, giữ nguyên các chuyến đó. */
export type RemovedRowsMode = "ASK" | "DELETE" | "KEEP";

export interface PendingDeletes {
  pendingDeleteCount?: number;
  pendingDeletes?: string[];
  /** Lúc đang hỏi: lý do người này không xoá được. */
  deleteNote?: string | null;
}

/** @returns cách nhập tiếp; null = huỷ, không ghi gì. */
export async function chooseRemovedRows(
  data: PendingDeletes,
  confirm: (options: ConfirmOptions) => Promise<boolean>,
): Promise<Exclude<RemovedRowsMode, "ASK"> | null> {
  const n = data.pendingDeleteCount ?? 0;
  if (data.deleteNote) {
    const ok = await confirm({
      title: `Không xoá được ${n} chuyến đã bỏ khỏi file`,
      description: `${data.deleteNote}\n\nVẫn nhập phần còn lại của file (giữ nguyên các chuyến này)?`,
      confirmText: "Nhập, không xoá",
      variant: "warning",
    });
    return ok ? "KEEP" : null;
  }
  const list = data.pendingDeletes ?? [];
  const more = n > list.length ? `\n… và ${n - list.length} chuyến nữa` : "";
  let keep = false;
  const ok = await confirm({
    title: `Xoá ${n} chuyến đã bỏ khỏi file?`,
    description: `Các chuyến này có trong file lúc tải xuống nhưng nay không còn dòng:\n${list.join("\n")}${more}\n\nĐã xoá thì không khôi phục được.`,
    confirmText: `Xoá ${n} chuyến`,
    altText: "Nhập, không xoá",
    onAlt: () => {
      keep = true;
    },
    cancelText: "Huỷ",
    variant: "destructive",
  });
  return ok ? "DELETE" : keep ? "KEEP" : null;
}
