import { pivot, type DimKey, type MeasureKey, type PivotLine, type QuickProductionRow } from "./quickProduction";

/**
 * BẢNG SẢN LƯỢNG SÀNG TUYỂN TIÊU THỤ dạng PivotTable "Compact/Outline" (2026-12-19, chủ dự án gửi ảnh: "Sản lượng STTT bạn biểu diễn
 * theo dạng này cho tôi"; "các trường lọc thì để lọc hết như hiện tại"): MÁY XÚC > Ca > LOẠI THAN > Vị trí xuất > Vị trí nhập, cột số
 * = Tổng tấn (QA); mỗi Ca có dòng "<ca> Tổng" (chữ đỏ), cuối bảng là Tổng cộng.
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
  /** dòng "<ca> Tổng" / "Tổng cộng": nhãn đặt ở cột Ca (Tổng cộng: trải hết 5 cột) */
  label?: string;
  to: string;
  /** giá trị các cột số đang hiện (theo thứ tự `measures`) */
  values: number[];
  /** khoá các dòng nhóm lá cấu thành (để bấm xem chuyến); null = tất cả */
  keys: string[] | null;
  /** đủ 5 giá trị (cho file Excel phẳng) */
  flat: [string, string, string, string, string];
}

export type StPivotRow = StDataRow;


/** cột số mặc định của bảng Sàng tuyển */
export const ST_DEFAULT_MEASURES: MeasureKey[] = ["tonQa"];

/** Dựng các dòng hiển thị từ các dòng sản lượng đã lọc. */
export function buildSangTuyenPivot(rows: QuickProductionRow[], measures: MeasureKey[] = ST_DEFAULT_MEASURES): { lines: StPivotRow[]; grand: number[] } {
  const pick = (v: Record<MeasureKey, number>) => measures.map((m) => v[m]);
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
          values: pick(l.values),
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
        label: `${shift} Tổng`,
        to: "",
        values: measures.map((m) => list.reduce((s, l) => s + l.values[m], 0)),
        keys: list.map((l) => l.key),
        flat: [exc, `${shift} Tổng`, "", "", ""],
      });
    }
    (out[first] as StDataRow).excavator = { text: exc, span: out.length - first };
  }

  if (leaves.length) {
    out.push({ kind: "total", label: "Tổng cộng", to: "", values: pick(total.values), keys: null, flat: ["Tổng cộng", "", "", "", ""] });
  }
  return { lines: out, grand: pick(total.values) };
}

/** Dòng phẳng cho file Excel: mọi ô đều điền đủ, dòng Tổng có nhãn ở cột Ca. */
export function flatSangTuyenRows(lines: StPivotRow[]): (string | number)[][] {
  return lines.map((r) => [...r.flat, ...r.values]);
}

