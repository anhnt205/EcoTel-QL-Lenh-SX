/** Ngày báo chuyến về dạng YYYY-MM-DD (API trả ISO; phòng khi gặp dạng DD/MM/YYYY). Không đọc được → "". */
export function isoDate(value: string | null | undefined): string {
  const s = (value ?? "").trim();
  const iso = /^(\d{4})-(\d{1,2})-(\d{1,2})/.exec(s);
  if (iso) return `${iso[1]}-${iso[2].padStart(2, "0")}-${iso[3].padStart(2, "0")}`;
  const vn = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s);
  if (vn) return `${vn[3]}-${vn[2].padStart(2, "0")}-${vn[1].padStart(2, "0")}`;
  return "";
}

/** Năm (0) / tháng (1) / ngày (2) của ngày báo chuyến, dạng chữ không số 0 đầu — giống Báo cáo thống kê. */
export function reportDatePart(value: string | null | undefined, index: 0 | 1 | 2): string {
  const iso = isoDate(value);
  return iso ? String(Number(iso.split("-")[index])) : "";
}

/** 3 cột Năm / Tháng / Ngày (cùng thứ tự Báo cáo thống kê) — 2026-12-04. */
export const DATE_PARTS = [
  { id: "year", label: "Năm", index: 0 },
  { id: "month", label: "Tháng", index: 1 },
  { id: "day", label: "Ngày", index: 2 },
] as const;
