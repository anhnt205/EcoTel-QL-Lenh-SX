/** Giá trị ô tỉ số (CatalogField.computed): num ÷ den của hai ô số cùng dòng; thiếu / không phải số / mẫu = 0 → "". Số lẻ dùng dấu phẩy như ô nhập. */
export function computedRatio(row: Record<string, string | undefined>, c: { num: string; den: string; scale?: number }): string {
  const n = parse(row[c.num]);
  const d = parse(row[c.den]);
  if (n == null || d == null || d === 0) return "";
  const v = n / d;
  if (!Number.isFinite(v)) return "";
  return String(Number(v.toFixed(c.scale ?? 6))).replace(".", ",");
}

function parse(raw: string | undefined): number | null {
  const s = (raw ?? "").trim().replace(",", ".");
  if (s === "") return null;
  const v = Number(s);
  return Number.isNaN(v) ? null : v;
}
