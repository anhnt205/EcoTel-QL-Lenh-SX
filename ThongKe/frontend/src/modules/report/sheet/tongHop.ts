/**
 * Báo cáo quyết toán nhiên liệu các công trường Khai thác (NTNL-TONG-HOP-DNMM) — 2026-12-23, chủ dự án: "bỏ hết mấy chỗ thừa này đi, bản này là tổng
 * hợp các bản của đơn vị nên bạn lấy số cho tôi".
 *  - Thân biểu (công trường I…VI: CTKT1, CTKT2, CTKT3, Khoan, CKCĐ, STTT) dựng lại từ BẢN ĐÃ LƯU MỚI NHẤT của tháng của từng biểu đơn vị
 *    (Ctr KT-1, Ctr KT2, CT KT3, CT Khoan, CKCĐ, Ctr STTT): mỗi nhóm máy / máy của biểu đơn vị thành một dòng; máy không có số nào bị bỏ.
 *  - Số lấy theo cột tương ứng: Sản lượng, Giờ, Tổng NLĐM hiện hành, Tổng NLĐM điều chỉnh công ty, NLTH, dầu nhờn TH, dầu lọc, mỡ máy TH —
 *    tính đủ công thức của biểu đơn vị (số tự động đã chụp lúc lưu + số gõ tay).
 *  - Dòng nhóm / công trường cộng các dòng dưới; lít/đơn vị SP, so sánh, % là công thức.
 *  - Các phân xưởng / phòng không có biểu đơn vị trong hệ thống (PX SC1/2/3, Phòng TB) giữ nguyên dòng mẫu, gõ tay; dòng TỔNG cộng tất cả.
 *  - Bỏ các cột kế hoạch dầu mỡ / so sánh dầu mỡ / NLĐM điều chỉnh đơn vị (mẫu Excel để trống hoặc tính từ hệ số không còn dùng).
 */
import { createCatalogService } from "@/modules/catalog/catalogService";
import { conveyorService, type VersionDetail } from "../conveyor/conveyorService";
import { reportKeyOf } from "../reportKey";
import type { Value } from "./sheetFormula";
import { evaluator, parseNumber, prepare, type CellRec, type Overrides, type SheetModel } from "./sheetModel";
import { loadSheetModel } from "./sheetModels";
import { buildRowDynModel, cleanRowLayout, ROW_DYN_SPECS, rowDynLayout, rowDynRequest, rowDynSources, rowPositions } from "./rowDynamic";
import { boundCells, defaultSourcesFor, effectiveFilters, type SourceValues } from "./sheetSources";

export const TONG_HOP_CODE = "NTNL-TONG-HOP-DNMM";

/** Cột của biểu tổng hợp nhận số từ biểu đơn vị. */
export const TH_COLS = {
  sl: 4, // D Sản lượng
  gio: 5, // E Giờ
  nldmHh: 6, // F Tổng NLĐM hiện hành
  nldmCty: 7, // G Tổng NLĐM điều chỉnh công ty
  nlth: 9, // I Thực hiện (lít)
  dnVh: 17, // Q dầu nhờn TH: VH
  dnGt: 18, // R Giải trình
  dnBd: 19, // S BD
  dnTong: 20, // T Tổng
  locBs: 21, // U dầu lọc: Bổ sung
  locXt: 22, // V Xúc tráng
  moVh: 30, // AD mỡ máy TH: VH
  moGt: 31, // AE Giải trình
  moBd: 32, // AF BD
  moTong: 33, // AG Tổng
} as const;
type ThKey = keyof typeof TH_COLS;
export const TH_VALUE_COLS: number[] = Object.values(TH_COLS);
/** H (NLĐM điều chỉnh), M…P (dầu nhờn KH), W…AC (so sánh dầu, mỡ KH), AH (lít/1000 trùng cột J), AI (mỡ TH − KH: KH không có) */
export const TH_HIDDEN_COLS = [8, 13, 14, 15, 16, 23, 24, 25, 26, 27, 28, 29, 34, 35];

