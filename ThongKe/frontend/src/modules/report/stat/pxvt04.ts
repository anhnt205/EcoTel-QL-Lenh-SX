/**
 * Mẫu 4a (số thống kê) / 4b (số trắc địa) — khối lượng vận chuyển theo từng PXVT, đúng các cột HIỆN của Excel chủ dự án nạp
 * (VT1-STK / VT1-STĐ): TT | Số hiệu xe | Chủng loại xe | Đất đá theo giá trị cột 4a (m3, Tkm) | Tổng đất (m3, Tkm) | Than SX, Than CN
 * (Tấn, Tkm) | Tổng Tkm | Cung độ BQ | Ca xe; rồi "Cộng:", "Tổng" và từng chủng loại xe. Cột tấn của đất, "đất đá trôi", "Tổng tấn"
 * bị ẩn trong Excel nhưng vẫn được cộng. Hàm thuần — có test.
 */
import { foldVi, type CrossLine } from "./crossForm";

export type Pxvt04Measure = "m3" | "ton" | "tkm";

/** Một nhóm cột 4a của Excel: mã 4a (hàng 7), tên nhóm (hàng 6, có thể để trống như Excel), các cột số có trong nhóm. */
export interface Pxvt04Group {
  code: string;
  name: string;
  measures: Pxvt04Measure[];
  coal?: boolean;
  /** cột ẩn trong Excel: không hiện nhưng vẫn cộng vào các cột tổng */
  hidden?: boolean;
}

/** Thứ tự, tên và cột số đúng phần HIỆN của Excel (hàng 5–8). */
export const PXVT04_GROUPS: Pxvt04Group[] = [
  { code: "Dat HSB", name: "Đất HSB", measures: ["m3", "tkm"] },
  { code: "Bun SX", name: "Bùn sản xuất", measures: ["m3", "tkm"] },
  { code: "Dat.CN", name: "Đất công nghệ", measures: ["m3", "tkm"] },
  { code: "Bun CN", name: "Bùn công nghệ", measures: ["m3", "tkm"] },
  { code: "Dat.thai", name: "Đất thải", measures: ["m3", "tkm"] },
  { code: "D.uot", name: "Đất ướt", measures: ["m3", "tkm"] },
  { code: "D.uot CN", name: "Đất ướt CN", measures: ["m3", "tkm"] },
  { code: "PA", name: "Đất PA 513", measures: ["m3", "tkm"] },
  { code: "D.troi", name: "", measures: ["m3", "tkm"], hidden: true },
  { code: "D.troiCn", name: "", measures: ["m3", "tkm"], hidden: true },
  { code: "PCMB", name: "Đất CN gia cố đường do sụt lún", measures: ["m3", "tkm"] },
  { code: "KPMB", name: "Đất KPMB", measures: ["m3", "tkm"] },
  { code: "daxit", name: "Đá loại từ nhà sàng", measures: ["m3", "tkm"] },
  { code: "ThanSX", name: "Than nguyên khai sản xuất", measures: ["ton", "tkm"], coal: true },
  { code: "ThanCN", name: "Than công nghệ (CB, CT,… kho than)", measures: ["ton", "tkm"], coal: true },
];

const UNIT: Record<Pxvt04Measure, string> = { m3: "m3", ton: "tấn", tkm: "Tkm" };
const COAL_UNIT: Record<Pxvt04Measure, string> = { m3: "m3", ton: "Tấn", tkm: "Tkm" };

/** Một cột số của bảng (không tính 3 cột đầu TT / Số hiệu xe / Chủng loại xe). */
export interface Pxvt04Col {
  /** nhóm 4a hoặc "tongdat" / "tongtkm" / "cungdo" / "caxe" */
  key: string;
  measure?: Pxvt04Measure;
  scale: number;
}

export interface Pxvt04Head {
  text: string;
  /** hàng / cột bắt đầu (từ 1; cột 1 = TT) */
  r: number;
  c: number;
  rs: number;
  cs: number;
}

export interface Pxvt04Layout {
  cols: Pxvt04Col[];
  heads: Pxvt04Head[];
  /** số cột cả bảng (3 cột đầu + cột số) */
  width: number;
}

const SCALE: Record<Pxvt04Measure, number> = { m3: 0, ton: 0, tkm: 0 };

