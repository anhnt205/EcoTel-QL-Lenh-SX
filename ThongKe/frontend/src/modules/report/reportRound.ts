/**
 * Làm tròn số ở các báo cáo trong "Đầu báo cáo" (2026-12-28, chủ dự án): số lượng (m3, tấn, Tkm, lít…) hiện SỐ NGUYÊN,
 * riêng Cung độ 3 số lẻ; hệ số / tỷ trọng / tỷ lệ / định mức suất giữ số lẻ. CHỈ làm tròn khi hiển thị, số dùng để tính
 * vẫn đầy đủ. Bảng Sản lượng thống kê KHÔNG theo quy tắc này.
 */
export type NumKind = "qty" | "distance" | "keep";

/** Trường của báo cáo động / tổng hợp → loại số. Phân biệt theo mã trường vì tên "… ĐM" có cả số lít lẫn định mức suất. */
export function measureKind(id: string): NumKind {
  if (/^(routeDistanceKm|localSlopeDistanceKm|avgDistance|avgDistanceKm|cdbq|cungdo|fuelHa|fuelHb)$/.test(id)) return "distance";
  if (/density|factor|ratio|pct|model|productivityNorm|^apHs|^hs|^fuelNorm|^fuel(H1|H2|Na|Nb)/i.test(id)) return "keep";
  return "qty";
}

export const roundScale = (kind: NumKind, scale: number): number => (kind === "distance" ? 3 : kind === "keep" ? scale : 0);

/** Chữ tiêu đề cột của biểu dạng tờ tính → loại số; null = ô tiêu đề này không quyết định (xét tiếp ô tiêu đề phía trên). */
export function headerKind(text: string): NumKind | null {
  const t = text.replace(/\s+/g, " ").trim();
  if (/cung độ|cđbq|c\. ?độ/i.test(t)) return "distance";
  if (/hệ số|(^|[^\p{L}])(hs|hsdml|hsnl|hsnm)(?![\p{L}])|tỷ trọng|tỉ trọng|thể trọng|tỷ lệ/iu.test(t)) return "keep";
  if (/^%$|\(%\)|% ?(th|so|đm)(?![\p{L}])/iu.test(t) || /lít ?\/|\/ ?(giờ|giò|m3|mks|tkm)/i.test(t)) return "keep";
  return null;
}

/** Định dạng kiểu Excel đã làm tròn theo loại số: số lượng bỏ phần lẻ, Cung độ đủ 3 số lẻ, phần trăm / hệ số giữ nguyên. */
export function roundedFormat(nf: string | undefined, kind: NumKind): string | undefined {
  if (kind === "keep" || nf === "@" || nf?.includes("%")) return nf;
  if (!nf || nf === "General") return kind === "distance" ? "#,##0.000" : "#,##0";
  const bare = nf.replace(/\.(0+|#+)/g, "");
  return kind === "distance" ? bare.replace(/#,##0|0(?![\d#,.])/g, (m) => `${m}.000`) : bare;
}