/** Cách tính "lít / đơn vị SP" (cột J) của công trường: lít/1000 m3 (tấn), lít/mks, lít/giờ. */
type Rate = "per1000" | "perUnit" | "perHour";
export interface UnitSpec {
  code: string;
  /** tên biểu đơn vị (ghi chú trên màn) */
  label: string;
  /** dòng công trường trong mẫu tổng hợp (lấy STT, tên, đơn vị tính, kiểu ô) */
  sectionRow: number;
  rate: Rate;
  /** dòng đầu phần máy của biểu đơn vị (mẫu cố định) */
  bodyFrom: number;
  cols: Partial<Record<ThKey, number>>;
}
/** Thứ tự = thứ tự công trường trong mẫu (I…VI). Số cột theo mẫu từng biểu đơn vị (A = 1). */
export const UNIT_SPECS: UnitSpec[] = [
  {
    code: "NTNL-CTR-KT1", label: "Ctr KT-1", sectionRow: 17, rate: "per1000", bodyFrom: 11,
    cols: { sl: 5, gio: 14, nldmHh: 35, nldmCty: 36, nlth: 38, dnVh: 41, dnGt: 42, dnBd: 43, dnTong: 44, locBs: 45, locXt: 46, moVh: 47, moGt: 48, moBd: 49, moTong: 50 },
  },
  {
    code: "NTNL-CTR-KT2", label: "Ctr KT2", sectionRow: 35, rate: "per1000", bodyFrom: 11,
    cols: { sl: 3, dnVh: 8, dnGt: 9, dnBd: 10, dnTong: 11, locBs: 12, locXt: 13, moVh: 14, moBd: 15, moTong: 16 },
  },
  {
    code: "NTNL-CT-KT3", label: "CT KT3", sectionRow: 47, rate: "per1000", bodyFrom: 10,
    cols: { sl: 4, gio: 14, nldmHh: 19, nldmCty: 20, nlth: 22, dnVh: 25, dnGt: 26, dnBd: 27, dnTong: 28, locBs: 29, locXt: 30, moVh: 31, moGt: 32, moBd: 33, moTong: 34 },
  },
  {
    code: "NTNL-CT-KHOAN", label: "CT Khoan", sectionRow: 67, rate: "perUnit", bodyFrom: 11,
    cols: { sl: 4, gio: 14, nldmHh: 35, nldmCty: 36, nlth: 38, dnVh: 41, dnGt: 42, dnBd: 43, dnTong: 44, locBs: 45, locXt: 46, moVh: 47, moBd: 48, moTong: 49 },
  },
  {
    code: "NTNL-CKCD", label: "CT CKCĐ", sectionRow: 97, rate: "perHour", bodyFrom: 10,
    cols: { gio: 9, nldmHh: 22, nldmCty: 23, nlth: 25, dnVh: 28, dnGt: 29, dnBd: 30, dnTong: 31, locBs: 32, locXt: 33, moVh: 34, moGt: 35, moBd: 36, moTong: 37 },
  },
  {
    code: "NTNL-CTR-STTT", label: "Ctr STTT", sectionRow: 141, rate: "per1000", bodyFrom: 10,
    cols: { sl: 4, gio: 11, nldmHh: 27, nldmCty: 28, nlth: 30, dnVh: 33, dnGt: 34, dnBd: 35, dnTong: 36, locBs: 37, locXt: 38, moVh: 39, moGt: 40, moBd: 41, moTong: 42 },
  },
];
/** Mẫu tổng hợp: thân biểu (công trường I…VI) từ dòng 17 tới trước dòng 173 (PX SC2) — phần sau giữ nguyên, dời theo số dòng. */
const BODY_FROM = 17;
const TAIL_FROM = 173;
const GROUP_STYLE_ROW = 18;
const MACHINE_STYLE_ROW = 19;

