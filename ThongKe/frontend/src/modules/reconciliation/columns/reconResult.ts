import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * Trạng thái ở cột KẾT QUẢ của bảng Đối chiếu — MỘT nguồn cho cả biểu tượng ở ô lẫn bộ lọc ⋮ của cột (2026-12-08, chủ dự án:
 * "cho tôi lọc ở cột Kết quả nhé"). Thứ tự ưu tiên giữ đúng như ô đã hiện từ trước.
 */
export type ReconResultKind = "matched" | "mismatch" | "onlyTransport" | "onlyMining";

/** 2026-12-19 (chủ dự án: "lọc giống bên Sàng tuyển, bỏ logic duyệt, giờ không cần duyệt") — cùng bốn giá trị như Đối chiếu Vận tải ↔ Sàng tuyển. */
export const RECON_RESULT_LABEL: Record<ReconResultKind, string> = {
  matched: "Khớp",
  mismatch: "Lệch",
  onlyTransport: "Chỉ có Vận tải",
  onlyMining: "Chỉ có Khai thác",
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
): ReconResultKind {
  if (item.transportRecord && !item.miningRecord) return "onlyTransport";
  if (!item.transportRecord && item.miningRecord) return "onlyMining";
  return isMatched(item) ? "matched" : "mismatch";
}
