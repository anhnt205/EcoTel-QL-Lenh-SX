/**
 * Biểu mẫu giấy của Cao Sơn (ảnh chủ dự án gửi 2026-12-19: Mẫu 02A-CTKT-KT, 5a / 6a PXVT, 04B-PXVT…) dựng thành bảng chéo trên kết quả tính
 * sản lượng: máy chủ Báo cáo động gom theo [nhóm dòng?, dòng, Đất/Than?, cột] (POST /report-documents/pivot/rows, không trả từng chuyến),
 * trình duyệt xếp thành cột theo mẫu, cộng dòng nhóm và dòng tổng. Hàm thuần — có test.
 */

/** Một dòng đã gom từ máy chủ, đã tách khoá theo vai trò. */
export interface CrossLine {
  group: string;
  row: string;
  cls: string;
  col: string;
  v: Record<string, number | null>;
  /** giá trị các trường phụ (spec.extraDims), chỉ dùng để chọn dòng cho cột */
  x?: Record<string, string>;
}

/** Một cột số của biểu: tiêu đề 3 tầng (tầng trống thì gộp lên trên), chọn dòng nào cộng vào, cộng cột số nào. */
export interface CrossColumn {
  h1: string;
  h2: string;
  h3: string;
  pick: (l: CrossLine) => boolean;
  /** cột số cộng thẳng, hoặc tỉ số tử ÷ mẫu (vd CĐBQ = Tkm ÷ tấn) */
  measure: string | [string, string];
  scale: number;
}

export interface CrossSpec {
  id: string;
  /** chữ ở góc phải trên, vd "MẪU 02A-CTKT-KT" */
  formCode: string;
  title: string;
  /** "Máy xúc", "Số xe"… */
  rowLabel: string;
  rowDim: string;
  groupDim?: string;
  /** tách Đất / Than (trường "class") để chia khối cột */
  splitClass?: boolean;
  colDim: string;
  measures: string[];
  /** bộ lọc cố định của biểu (vd chỉ Đất) */
  fixedFilters?: Record<string, string[]>;
  /** trường đơn vị để chọn ở đầu trang (đơn vị xúc / PXVT) */
  unitDim: string;
  unitLabel: string;
  /** cho chọn một ngày (biểu ngày) */
  daily?: boolean;
  /** CHỈ xem từng ngày (không có "Cả tháng"), mặc định ngày gần nhất có số liệu — biểu ngày mà cả tháng ra hàng nghìn cột (03A) */
  dayOnly?: boolean;
  /** trường gom thêm sau colDim (vd nơi dỡ tải, chủng loại hàng) — chỉ để chọn dòng cho cột, không thành dòng / cột riêng */
  extraDims?: string[];
  /** cột số tính thêm trên mỗi dòng đã gom (vd "qty" = tấn nếu Than, m3 nếu Đất) */
  derive?: Record<string, (l: CrossLine) => number | null>;
  /** nhãn hiển thị của nhóm / dòng (vd "1" → "Ca 1", "Dat_SX" → "Đất sản xuất") */
  labelOf?: (kind: "group" | "row", value: string) => string;
  /** chỉ giữ các dòng đã gom thoả điều kiện (vd chủng loại hàng có chữ "làm đường") — lọc theo tên, máy chủ chỉ lọc đúng giá trị */
  keep?: (l: CrossLine) => boolean;
  columns: (cols: { cls: string; col: string }[], lines: CrossLine[]) => CrossColumn[];
  /** dòng tổng ở trên cùng (như mẫu 5a) thay vì cuối bảng */
  totalFirst?: boolean;
  /** thêm bảng tổng hợp theo máy xúc (m3 đất, tấn than, tkm) ngay dưới bảng chính — mẫu 03A (2026-12-21) */
  excavatorSummary?: boolean;
  footnote?: string;
  signers: string[];
}

export interface CrossRow {
  kind: "total" | "group" | "row";
  no: string;
  label: string;
  cells: (number | null)[];
}

export interface CrossTable {
  columns: CrossColumn[];
  rows: CrossRow[];
  truncated: boolean;
}

/** Trường gửi máy chủ, theo thứ tự khoá của mỗi dòng trả về. */
export function crossDims(spec: CrossSpec): string[] {
  return [...(spec.groupDim ? [spec.groupDim] : []), spec.rowDim, ...(spec.splitClass ? ["class"] : []), spec.colDim, ...(spec.extraDims ?? [])];
}

/**
 * Nhãn của giá trị BỎ TRỐNG theo trường (2026-12-20, rà soát biểu Kế toán: thay "(trống)" khó hiểu). Vd chuyến PXVT6 chở than / xít
 * từ bãi, sàng, nghiền không ghi máy xúc → dòng / cột "Không ghi máy xúc (bốc tại bãi, sàng)".
 */