/** Số theo cột tổng hợp (khoá = số cột). */
export type ThValues = Record<string, number>;
export interface ThMachine { name: string; v: ThValues }
/** Nhóm máy: có máy → dòng nhóm cộng các máy; không có máy (máy phát, sàng…) → dòng nhóm mang số của chính nó. */
export interface ThGroup { name: string; v: ThValues; machines: ThMachine[] }
export interface ThSection {
  code: string;
  /** bản đơn vị đã đọc ("Ver.03 · Nguyễn A"); null = tháng này chưa lưu bản nào → số tự động mới nhất của biểu đơn vị (không có phần gõ tay) */
  from: string | null;
  groups: ThGroup[];
}

const num = (v: Value): number | null => {
  if (typeof v === "number") return Number.isFinite(v) ? v : null;
  if (typeof v === "string") return parseNumber(v);
  return null;
};
const hasNumber = (v: ThValues) => Object.values(v).some((x) => x !== 0);

/** Số của một dòng biểu đơn vị theo cột tổng hợp (bỏ ô trống / bằng 0). */
function rowValues(spec: UnitSpec, get: (r: number, c: number) => Value, row: number): ThValues {
  const out: ThValues = {};
  for (const [k, col] of Object.entries(spec.cols) as [ThKey, number][]) {
    const x = num(get(row, col));
    if (x !== null && x !== 0) out[String(TH_COLS[k])] = Math.round(x * 1e6) / 1e6;
  }
  return out;
}

const textAt = (model: SheetModel, r: number, c: number): string => {
  const rec = model.cells.find((x) => x[0] === r && x[1] === c);
  return rec && (rec[3] === "t" || rec[3] === "n") ? String(rec[4] ?? "").replace(/\s+/g, " ").trim() : "";
};
const isStop = (name: string) => !name || /NLĐM được tính|Quản đốc|Người lập/i.test(name);

/**
 * Nhóm / máy của một biểu đơn vị đã tính xong (get = giá trị ô). Phần dựng theo danh mục máy (STTT, Khoan, CKCĐ) theo bố cục đã lưu; phần cố định
 * (và các dòng cuối bảng: sàng, máy phát…) theo cột TT: dòng có TT là nhóm, dòng không có TT là máy của nhóm phía trên.
 */
export function unitGroups(spec: UnitSpec, model: SheetModel, get: (r: number, c: number) => Value, rowLayout?: { name: string; machines: string[] }[] | null): ThGroup[] {
  const groups: ThGroup[] = [];
  const dyn = ROW_DYN_SPECS[spec.code];
  let from = spec.bodyFrom;
  if (dyn && rowLayout) {
    const pos = rowPositions(dyn, rowLayout);
    for (const p of pos.groups)
      groups.push({ name: p.g.name, v: rowValues(spec, get, p.group), machines: p.g.machines.map((m, i) => ({ name: m, v: rowValues(spec, get, p.first + i) })) });
    from = pos.tail;
  }
  for (let r = from; r <= model.rows; r++) {
    const name = textAt(model, r, 2);
    if (isStop(name)) break;
    const tt = textAt(model, r, 1);
    const v = rowValues(spec, get, r);
    if (tt || !groups.length) groups.push({ name, v, machines: [] });
    else groups[groups.length - 1].machines.push({ name, v });
  }
  // bỏ máy không có số; nhóm không còn máy và chính nó không có số thì bỏ
  return groups
    .map((g) => ({ ...g, machines: g.machines.filter((m) => hasNumber(m.v)) }))
    .filter((g) => g.machines.length || (!g.machines.length && hasNumber(g.v)))
    .map((g) => (g.machines.length ? { ...g, v: {} } : g));
}

/** Đọc bản đã lưu mới nhất của tháng của từng biểu đơn vị và rút ra nhóm / máy. */
export async function loadTongHop(year: number, month: number): Promise<ThSection[]> {
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const heads = (await createCatalogService<{ id?: number; code?: string }>("/report-heads").getAll({ page: 0, size: 200, sort: "id,asc" })).content ?? [];
  return Promise.all(
    UNIT_SPECS.map(async (spec): Promise<ThSection> => {
      const head = heads.find((h) => (h.code ?? "").trim().toUpperCase() === spec.code);
      const list = head ? (await conveyorService.versions(reportKeyOf(head))).filter((v) => v.period === period) : [];
      if (!head || !list.length) return { code: spec.code, from: null, groups: await unitLive(spec, year, month) };
      const key = reportKeyOf(head);
      const last = list.reduce((a, b) => (b.version > a.version ? b : a));
      const detail = await conveyorService.version(key, last.id);
      return { code: spec.code, from: `Ver.${String(last.version).padStart(2, "0")}${last.createdByName ? ` · ${last.createdByName}` : ""}`, groups: await unitFromVersion(spec, detail, year, month) };
    }),
  );
}

