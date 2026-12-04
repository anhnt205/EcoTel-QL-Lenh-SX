/**
 * Ngày "yyyy-MM-dd…" của danh mục (Tỷ trọng, Mô hình) → hiện "dd/MM/yyyy" (2026-12-04, chủ dự án: "bảng tỷ trọng và bảng mô hình tách
 * thời gian bên dưới theo định dạng ngày/tháng/năm"). Chuỗi không đúng dạng → trả nguyên văn.
 */
export function fmtDMY(s: string | null | undefined): string {
  if (!s) return "";
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  return m ? `${m[3]}/${m[2]}/${m[1]}` : s;
}

/** Chuỗi để SẮP XẾP cột ngày theo thời gian thật (yyyy-MM-dd). */
export const isoDay = (s: string | null | undefined): string => (s ?? "").slice(0, 10);