const BLANK_LABEL: Record<string, string> = {
  excavator: "Không ghi máy xúc (bốc tại bãi, sàng)",
  vehicleType: "Chưa có chủng loại xe",
  vehicle: "Chưa có số xe",
  cargoType: "Chưa có chủng loại hàng",
  product: "Chưa có sản phẩm nghiệm thu",
  seamGroup: "Chưa có vỉa",
  loadingPoint: "Chưa có nơi nhận tải",
  shift: "Chưa có ca",
};
export const blankLabel = (dim?: string) => (dim && BLANK_LABEL[dim]) || "(trống)";

const TRUNC = "__TRUNCATED__";
const num = (x: number | string | null | undefined): number | null => (x === null || x === undefined || x === "" ? null : Number(x));
export const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });

/** Dòng máy chủ (keys theo crossDims, values theo spec.measures) → CrossLine. */
export function toLines(spec: CrossSpec, raw: { keys: string[]; values: (number | string | null)[] }[]): { lines: CrossLine[]; truncated: boolean } {
  const truncated = raw.some((l) => l.keys[0] === TRUNC);
  const lines = raw
    .filter((l) => l.keys[0] !== TRUNC)
    .map((l) => {
      let i = 0;
      const group = spec.groupDim ? l.keys[i++] ?? "" : "";
      const row = l.keys[i++] ?? "";
      const cls = spec.splitClass ? l.keys[i++] ?? "" : "";
      const col = l.keys[i++] ?? "";
      const v: Record<string, number | null> = {};
      spec.measures.forEach((m, j) => (v[m] = num(l.values[j])));
      const line: CrossLine = { group, row, cls, col, v };
      if (spec.extraDims?.length) line.x = Object.fromEntries(spec.extraDims.map((d) => [d, l.keys[i++] ?? ""]));
      if (spec.derive) for (const [k, f] of Object.entries(spec.derive)) v[k] = f(line);
      return line;
    })
    .filter((l) => !spec.keep || spec.keep(l));
  return { lines, truncated };
}

/** Các cột (Đất/Than × giá trị cột) có số, Đất trước Than, trong mỗi khối xếp theo tên. */
export function distinctCols(lines: CrossLine[]): { cls: string; col: string }[] {
  const seen = new Map<string, { cls: string; col: string }>();
  for (const l of lines) seen.set(`${l.cls}\u0001${l.col}`, { cls: l.cls, col: l.col });
  const clsRank = (c: string) => (c === "Đất" ? 0 : c === "Than" ? 1 : 2);
  return [...seen.values()].sort((a, b) => clsRank(a.cls) - clsRank(b.cls) || (a.col ? 0 : 1) - (b.col ? 0 : 1) || natural(a.col, b.col));
}

function sumCell(lines: CrossLine[], c: CrossColumn): number | null {
  const add = (id: string) => {
    let s: number | null = null;
    for (const l of lines) if (c.pick(l) && l.v[id] != null) s = (s ?? 0) + (l.v[id] as number);
    return s;
  };
  if (typeof c.measure === "string") return add(c.measure);
  const n = add(c.measure[0]);
  const d = add(c.measure[1]);
  return n == null || d == null || d === 0 ? null : n / d;
}

/** Dựng bảng: dòng tổng, (nhóm + dòng con đánh số 1, 2…) hoặc dòng đánh số liên tục. */
export function buildCross(spec: CrossSpec, lines: CrossLine[], truncated = false): CrossTable {
  const columns = spec.columns(distinctCols(lines), lines);
  const cellsOf = (sub: CrossLine[]) => columns.map((c) => sumCell(sub, c));
  const rows: CrossRow[] = [];
  const lab = (k: "group" | "row", v: string) => (!v ? blankLabel(k === "group" ? spec.groupDim : spec.rowDim) : spec.labelOf ? spec.labelOf(k, v) : v);
  const byKey = <K extends "group" | "row">(src: CrossLine[], k: K) => {
    const m = new Map<string, CrossLine[]>();
    for (const l of src) {
      const key = l[k] || "";
      (m.get(key) ?? m.set(key, []).get(key)!).push(l);
    }
    // giá trị bỏ trống xếp cuối nhóm
    return [...m.entries()].sort((a, b) => (!a[0] ? 1 : 0) - (!b[0] ? 1 : 0) || natural(a[0], b[0]));
  };
  if (spec.groupDim) {
    byKey(lines, "group").forEach(([g, sub], gi) => {
      rows.push({ kind: "group", no: String(gi + 1), label: lab("group", g), cells: cellsOf(sub) });
      for (const [r, rs] of byKey(sub, "row")) rows.push({ kind: "row", no: "", label: lab("row", r), cells: cellsOf(rs) });
    });
  } else {
    byKey(lines, "row").forEach(([r, rs], i) => rows.push({ kind: "row", no: String(i + 1), label: lab("row", r), cells: cellsOf(rs) }));
  }
  if (lines.length) {
    const total: CrossRow = { kind: "total", no: "", label: "Tổng cộng", cells: cellsOf(lines) };
    if (spec.totalFirst) rows.unshift(total);
    else rows.push(total);
  }
  return { columns, rows, truncated };
}