export async function unitFromVersion(spec: UnitSpec, detail: Pick<VersionDetail, "data" | "snapshot">, year: number, month: number): Promise<ThGroup[]> {
  const tpl = await loadSheetModel(spec.code);
  const data = detail.data as { cells?: unknown; rowLayout?: unknown } | null;
  const dyn = ROW_DYN_SPECS[spec.code];
  const rows = dyn ? cleanRowLayout(data?.rowLayout) : null;
  const model = dyn && rows ? buildRowDynModel(tpl, dyn, rows) : tpl;
  const cells = data?.cells && typeof data.cells === "object" ? (data.cells as Overrides) : {};
  const b = (detail.snapshot as { bound?: unknown } | null)?.bound;
  const bound = b && typeof b === "object" ? (b as Overrides) : {};
  return unitGroups(spec, model, evaluator(prepare(model), { ...bound, ...cells }, year, month), rows);
}

/** Biểu đơn vị chưa lưu bản nào trong tháng: dựng như khi mở biểu đó (số tự động mới nhất, chưa có phần gõ tay). */
export async function unitLive(spec: UnitSpec, year: number, month: number): Promise<ThGroup[]> {
  const tpl = await loadSheetModel(spec.code);
  const dyn = ROW_DYN_SPECS[spec.code];
  if (dyn) {
    const res = await conveyorService.sheetData(year, month, rowDynRequest(dyn), [dyn.unit]);
    const rows = rowDynLayout(dyn, res.devices ?? []);
    const model = buildRowDynModel(tpl, dyn, rows);
    const bound = boundCells(model, rowDynSources(dyn, rows), res.values as SourceValues, year, month);
    return unitGroups(spec, model, evaluator(prepare(model), bound, year, month), rows);
  }
  const sources = defaultSourcesFor(spec.code);
  const request = sources.items.filter((s) => s.value == null && !s.formula).map((s) => ({ id: s.id, measure: s.measure, filters: effectiveFilters(sources, s) }));
  const res = request.length ? await conveyorService.sheetData(year, month, request) : null;
  const bound = boundCells(tpl, sources, (res?.values ?? {}) as SourceValues, year, month);
  return unitGroups(spec, tpl, evaluator(prepare(tpl), bound, year, month));
}

/** Bố cục đã lưu kèm bản tổng hợp (data.thLayout) — kiểm tra kiểu trước khi dùng. */
export function cleanThLayout(raw: unknown): ThSection[] | null {
  if (!Array.isArray(raw)) return null;
  const vals = (x: unknown): ThValues =>
    x && typeof x === "object" ? Object.fromEntries(Object.entries(x as Record<string, unknown>).filter(([, n]) => typeof n === "number" && Number.isFinite(n))) as ThValues : {};
  const out: ThSection[] = [];
  for (const s of raw) {
    if (!s || typeof s !== "object" || typeof (s as ThSection).code !== "string" || !Array.isArray((s as ThSection).groups)) return null;
    const x = s as ThSection;
    out.push({
      code: x.code,
      from: typeof x.from === "string" ? x.from : null,
      groups: x.groups
        .filter((g) => g && typeof g.name === "string")
        .map((g) => ({ name: g.name, v: vals(g.v), machines: (Array.isArray(g.machines) ? g.machines : []).filter((m) => m && typeof m.name === "string").map((m) => ({ name: m.name, v: vals(m.v) })) })),
    });
  }
  return out;
}

