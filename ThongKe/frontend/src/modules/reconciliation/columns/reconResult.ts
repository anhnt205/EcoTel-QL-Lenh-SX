import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * Trạng thái ở cột KẾT QUẢ của bảng Đối chiếu — MỘT nguồn cho cả biểu tượng ở ô lẫn bộ lọc ⋮ của cột (2026-12-08, chủ dự án:
 * "cho tôi lọc ở cột Kết quả nhé"). Thứ tự ưu tiên giữ đúng như ô đã hiện từ trước.
 */
export type ReconResultKind = "ambiguous" | "approved" | "group" | "mismatch" | "matched";

export const RECON_RESULT_LABEL: Record<ReconResultKind, string> = {
  approved: "Đã duyệt — đã tính sản lượng",
  matched: "Khớp",
  group: "Khớp tổng nhóm",
  mismatch: "Sai lệch / thiếu một bên",
  ambiguous: "Ghép cặp không chắc chắn",
};

/** Cặp 1–1 khớp: dùng ĐÚNG kết quả máy chủ tính (`backendRow.matched`); dữ liệu cũ không có cờ thì so Số chuyến + Loại hàng. */
export function pairMatched(item: ReconciliationItem): boolean {
  const t = item.transportRecord;
  const m = item.miningRecord;
  if (!t || !m) return false;
  const backendMatched = (item as { backendRow?: { matched?: boolean } }).backendRow?.matched;
  if (typeof backendMatched === "boolean") return backendMatched;
  return (
    (t.tripCount ?? 0) === (m.tripCount ?? 0) &&
    (t.cargoType || "").trim().toLowerCase() === (m.material || "").trim().toLowerCase()
  );
}

export function reconResultKind(
  item: ReconciliationItem,
  isMatched: (i: ReconciliationItem) => boolean,
  isGroupMatched: (i: ReconciliationItem) => boolean,
): ReconResultKind {
  const approved = item.reconciliationStatus === "APPROVED";
  const group = isGroupMatched(item);
  const ambiguous = !!(item.backendRow as { pairingAmbiguous?: boolean } | undefined)?.pairingAmbiguous && !approved && !group;
  if (ambiguous) return "ambiguous";
  if (approved) return "approved";
  const matched = isMatched(item);
  if (!matched && group) return "group";
  if (!matched) return "mismatch";
  return "matched";
}
