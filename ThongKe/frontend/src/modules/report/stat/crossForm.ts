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
  /** mục lớn (spec.sectionOf), vd "A. Vận chuyển đất" */
  sec?: string;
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
  /** nhãn riêng của cột (vd "route" — cột tuyến của 03A) để dòng cộng cuối biểu chọn cột */
  tag?: string;
  /** cột tuyến của 03A: giá trị từng thuộc tính (chủng loại hàng, vỉa, tầng, nâng tải, máy xúc, nơi đổ, cung độ) — mỗi giá trị một hàng tiêu đề */
  attrs?: string[];
}

/** Dòng chèn "trong đó" ngay dưới một dòng / nhóm / mục: cộng các dòng đã gom thoả pick. */
export interface CrossNote {
  /** số TT riêng của dòng (vd "1.1"), mặc định để trống */
  no?: string;
  label: string;
  pick: (l: CrossLine) => boolean;
}

export interface CrossSpec {
  id: string;
  /** bố cục riêng đúng tờ mẫu giấy: "daily3a" = 03A (pxvt03.ts); "b4" = bản thanh toán B4 (đầu tờ + dòng theo tờ lương, b4.ts) */
  paper?: "daily3a" | "b4";
  /** tờ mẫu không có cột TT (số mục nằm trong tên dòng) */
  noTT?: boolean;
  /** ô bằng 0 ghi "-" như tờ mẫu (mặc định để trống) */
  zeroDash?: boolean;
  /** biểu phụ thuộc đơn vị đang chọn / ngày lễ trong tháng: trả bản spec đã gắn hai thứ đó (B4) — có hàm này thì hiện ô "Ngày lễ" */
  configure?: (o: { unit: string; holidays: number[] }) => CrossSpec;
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
  /**
   * Khoá mục / nhóm / dòng TÍNH từ dòng đã gom (biểu chia theo chỉ tiêu nghiệp vụ, vd "Đất CBSX", "Đất PCMB" — mẫu 5a, B3, B4).
   * Trả null = bỏ dòng. Khoá dạng sortKey() ("01|I|Vận chuyển đất") để giữ đúng thứ tự và số TT của mẫu giấy.
   */
  sectionOf?: (l: CrossLine) => string | null;
  groupOf?: (l: CrossLine) => string | null;
  rowOf?: (l: CrossLine) => string | null | undefined;
  /** dòng "trong đó" chèn sau dòng có khoá "section:<k>" / "group:<k>" / "row:<k>" */
  notes?: Record<string, CrossNote[]>;
  /** chỉ hiện dòng mục (và dòng trong đó của mục), không liệt kê dòng con (mẫu B2 "Các chỉ tiêu thực hiện") */
  sectionsOnly?: boolean;
  /** nhãn dòng tổng (mặc định "Tổng cộng") */
  totalLabel?: string;
  /** dòng cộng nhóm đặt SAU các dòng của nhóm, nhãn "Cộng <nhóm>" (mẫu 03A: Cộng ca 1) */
  groupTotalAfter?: boolean;
  /** dòng cộng thêm ngay dưới dòng tổng: mỗi cột cộng lại bằng cột số khác, null = để trống (03A: M3 đất / tấn than, Tkm) */
  footer?: { label: string; measure: (c: CrossColumn) => CrossColumn["measure"] | null }[];
  /** đoạn văn trước bảng (biên bản nghiệm thu: "Căn cứ tình hình thực hiện…") */
  preamble?: string;
  footnote?: string;
  signers: string[];
  /** biểu có bố cục dòng cố định theo mẫu giấy (5A / 6A): tự dựng dòng, cells = cộng các dòng đã gom theo từng cột */
  buildRows?: (lines: CrossLine[], cells: (sub: CrossLine[]) => (number | null)[]) => CrossRow[];
  /** hai cột chữ kèm theo mỗi dòng: trước và sau cột tên dòng (5A / 6A: "QLTB" | Máy xúc | "Mã hàng") */
  sideColumns?: [string, string];
}

/** Khoá có thứ tự cho sectionOf / groupOf / rowOf: "01|I|Vận chuyển đất" → xếp theo 01, cột TT = "I", nhãn = "Vận chuyển đất". */
export const sortKey = (order: number, no: string, label: string) => `${String(order).padStart(2, "0")}|${no}|${label}`;
const parseKey = (k: string): { no: string; label: string } | null => {
  const m = /^\d{2}\|([^|]*)\|(.*)$/.exec(k);
  return m ? { no: m[1], label: m[2] } : null;
};

export interface CrossRow {
  kind: "total" | "section" | "group" | "row" | "note";
  no: string;
  label: string;
  cells: (number | null)[];
  /** chữ ở hai cột kèm theo (spec.sideColumns) */
  before?: string;
  after?: string;
}

export interface CrossTable {
  columns: CrossColumn[];
  rows: CrossRow[];
  truncated: boolean;
}