/** Bố cục 3 tầng tiêu đề: Đất đá › tên nhóm 4a › đơn vị (bỏ hàng mã 4a của Excel — chủ dự án 2026-12-28); Than, Tổng, Cung độ, Ca xe gộp dọc. */
export function pxvt04Layout(): Pxvt04Layout {
  const cols: Pxvt04Col[] = [];
  const heads: Pxvt04Head[] = [];
  const lead = (text: string, c: number) => heads.push({ text, r: 1, c, rs: 3, cs: 1 });
  lead("TT", 1);
  lead("Số hiệu xe", 2);
  lead("Chủng loại xe", 3);
  let c = 4;
  const earthFrom = c;
  for (const g of PXVT04_GROUPS.filter((x) => !x.coal && !x.hidden)) {
    heads.push({ text: g.name, r: 2, c, rs: 1, cs: g.measures.length });
    for (const m of g.measures) {
      cols.push({ key: g.code, measure: m, scale: SCALE[m] });
      heads.push({ text: UNIT[m], r: 3, c, rs: 1, cs: 1 });
      c++;
    }
  }
  heads.push({ text: "Tổng đất", r: 2, c, rs: 1, cs: 2 });
  for (const m of ["m3", "tkm"] as const) {
    cols.push({ key: "tongdat", measure: m, scale: SCALE[m] });
    heads.push({ text: UNIT[m], r: 3, c, rs: 1, cs: 1 });
    c++;
  }
  heads.push({ text: "Đất đá", r: 1, c: earthFrom, rs: 1, cs: c - earthFrom });
  for (const g of PXVT04_GROUPS.filter((x) => x.coal)) {
    heads.push({ text: g.name, r: 1, c, rs: 2, cs: g.measures.length });
    for (const m of g.measures) {
      cols.push({ key: g.code, measure: m, scale: SCALE[m] });
      heads.push({ text: COAL_UNIT[m], r: 3, c, rs: 1, cs: 1 });
      c++;
    }
  }
  for (const [key, text, scale] of [["tongtkm", "Tổng Tkm", 0], ["cungdo", "Cung độ BQ (km)", 2], ["caxe", "Ca xe", 0]] as const) {
    cols.push({ key, scale });
    heads.push({ text, r: 1, c, rs: 3, cs: 1 });
    c++;
  }
  return { cols, heads, width: c - 1 };
}

export interface Pxvt04Row {
  kind: "vehicle" | "total" | "type";
  no: string;
  /** cột "Số hiệu xe" (dòng Tổng / chủng loại để trống) */
  label: string;
  /** cột "Chủng loại xe" (dòng Tổng / từng chủng loại xe) */
  type: string;
  cells: (number | null)[];
}

/**
 * Giá trị 4a không có cột riêng, cộng cùng cột khác [4a, cột]: "GCĐ" vào đất gia cố đường; "Bun.dbtb" / "DU.dbtb"
 * (2026-12-30) ở lại cột chủng loại gốc Bùn CN / Đất ướt CN nên số báo cáo không đổi.
 */
export const SAME_COLUMN_4A: [string, string][] = [["GCĐ", "PCMB"], ["Bun.dbtb", "Bun CN"], ["DU.dbtb", "D.uot CN"]];

/** Bun.dbtb / DU.dbtb: m3, tấn ở cột gốc nhưng Tkm Excel cộng vào Đất HSB (file Tháng 11: ô Tkm Đất HSB = J+BU+BX+CA+CD). */
export const TKM_TO_HSB_4A = ["Bun.dbtb", "DU.dbtb"];

/** 4a không có cột riêng nhưng Excel cộng vào cột khác (so khớp sau foldVi). */
const MOVED_4A = ["DaBunKe", "Dat.dbtb"].map((c) => foldVi(c).trim());

/**
 * Số ca của từng xe theo Báo cáo Ca xe sản xuất: mỗi (ngày, ca) xe có dòng chuyến = 1 ca.
 * raw: dòng máy chủ gom theo [xe, ngày, ca]. Bảng bị cắt bớt (__TRUNCATED__) → null, không hiện số ca thiếu.
 */
export function shiftCounts(raw: { keys: string[] }[]): Map<string, number> | null {
  if (raw.some((l) => l.keys[0] === "__TRUNCATED__")) return null;
  const by = new Map<string, Set<string>>();
  for (const l of raw) {
    const vehicle = l.keys[0] ?? "";
    (by.get(vehicle) ?? by.set(vehicle, new Set()).get(vehicle)!).add(`${l.keys[1] ?? ""}|${l.keys[2] ?? ""}`);
  }
  return new Map([...by].map(([v, s]) => [v, s.size]));
}

type Acc = Map<string, number>; // "<nhóm>|<m3|ton|tkm>" → tổng

const addTo = (acc: Acc, k: string, v: number | null | undefined) => {
  if (v != null) acc.set(k, (acc.get(k) ?? 0) + v);
};

