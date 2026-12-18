import { pivot, type DimKey, type PivotLine, type QuickProductionRow } from "./quickProduction";

/**
 * BẢNG SẢN LƯỢNG SÀNG TUYỂN TIÊU THỤ dạng PivotTable "Compact/Outline" (2026-12-19, chủ dự án gửi ảnh: "Sản lượng STTT bạn biểu diễn
 * theo dạng này cho tôi"; "các trường lọc thì để lọc hết như hiện tại"): MÁY XÚC > Ca > LOẠI THAN > Vị trí xuất > Vị trí nhập, cột số
 * = Tổng tấn (QA); mỗi Ca có dòng "<ca> Total" (chữ đỏ), mỗi máy xúc cách nhau một dải vàng, cuối bảng là Tổng cộng.
 * Ô lặp (cùng máy xúc / ca / loại than / vị trí xuất liên tiếp) gộp lại bằng rowspan như Excel.
 */
export const SANG_TUYEN_PIVOT_DIMS: DimKey[] = ["excavator", "shift", "cargoType", "fromPoint", "toPoint"];

export interface PivotCell {
  text: string;
  /** số dòng ô này trải xuống (1 = không gộp) */
  span: number;
}
export interface StDataRow {
  kind: "leaf" | "sub" | "total";
  excavator?: PivotCell;
  shift?: PivotCell;
  cargo?: PivotCell;
  from?: PivotCell;
  /** dòng "<ca> Total" / "Tổng cộng": nhãn đặt ở cột Ca (Tổng cộng: trải hết 5 cột) */
  label?: string;
  to: string;
  value: number;
  /** khoá các dòng nhóm lá cấu thành (để bấm xem chuyến); null = tất cả */
  keys: string[] | null;
  /** đủ 5 giá trị (cho file Excel phẳng) */
  flat: [string, string, string, string, string];
}

export type StPivotRow = StDataRow | { kind: "band" };


const TON: "tonQa" = "tonQa";

/** Dựng các dòng hiển thị từ các dòng sản lượng đã lọc. */
export function buildSangTuyenPivot(rows: QuickProductionRow[]): { lines: StPivotRow[]; grand: number } {
  const { lines: leaves, total } = pivot(rows, SANG_TUYEN_PIVOT_DIMS);
  const out: StPivotRow[] = [];

  // nhóm theo máy xúc → ca (pivot đã sắp theo từng trường nên các nhóm đứng liền nhau)
  const byExc = new Map<string, Map<string, PivotLine[]>>();
  for (const l of leaves) {
    const [exc, shift] = l.parts;
    if (!byExc.has(exc)) byExc.set(exc, new Map());
    const m = byExc.get(exc)!;
    if (!m.has(shift)) m.set(shift, []);
    m.get(shift)!.push(l);
  }

  for (const [exc, shifts] of byExc) {
    const first = out.length;
    for (const [shift, list] of shifts) {
      const start = out.length;
      list.forEach((l, i) => {
        const [, , cargo, from, to] = l.parts;
        const prev = list[i - 1]?.parts;
        const newCargo = !prev || prev[2] !== cargo;
        const newFrom = newCargo || prev![3] !== from;
        out.push({
          kind: "leaf",
          cargo: newCargo ? { text: cargo, span: 1 } : undefined,
          from: newFrom ? { text: from, span: 1 } : undefined,
          to,
          value: l.values[TON],
          keys: [l.key],
          flat: [exc, shift, cargo, from, to],
        });
      });
      // rowspan của Loại than / Vị trí xuất = số dòng lá liên tiếp cùng giá trị
      let cargoAt = -1;
      let fromAt = -1;
      for (let i = start; i < out.length; i++) {
        const r = out[i];
        if (r.kind !== "leaf") continue;
        if (r.cargo) cargoAt = i;
        else (out[cargoAt] as StDataRow).cargo!.span++;
        if (r.from) fromAt = i;
        else (out[fromAt] as StDataRow).from!.span++;
      }
      (out[start] as StDataRow).shift = { text: shift, span: list.length };
      out.push({
        kind: "sub",
        label: `${shift} Total`,
        to: "",
        value: list.reduce((s, l) => s + l.values[TON], 0),
        keys: list.map((l) => l.key),
        flat: [exc, `${shift} Total`, "", "", ""],
      });
    }
    (out[first] as StDataRow).excavator = { text: exc, span: out.length - first };
    out.push({ kind: "band" });
  }

  if (leaves.length) {
    out.push({ kind: "total", label: "Tổng cộng", to: "", value: total.values[TON], keys: null, flat: ["Tổng cộng", "", "", "", ""] });
  }
  return { lines: out, grand: total.values[TON] };
}

/** Dòng phẳng cho file Excel: mọi ô đều điền đủ, dòng Total có nhãn ở cột Ca. */
export function flatSangTuyenRows(lines: StPivotRow[]): (string | number)[][] {
  return lines.flatMap((r) => (r.kind === "band" ? [] : [[...r.flat, r.value]]));
}