/** Trường gửi máy chủ, theo thứ tự khoá của mỗi dòng trả về. */
/**
 * Biểu có cột / nhóm là chủng loại hàng: lấy thêm MÃ của chính chuyến (dim cuối). Nhiều mã trùng tên (B.TRON / B.TRON.cũ,
 * ĐĐLT (CBDD) / ĐĐLT.Baichua) nên tra theo tên ra nhầm mã và gộp hai mã làm một.
 */
const byCargoCode = (spec: CrossSpec) => spec.colDim === "cargoType" || (spec.groupDim === "cargoType" && !spec.groupOf);

export function crossDims(spec: CrossSpec): string[] {
  return [...(spec.groupDim ? [spec.groupDim] : []), spec.rowDim, ...(spec.splitClass ? ["class"] : []), spec.colDim, ...(spec.extraDims ?? []), ...(byCargoCode(spec) ? ["cargoTypeCode"] : [])];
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
      const cargoCode = byCargoCode(spec) ? (l.keys[i++] ?? "").trim() : "";
      if (spec.derive) for (const [k, f] of Object.entries(spec.derive)) v[k] = f(line);
      // khoá tính: tính cả ba trên dòng gốc rồi mới gán, để rowOf còn thấy nhóm / dòng gốc
      const sec = spec.sectionOf?.(line);
      const grp = spec.groupOf?.(line);
      const row2 = spec.rowOf?.(line);
      if (sec === null || grp === null || row2 === null) return null;
      if (sec !== undefined) line.sec = sec;
      if (grp !== undefined) line.group = grp;
      if (row2 !== undefined) line.row = row2;
      return { line, cargoCode };
    })
    .filter((r): r is { line: CrossLine; cargoCode: string } => !!r && (!spec.keep || spec.keep(r.line)))
    // đổi sang mã SAU khi phân loại: mọi quy tắc chọn dòng vẫn xét theo tên chủng loại hàng
    .map(({ line, cargoCode }) => {
      if (cargoCode && spec.colDim === "cargoType") line.col = cargoCode;
      if (cargoCode && spec.groupDim === "cargoType" && !spec.groupOf) line.group = cargoCode;
      return line;
    });
  return { lines, truncated };
}