/** Một dòng của bảng tổng hợp theo máy xúc: số chuyến, m3 + tkm đất, tấn + tkm than, tổng tkm. */
export interface ExcavatorSummaryRow {
  label: string;
  total: boolean;
  cells: number[];
}
export const EXCAVATOR_SUMMARY_HEAD = ["Số chuyến", "Đất (m3)", "Tkm đất", "Than (tấn)", "Tkm than", "Tổng Tkm"] as const;

/** Gom các dòng của bảng chính theo máy xúc (trường phụ "excavator"), cộng m3 / tkm của đất và tấn / tkm của than; dòng cuối = tổng cộng. */
export function excavatorSummary(lines: CrossLine[]): ExcavatorSummaryRow[] {
  const by = new Map<string, number[]>();
  const add = (acc: number[], l: CrossLine) => {
    const v = (id: string) => l.v[id] ?? 0;
    acc[0] += v("tripCount");
    if (l.cls === "Đất") { acc[1] += v("totalM3"); acc[2] += v("totalTkm"); }
    else if (l.cls === "Than") { acc[3] += v("totalTon"); acc[4] += v("totalTkm"); }
    acc[5] += v("totalTkm");
  };
  const all = [0, 0, 0, 0, 0, 0];
  for (const l of lines) {
    const k = l.x?.excavator ?? "";
    add(by.get(k) ?? by.set(k, [0, 0, 0, 0, 0, 0]).get(k)!, l);
    add(all, l);
  }
  const rows = [...by.entries()]
    .sort((a, b) => (!a[0] ? 1 : 0) - (!b[0] ? 1 : 0) || natural(a[0], b[0]))
    .map(([k, cells]) => ({ label: k || blankLabel("excavator"), total: false, cells }));
  return rows.length ? [...rows, { label: "Tổng cộng", total: true, cells: all }] : [];
}

/** Ô tiêu đề gộp: các cột liền nhau cùng h1 (và cùng h2) gộp thành một ô; tầng trống kéo dài ô tầng trên xuống. */
export interface HeadCell {
  text: string;
  colSpan: number;
  rowSpan: number;
}
export function headerRows(columns: CrossColumn[]): HeadCell[][] {
  const r1: HeadCell[] = [];
  const r2: HeadCell[] = [];
  const r3: HeadCell[] = [];
  let i = 0;
  while (i < columns.length) {
    let j = i;
    while (j < columns.length && columns[j].h1 === columns[i].h1) j++;
    const block = columns.slice(i, j);
    const noSub = block.every((c) => !c.h2 && !c.h3);
    if (noSub) {
      r1.push({ text: columns[i].h1, colSpan: block.length, rowSpan: 3 });
    } else {
      r1.push({ text: columns[i].h1, colSpan: block.length, rowSpan: 1 });
      let k = 0;
      while (k < block.length) {
        let m = k;
        while (m < block.length && block[m].h2 === block[k].h2) m++;
        const sub = block.slice(k, m);
        if (!block[k].h2) sub.forEach((c) => r2.push({ text: c.h3, colSpan: 1, rowSpan: 2 }));
        else if (sub.every((c) => !c.h3)) r2.push({ text: block[k].h2, colSpan: sub.length, rowSpan: 2 });
        else {
          r2.push({ text: block[k].h2, colSpan: sub.length, rowSpan: 1 });
          sub.forEach((c) => r3.push({ text: c.h3, colSpan: 1, rowSpan: 1 }));
        }
        k = m;
      }
    }
    i = j;
  }
  return [r1, r2, r3];
}

export const fmtCross = (v: number | null, scale: number): string =>
  v === null || v === 0 ? "" : v.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: scale });

const isEarth = (l: CrossLine) => l.cls === "Đất";
const isCoal = (l: CrossLine) => l.cls === "Than";

