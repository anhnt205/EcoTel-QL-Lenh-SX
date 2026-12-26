/**
 * Danh sách đơn vị ở ô "Đơn vị" của biên bản nghiệm thu theo tab (CTKT, PXVT).
 * Mặc định = đơn vị mặc định của tab + đơn vị có số liệu trong tháng; `strict` = CHỈ đơn vị mặc định
 * (tab CTKT chỉ CTKT1/2/3 — STTT, CKCĐ đã có tab riêng, 2026-12-27).
 */
export function unitChoices(fallback: string[] | undefined, got: (string | null | undefined)[], strict = false): string[] {
  if (strict) return [...(fallback ?? [])];
  return [...new Set([...(fallback ?? []), ...got.filter((u): u is string => !!u)])].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
}
