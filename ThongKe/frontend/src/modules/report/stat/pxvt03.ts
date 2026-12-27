/**
 * Mẫu 03A-PXVT-KT — bố cục đúng tờ "Mẫu 3A chuẩn" chủ dự án gửi (2026-12-28): 7 hàng tiêu đề theo thuộc tính tuyến (Chủng loại hàng,
 * Vỉa xúc, Tầng xúc, Chiều cao nâng tải, Máy xúc, Nơi đổ tải, Cung độ) rồi hàng "Số xe"; bên phải là Tổng đất / Tổng than;
 * thân biểu gộp ô Ca, cuối ca "Cộng ca", cuối biểu "Cộng cả ngày" 3 dòng. Hàm thuần dựng từ bảng chéo — có test.
 */
import type { CrossRow, CrossTable } from "./crossForm";

export const DAILY3A_ATTRS = ["Chủng loại hàng", "Vỉa xúc", "Tầng xúc", "Chiều cao nâng tải", "Máy xúc", "Nơi đổ tải", "Cung độ"] as const;
export const DAILY3A_DAY_ROWS = ["Chuyến", "M3 đất, tấn than", "Tkm"] as const;

export interface Daily3a {
  /** mỗi cột tuyến: 7 giá trị theo DAILY3A_ATTRS */
  routes: string[][];
  /** cột tổng bên phải, gom theo nhóm "TỔNG ĐẤT" / "TỔNG THAN" */
  totals: { group: string; label: string }[];
  groups: { name: string; span: number }[];
  blocks: { ca: string; rows: CrossRow[]; sum: CrossRow }[];
  day: { label: string; cells: (number | null)[] }[];
}

/** Số lẻ viết kiểu Việt: "2.5" → "2,5". */
const vnNum = (v: string) => (/^-?\d+\.\d+$/.test(v) ? v.replace(".", ",") : v);

export function daily3a(table: CrossTable): Daily3a {
  const routes = table.columns.filter((c) => c.tag === "route").map((c) => (c.attrs ?? []).map(vnNum));
  const totals = table.columns.filter((c) => c.tag !== "route").map((c) => ({ group: c.h1, label: c.h3 }));
  const groups: Daily3a["groups"] = [];
  for (const t of totals) {
    const last = groups[groups.length - 1];
    if (last?.name === t.group) last.span++;
    else groups.push({ name: t.group, span: 1 });
  }
  const blocks: Daily3a["blocks"] = [];
  let rows: CrossRow[] = [];
  for (const r of table.rows) {
    if (r.kind === "row") rows.push(r);
    else if (r.kind === "group") {
      blocks.push({ ca: rows[0]?.no ?? "", rows, sum: r });
      rows = [];
    }
  }
  const day = table.rows.filter((r) => r.kind === "total").map((r, i) => ({ label: DAILY3A_DAY_ROWS[i] ?? r.label, cells: r.cells }));
  return { routes, totals, groups, blocks, day };
}