/** Mẫu 02A-CTKT-KT: dòng = máy xúc; Đất đá (m3) [Tổng cộng, từng SP nghiệm thu đất], Than (tấn) [Tổng cộng, từng SP than]. */
const SPEC_02A: CrossSpec = {
  id: "02A",
  formCode: "MẪU 02A-CTKT-KT",
  title: "BẢNG TỔNG HỢP THỐNG KÊ THAN, ĐẤT",
  rowLabel: "Máy xúc",
  rowDim: "excavator",
  splitClass: true,
  colDim: "product",
  measures: ["totalM3", "totalTon"],
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  daily: true,
  columns: (cols) => {
    const earth = cols.filter((c) => c.cls === "Đất");
    const coal = cols.filter((c) => c.cls === "Than");
    const head = "Sản lượng thực hiện";
    return [
      { h1: head, h2: "Đất đá (m3)", h3: "Tổng cộng", pick: isEarth, measure: "totalM3", scale: 1 },
      ...earth.map((c) => ({ h1: head, h2: "Đất đá (m3)", h3: c.col, pick: (l: CrossLine) => isEarth(l) && l.col === c.col, measure: "totalM3", scale: 1 })),
      { h1: head, h2: "Than (tấn)", h3: "Tổng cộng", pick: isCoal, measure: "totalTon", scale: 1 },
      ...coal.map((c) => ({ h1: head, h2: "Than (tấn)", h3: c.col, pick: (l: CrossLine) => isCoal(l) && l.col === c.col, measure: "totalTon", scale: 1 })),
    ];
  },
  footnote: "(*) Gửi vào ngày hôm sau về Phòng Kế toán (Bộ phận thống kê).",
  signers: ["Người lập biểu", "Quản đốc"],
};

/** Mẫu 5a / 6a PXVT: nhóm = SP nghiệm thu, dòng = máy xúc; cột = từng chủng loại xe × (Chuyến, m3|Tấn, Tkm) + Tổng. */
function pxvtSpec(id: "5A" | "6A"): CrossSpec {
  const coal = id === "6A";
  const vol = coal ? "totalTon" : "totalM3";
  const volLabel = coal ? "Tấn" : "m3";
  return {
    id,
    formCode: coal ? "Mẫu 6a" : "Mẫu 5a",
    title: coal ? "BÁO CÁO SẢN LƯỢNG THAN - SỐ THỐNG KÊ" : "BÁO CÁO SẢN LƯỢNG ĐẤT - SỐ THỐNG KÊ",
    rowLabel: "Máy xúc",
    groupDim: "product",
    rowDim: "excavator",
    colDim: "vehicleType",
    measures: ["tripCount", vol, "totalTkm"],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    columns: (cols) => {
      const types = [...new Set(cols.map((c) => c.col))];
      const block = (h1: string, pick: (l: CrossLine) => boolean): CrossColumn[] => [
        { h1, h2: "", h3: "Chuyến", pick, measure: "tripCount", scale: 0 },
        { h1, h2: "", h3: volLabel, pick, measure: vol, scale: 1 },
        { h1, h2: "", h3: "Tkm", pick, measure: "totalTkm", scale: 0 },
      ];
      return [...types.flatMap((t) => block(t || blankLabel("vehicleType"), (l) => l.col === t)), ...block("TỔNG", () => true)];
    },
    signers: ["Phòng KTTCTK", "TK.TH", "Quản đốc"],
  };
}

/** Mẫu 04B-PXVT: tổng hợp nghiệm thu theo SỐ TRẮC ĐỊA — nhóm = chủng loại xe, dòng = số xe; cột = SP đất × (M3, Tkm), Tổng đất, SP than × (Tấn, Tkm), CĐBQ. */
const SPEC_04B: CrossSpec = {
  id: "04B",
  formCode: "Phụ lục 01: Mẫu 04B-PXVT",
  title: "TỔNG HỢP NGHIỆM THU SẢN LƯỢNG (THEO SỐ TRẮC ĐỊA)",
  rowLabel: "Số xe",
  groupDim: "vehicleType",
  rowDim: "vehicle",
  splitClass: true,
  colDim: "product",
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const out: CrossColumn[] = [];
    const pair = (h1: string, pick: (l: CrossLine) => boolean, coal: boolean) => {
      out.push({ h1, h2: "", h3: coal ? "Tấn" : "M3", pick, measure: coal ? "surveyTon" : "surveyM3", scale: 1 });
      out.push({ h1, h2: "", h3: "Tkm", pick, measure: "surveyTkm", scale: 0 });
    };
    for (const c of cols.filter((x) => x.cls === "Đất")) pair(c.col, (l) => isEarth(l) && l.col === c.col, false);
    pair("Tổng đất", isEarth, false);
    for (const c of cols.filter((x) => x.cls === "Than")) pair(c.col, (l) => isCoal(l) && l.col === c.col, true);
    out.push({ h1: "Cung độ BQ (km)", h2: "", h3: "", pick: () => true, measure: ["surveyTkm", "surveyTon"], scale: 3 });
    return out;
  },
  signers: ["Người lập biểu", "Quản đốc", "Đại diện các tổ xe"],
};

export const CROSS_SPECS: Record<string, CrossSpec> = { "02A": SPEC_02A, "5A": pxvtSpec("5A"), "6A": pxvtSpec("6A"), "04B": SPEC_04B };