const L = (col: number): string => {
  let s = "";
  for (let x = col; x > 0; x = Math.floor((x - 1) / 26)) s = String.fromCharCode(65 + ((x - 1) % 26)) + s;
  return s;
};
const colNum = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

interface Placed { kind: "section" | "group" | "machine"; row: number; spec: UnitSpec; v?: ThValues; name: string; tt: string; children: number[] }
/** Vị trí các dòng của thân biểu: công trường → nhóm → máy. */
export function thPositions(sections: ThSection[]): { rows: Placed[]; tail: number } {
  const rows: Placed[] = [];
  let r = BODY_FROM;
  for (const spec of UNIT_SPECS) {
    const s = sections.find((x) => x.code === spec.code);
    const sec: Placed = { kind: "section", row: r++, spec, name: "", tt: "", children: [] };
    rows.push(sec);
    (s?.groups ?? []).forEach((g, gi) => {
      const grp: Placed = { kind: "group", row: r++, spec, name: g.name, tt: String(gi + 1), children: [], v: g.machines.length ? undefined : g.v };
      sec.children.push(grp.row);
      rows.push(grp);
      g.machines.forEach((m, mi) => {
        grp.children.push(r);
        rows.push({ kind: "machine", row: r++, spec, name: m.name, tt: `${gi + 1}.${mi + 1}`, children: [], v: m.v });
      });
    });
  }
  return { rows, tail: r };
}

/** Số tự động của biểu tổng hợp: số từng máy (và nhóm không có máy) theo bố cục. */
export function tongHopBound(sections: ThSection[]): Overrides {
  const out: Overrides = {};
  for (const p of thPositions(sections).rows) for (const [c, x] of Object.entries(p.v ?? {})) out[`${p.row},${c}`] = x;
  return out;
}