/** Cộng các dòng đã gom vào một bộ tổng theo nhóm 4a; l.x.clh4a so khớp không phân biệt hoa thường / dấu. */
function accumulate(lines: CrossLine[], measures: [string, string, string]): Acc {
  const acc: Acc = new Map();
  const byCode = new Map(PXVT04_GROUPS.map((g) => [foldVi(g.code).trim(), g.code]));
  for (const [from, to] of SAME_COLUMN_4A) byCode.set(foldVi(from).trim(), to);
  for (const l of lines) {
    const raw = foldVi(l.x?.clh4a).trim();
    // công thức Excel: đá bunke và đất đổ bồi trộn bùn — m3, tấn vào cột Đất công nghệ; Tkm vào cột Đất HSB
    const moved = MOVED_4A.includes(raw);
    const code = byCode.get(raw);
    if (!moved && !code) continue; // 4a ngoài các cột của mẫu: như Excel, không vào cột nào / không vào tổng
    const tkmHsb = moved || TKM_TO_HSB_4A.some((v) => foldVi(v).trim() === raw);
    (["m3", "ton", "tkm"] as const).forEach((m, i) =>
      addTo(acc, `${m === "tkm" ? (tkmHsb ? "Dat HSB" : code) : moved ? "Dat.CN" : code}|${m}`, l.v[measures[i]]));
  }
  return acc;
}

function cellsOf(acc: Acc, layout: Pxvt04Layout, ca: number | null): (number | null)[] {
  const g = (code: string, m: Pxvt04Measure) => acc.get(`${code}|${m}`) ?? 0;
  const earth = PXVT04_GROUPS.filter((x) => !x.coal);
  const sumEarth = (m: Pxvt04Measure) => earth.reduce((s, x) => s + g(x.code, m), 0);
  const tongTan = sumEarth("ton") + g("ThanSX", "ton") + g("ThanCN", "ton");
  const tongTkm = sumEarth("tkm") + g("ThanSX", "tkm") + g("ThanCN", "tkm");
  // như Excel (BP = BO / BN): cột tấn của đất gia cố đường (AV) lấy theo mã "KPMB" chứ không phải "GCĐ", nên tấn của cột này
  // không nằm trong số chia của Cung độ BQ, còn Tkm vẫn tính. Đối chiếu file Tháng 11: khớp cả 165 xe.
  const tanCungDo = tongTan - g("PCMB", "ton");
  return layout.cols.map((c) => {
    let v: number | null;
    if (c.key === "tongdat") v = sumEarth(c.measure!);
    else if (c.key === "tongtkm") v = tongTkm;
    else if (c.key === "cungdo") v = tanCungDo ? tongTkm / tanCungDo : null;
    else if (c.key === "caxe") v = ca;
    else v = g(c.key, c.measure!);
    return v === 0 ? null : v;
  });
}

/**
 * Dựng các dòng: mỗi số xe một dòng (TT, số xe, chủng loại xe); "Cộng:"; "Tổng"; rồi từng chủng loại xe.
 * lines: dòng đã gom theo [chủng loại xe → group, số xe → row, Đất/Than, sản phẩm, clh4a]; shifts: số ca theo xe (shiftCounts).
 */
export function buildPxvt04(
  lines: CrossLine[],
  measures: [string, string, string],
  shifts: Map<string, number> | null = null,
): { layout: Pxvt04Layout; rows: Pxvt04Row[] } {
  const layout = pxvt04Layout();
  const byVehicle = new Map<string, { type: string; lines: CrossLine[] }>();
  for (const l of lines) {
    const e = byVehicle.get(l.row) ?? byVehicle.set(l.row, { type: l.group, lines: [] }).get(l.row)!;
    if (!e.type && l.group) e.type = l.group;
    e.lines.push(l);
  }
  // như hàm SORT của Excel: so từng ký tự ("CAT-94" đứng sau "CAT-931")
  const vehicles = [...byVehicle.entries()].sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
  const caOf = (names: string[]) => (shifts ? names.reduce((s, v) => s + (shifts.get(v) ?? 0), 0) : null);
  const rows: Pxvt04Row[] = vehicles.map(([v, e], i) => ({ kind: "vehicle", no: String(i + 1), label: v, type: e.type, cells: cellsOf(accumulate(e.lines, measures), layout, caOf([v])) }));
  if (!rows.length) return { layout, rows };
  // chủ dự án bỏ hàng "Cộng:" (trùng số), giữ "Tổng" (2026-12-28)
  const all = cellsOf(accumulate(lines, measures), layout, caOf(vehicles.map(([v]) => v)));
  rows.push({ kind: "total", no: "", label: "", type: "Tổng", cells: all });
  const byType = new Map<string, CrossLine[]>();
  // như hàm UNIQUE của Excel: chủng loại theo thứ tự xuất hiện trong danh sách xe
  for (const [, e] of vehicles) if (!byType.has(e.type)) byType.set(e.type, []);
  for (const l of lines) byType.get(byVehicle.get(l.row)!.type)!.push(l);
  for (const [t, ls] of byType)
    rows.push({ kind: "type", no: "", label: "", type: t, cells: cellsOf(accumulate(ls, measures), layout, caOf([...new Set(ls.map((l) => l.row))])) });
  return { layout, rows };
}