/** Bỏ dấu, chữ thường: "Đất đá lẫn than vỉa" → "dat da lan than via". */
export const foldVi = (s: string | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

/** Chuyến chở Roda (mức tải 2/3). Trường loadLevel = "Đủ tải" / "RODA_2_3" / số tự nhập (mức tải khác). */
export const isRodaLine = (l: CrossLine) => /roda/.test(foldVi(l.x?.loadLevel));
/**
 * Tên cột xe như mẫu giấy Cao Sơn: chủng loại + hạng (chữ đầu của mã hạng, C1/C2 → C) + " - Roda" nếu chở Roda
 * — "CAT777E_C", "CAT777E_C - Roda" (mẫu 5a / 6a / B4, 2026-12-21). Cần extraDims vehicleRank, loadLevel; colDim = vehicleType.
 */
export const vehicleColKey = (l: CrossLine) => {
  if (!l.col) return "";
  const rank = (l.x?.vehicleRank ?? "").trim().charAt(0).toUpperCase();
  return `${l.col}${rank ? `_${rank}` : ""}${isRodaLine(l) ? " - Roda" : ""}`;
};
/** Các cột xe có số trong kỳ, theo tên (bản Roda đứng ngay sau bản thường). */
export const vehicleColKeys = (lines: CrossLine[]) =>
  [...new Set(lines.map(vehicleColKey))].sort((a, b) => (!a ? 1 : 0) - (!b ? 1 : 0) || natural(a, b));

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

/**
 * Dựng bảng: [mục →] [nhóm →] dòng, kèm dòng "trong đó" (spec.notes), dòng tổng (trên cùng hoặc cuối) và dòng cộng cuối (spec.footer).
 * Số TT: mục lấy từ khoá sortKey, nhóm đánh 1, 2… (trong mỗi mục), dòng đánh 1, 2… khi không có nhóm.
 */
export function buildCross(spec: CrossSpec, lines: CrossLine[], truncated = false, cargoCodes: Record<string, string> = {}): CrossTable {
  // chủng loại hàng HIỂN THỊ theo mã (chủ dự án 2026-12-23: "user quen dùng mã") — phân loại chuyến vẫn theo tên như cũ
  const code = (v: string) => cargoCodes[v.trim()] || v;
  const columns = spec.columns(distinctCols(lines), lines).map((c) =>
    spec.colDim === "cargoType" ? { ...c, h1: code(c.h1), h2: code(c.h2), h3: code(c.h3), ...(c.attrs ? { attrs: [code(c.attrs[0]), ...c.attrs.slice(1)] } : {}) } : c,
  );
  const cellsOf = (sub: CrossLine[]) => columns.map((c) => sumCell(sub, c));
  if (spec.buildRows) return { columns, rows: lines.length ? spec.buildRows(lines, cellsOf) : [], truncated };
  const rows: CrossRow[] = [];
  const hasGroup = !!(spec.groupDim || spec.groupOf);
  const lab = (k: "section" | "group" | "row", v: string) => {
    const p = parseKey(v);
    if (p) return p.label;
    if (!v) return blankLabel(k === "group" ? spec.groupDim : k === "row" ? spec.rowDim : undefined);
    const dim = k === "group" ? spec.groupDim : k === "row" ? spec.rowDim : undefined;
    const shown = dim === "cargoType" ? code(v) : v;
    return spec.labelOf && k !== "section" ? spec.labelOf(k, shown) : shown;
  };
  const noOf = (v: string, fallback: string) => parseKey(v)?.no ?? fallback;
  const byKey = (src: CrossLine[], k: "sec" | "group" | "row") => {
    const m = new Map<string, CrossLine[]>();
    for (const l of src) {
      const key = l[k] || "";
      (m.get(key) ?? m.set(key, []).get(key)!).push(l);
    }
    // giá trị bỏ trống xếp cuối nhóm
    return [...m.entries()].sort((a, b) => (!a[0] ? 1 : 0) - (!b[0] ? 1 : 0) || natural(a[0], b[0]));
  };
  const notes = (key: string, sub: CrossLine[]) => {
    for (const n of spec.notes?.[key] ?? []) rows.push({ kind: "note", no: n.no ?? "", label: n.label, cells: cellsOf(sub.filter(n.pick)) });
  };
  const emitRows = (src: CrossLine[], numbered: boolean, firstNo = "") =>
    byKey(src, "row").forEach(([r, rs], i) => {
      rows.push({ kind: "row", no: noOf(r, numbered ? String(i + 1) : i === 0 ? firstNo : ""), label: lab("row", r), cells: cellsOf(rs) });
      notes(`row:${r}`, rs);
    });
  const emitGroups = (src: CrossLine[]) =>
    byKey(src, "group").forEach(([g, gs], gi) => {
      const head: CrossRow = { kind: "group", no: noOf(g, String(gi + 1)), label: lab("group", g), cells: cellsOf(gs) };
      if (spec.groupTotalAfter) {
        emitRows(gs, false, head.label);
        rows.push({ ...head, no: "", label: `Cộng ${head.label.charAt(0).toLowerCase()}${head.label.slice(1)}` });
        notes(`group:${g}`, gs);
      } else {
        rows.push(head);
        notes(`group:${g}`, gs);
        emitRows(gs, false);
      }
    });
  const emitBody = (src: CrossLine[]) => (hasGroup ? emitGroups(src) : emitRows(src, true));
  if (spec.sectionOf) {
    byKey(lines, "sec").forEach(([s, ss], si) => {
      rows.push({ kind: "section", no: noOf(s, String(si + 1)), label: lab("section", s), cells: cellsOf(ss) });
      notes(`section:${s}`, ss);
      if (!spec.sectionsOnly) emitBody(ss);
    });
  } else emitBody(lines);
  if (lines.length) {
    const total: CrossRow = { kind: "total", no: "", label: spec.totalLabel ?? "Tổng cộng", cells: cellsOf(lines) };
    const foot: CrossRow[] = (spec.footer ?? []).map((f) => ({
      kind: "total",
      no: "",
      label: f.label,
      cells: columns.map((c) => {
        const m = f.measure(c);
        return m === null ? null : sumCell(lines, { ...c, measure: m });
      }),
    }));
    if (spec.totalFirst) rows.unshift(total, ...foot);
    else rows.push(total, ...foot);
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
  v === null || v === 0 ? "" : v.toLocaleString("vi-VN", { minimumFractionDigits: scale === 3 ? 3 : 0, maximumFractionDigits: scale }); // scale 3 = Cung độ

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
  measures: ["surveyM3", "surveyTon"],
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  daily: true,
  columns: (cols) => {
    const earth = cols.filter((c) => c.cls === "Đất");
    const coal = cols.filter((c) => c.cls === "Than");
    const head = "Sản lượng thực hiện";
    return [
      { h1: head, h2: "Đất đá (m3)", h3: "Tổng cộng", pick: isEarth, measure: "surveyM3", scale: 0 },
      ...earth.map((c) => ({ h1: head, h2: "Đất đá (m3)", h3: c.col, pick: (l: CrossLine) => isEarth(l) && l.col === c.col, measure: "surveyM3", scale: 0 })),
      { h1: head, h2: "Than (tấn)", h3: "Tổng cộng", pick: isCoal, measure: "surveyTon", scale: 0 },
      ...coal.map((c) => ({ h1: head, h2: "Than (tấn)", h3: c.col, pick: (l: CrossLine) => isCoal(l) && l.col === c.col, measure: "surveyTon", scale: 0 })),
    ];
  },
  footnote: "(*) Gửi vào ngày hôm sau về Phòng Kế toán (Bộ phận thống kê).",
  signers: ["Người lập biểu", "Quản đốc"],
};

/** Biểu dùng chung ở mục Báo cáo thống kê. Mẫu 5a / 6a / 04B (cột theo chủng loại hàng, xe Roda) dựng ở ktForms.ts — cùng id "5A", "6A", "04B". */
export const CROSS_SPECS: Record<string, CrossSpec> = { "02A": SPEC_02A };