/** Tờ tổng hợp dựng từ mẫu + bố cục các công trường. */
export function buildTongHopModel(tpl: SheetModel, sections: ThSection[]): SheetModel {
  const { rows, tail } = thPositions(sections);
  const delta = tail - TAIL_FROM;
  const byRow = new Map<number, CellRec[]>();
  for (const c of tpl.cells) (byRow.get(c[0]) ?? byRow.set(c[0], []).get(c[0])!).push(c);
  const styleOf = (row: number) => new Map((byRow.get(row) ?? []).map((c) => [c[1], c[2]]));
  const groupStyle = styleOf(GROUP_STYLE_ROW);
  const machineStyle = styleOf(MACHINE_STYLE_ROW);
  const cells: CellRec[] = tpl.cells.filter((c) => c[0] < BODY_FROM);
  const shift = (r: number) => (r >= TAIL_FROM ? r + delta : r);
  for (const p of rows) {
    const style = p.kind === "section" ? styleOf(p.spec.sectionRow) : p.kind === "group" ? groupStyle : machineStyle;
    const f = (col: number): string | undefined => {
      const r = p.row;
      if (TH_VALUE_COLS.includes(col) && p.children.length) return p.children.map((x) => `${L(col)}${x}`).join("+");
      if (col === 10) return p.spec.rate === "perHour" ? `IFERROR(I${r}/E${r},"")` : p.spec.rate === "perUnit" ? `IFERROR(I${r}/D${r},"")` : `IFERROR(I${r}/D${r}*1000,"")`;
      if (col === 11) return `IF(G${r}=0,"",I${r}-G${r})`;
      if (col === 12) return `IF(G${r}=0,"",K${r}/G${r}*100)`;
      return undefined;
    };
    for (let col = 1; col <= tpl.cols; col++) {
      const st = style.get(col) ?? 0;
      const formula = f(col);
      if (p.kind === "section" && col <= 3) {
        const t = textAt(tpl, p.spec.sectionRow, col);
        cells.push(t ? [p.row, col, st, "t", t] : [p.row, col, st]);
      } else if (col === 1 && p.tt) cells.push([p.row, col, st, "t", p.tt]);
      else if (col === 2 && p.name) cells.push([p.row, col, st, "t", p.name]);
      else if (formula && (p.kind !== "section" || p.children.length || col > 9)) cells.push([p.row, col, st, "f", formula]);
      else cells.push([p.row, col, st]);
    }
  }
  const sectionRows = rows.filter((p) => p.kind === "section").map((p) => p.row);
  const total = [...byRow.keys()].find((r) => r >= TAIL_FROM && textAt(tpl, r, 1).toUpperCase() === "TỔNG");
  // dòng TỔNG: mọi cột số (trừ Sản lượng, Giờ — khác đơn vị tính) = các công trường + các phân xưởng phía dưới; so sánh / % tính lại
  const totalOwn = new Map<number, string>();
  if (total) {
    const tailRefs = [...String((byRow.get(total) ?? []).find((c) => c[1] === 6 && c[3] === "f")?.[4] ?? "").matchAll(/F(\d+)/g)].map((m) => Number(m[1])).filter((x) => x >= TAIL_FROM);
    const tr = total + delta;
    for (const col of TH_VALUE_COLS.filter((c) => c > 5)) totalOwn.set(col, [...sectionRows, ...tailRefs.map((x) => x + delta)].map((x) => `${L(col)}${x}`).join("+"));
    totalOwn.set(11, `IF(G${tr}=0,"",I${tr}-G${tr})`);
    totalOwn.set(12, `IF(G${tr}=0,"",K${tr}/G${tr}*100)`);
    const st = new Map((byRow.get(total) ?? []).map((c) => [c[1], c[2]]));
    for (const [col, fx] of totalOwn) cells.push([tr, col, st.get(col) ?? st.get(9) ?? 0, "f", fx]);
  }
  for (const c of tpl.cells) {
    const [r, col, st, kind, val] = c;
    if (r < TAIL_FROM) continue;
    if (r === total && totalOwn.has(col)) continue;
    if (kind !== "f") {
      cells.push(kind === undefined ? [r + delta, col, st] : [r + delta, col, st, kind, val]);
      continue;
    }
    const fx = String(val);
    // dòng TỔNG: "F17+F35+…+F173+…" → cộng các dòng công trường mới + các dòng phân xưởng phía dưới (đã dời)
    const refs = [...fx.matchAll(/\$?([A-Z]{1,3})\$?(\d+)(?![\d(])/g)];
    const plain = r === total && refs.length > 0 && refs.every((m) => colNum(m[1]) === col) && fx.replace(/\$?[A-Z]{1,3}\$?\d+(?![\d(])/g, "").replace(/[+\s]/g, "") === "";
    if (plain) {
      const letter = L(col);
      const parts = [...sectionRows.map((x) => `${letter}${x}`), ...refs.map((m) => Number(m[2])).filter((x) => x >= TAIL_FROM).map((x) => `${letter}${x + delta}`)];
      cells.push([r + delta, col, st, "f", parts.join("+")]);
    } else cells.push([r + delta, col, st, "f", fx.replace(/(\$?[A-Z]{1,3}\$?)(\d+)(?![\d(])/g, (_m, a: string, n: string) => `${a}${shift(Number(n))}`)]);
  }
  const merges = tpl.merges.filter(([r1, , r2]) => r2 < BODY_FROM || r1 >= TAIL_FROM).map(([r1, c1, r2, c2]): [number, number, number, number] => [shift(r1), c1, shift(r2), c2]);
  const heights: Record<string, number> = {};
  for (const [k, h] of Object.entries(tpl.heights)) {
    const r = Number(k);
    if (r < BODY_FROM) heights[k] = h;
    else if (r >= TAIL_FROM) heights[String(r + delta)] = h;
  }
  for (const p of rows) {
    const h = tpl.heights[String(p.kind === "section" ? p.spec.sectionRow : p.kind === "group" ? 23 : MACHINE_STYLE_ROW)];
    if (h) heights[String(p.row)] = h;
  }
  return {
    ...tpl,
    rows: tpl.rows + delta,
    cells,
    merges,
    heights,
    hiddenCols: TH_HIDDEN_COLS,
    hiddenRows: tpl.hiddenRows.filter((r) => r < BODY_FROM || r >= TAIL_FROM).map(shift),
  };
}
