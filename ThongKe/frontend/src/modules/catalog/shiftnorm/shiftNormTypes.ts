/** Một bản ghi Định mức ca (lưu PHẲNG như cũ: mỗi máy xúc × khoảng tháng một dòng) — khớp ShiftNormService.fill. */
export interface ShiftNormResponse {
  id: number;
  /** "MM/yyyy - MM/yyyy" */
  period: string;
  excavatorId: number | null;
  excavatorName: string | null;
  norm: number | null;
  note?: string | null;
}

/** Một NĂM định mức ca: mọi bản ghi có tháng bắt đầu trong năm đó. */
export interface ShiftNormYear {
  key: string;
  year: number;
  records: ShiftNormResponse[];
}

const pad = (n: number) => String(n).padStart(2, "0");

/** "MM/yyyy - MM/yyyy" → { from: yyyy-MM-01, to: yyyy-MM-<cuối tháng> }; null nếu sai dạng. */
export function periodToRange(period: string): { from: string; to: string } | null {
  const m = /^\s*(\d{1,2})\/(\d{4})\s*-\s*(\d{1,2})\/(\d{4})\s*$/.exec(period ?? "");
  if (!m) return null;
  const [fm, fy, tm, ty] = [Number(m[1]), Number(m[2]), Number(m[3]), Number(m[4])];
  const last = new Date(Date.UTC(ty, tm, 0)).getUTCDate();
  return { from: `${fy}-${pad(fm)}-01`, to: `${ty}-${pad(tm)}-${pad(last)}` };
}

/** { from, to } (yyyy-MM-dd) → "MM/yyyy - MM/yyyy". */
export const rangeToPeriod = (from: string, to: string) => `${from.slice(5, 7)}/${from.slice(0, 4)} - ${to.slice(5, 7)}/${to.slice(0, 4)}`;

/** Gom bản ghi phẳng theo NĂM (năm của tháng bắt đầu), năm mới nhất lên đầu. */
export function groupIntoYears(records: ShiftNormResponse[]): ShiftNormYear[] {
  const map = new Map<string, ShiftNormYear>();
  for (const r of records) {
    const range = periodToRange(r.period);
    const y = range ? range.from.slice(0, 4) : "?";
    let item = map.get(y);
    if (!item) {
      item = { key: y, year: Number(y) || 0, records: [] };
      map.set(y, item);
    }
    item.records.push(r);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}
