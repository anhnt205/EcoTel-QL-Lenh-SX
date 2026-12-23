/**
 * BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN NỘI BỘ THEO PHÂN XƯỞNG VẬN TẢI (KSX-VAN-CHUYEN-NOI-BO) — dựng lại 2026-12-23 theo mẫu chủ dự án gửi
 * ("dựng lại biểu vận chuyển nội bộ theo đúng chính tả thế này, các đơn vị vận tải khác tương tự"; "fix sẵn hàng cột vậy, sẽ để ô lọc cho từng cột thôi").
 *
 * Mỗi PXVT một khối 27 cột giống hệt nhau, cuối cùng là khối TỔNG SỐ (cộng các PXVT):
 *   ĐẤT SX: Đất SX + SPNT | Tr.đó đổ Băng tải | Tr.đó bãi thải | Tr.đó SPNT (mỗi nhóm m3 · Cung độ · Tkm) — ĐẤT CN (m3 · Cung độ · Tkm)
 *   TỔNG ĐẤT (SX+CN) (m3 · Tkm · CĐBQ) — THAN: TỔNG THAN SX + CN | THAN SX | THAN CN (mỗi nhóm Tấn · Tkm · CĐBQ)
 * Số lấy từ kết quả tính sản lượng theo đơn vị vận tải (xe) × SPNT:
 *   Đất SX + SPNT = SPNT Đất SX; Băng tải = nơi dỡ tải "Băng tải."; bãi thải = nơi dỡ tải "BangNau.", "Khe Chàm."; SPNT = loại hàng "ĐĐLT.VIA".
 * Cung độ = Tkm / tấn của chính nhóm đó (tấn nằm ở các cột ẩn cuối tờ) — file Excel cũ chia m3 cho tỉ trọng gõ tay theo tháng.
 */
import { PT } from "@/lib/paperHeading";
import { colLetter, type CellRec, type CellStyle, type SheetModel } from "./sheetModel";
import type { Measure, SheetSource, SourceFilters } from "./sheetSources";

export const VCNB_CODE = "KSX-VAN-CHUYEN-NOI-BO";
/** đơn vị vận tải theo danh mục phòng ban (thứ tự như mẫu) */
export const VCNB_UNITS: { code: string; label: string }[] = ["1", "3", "4", "5", "6", "7", "9"].map((n) => ({ code: `PXVT${n}`, label: `PXVT- ${n}` }));
const W = 27; // cột hiện của một khối
const HELP = 5; // cột tấn ẩn của một khối: Đất SX + SPNT, Băng tải, bãi thải, SPNT, Đất CN
const FIRST = 2;
const blockBase = (i: number) => FIRST + i * W; // i = VCNB_UNITS.length là khối TỔNG SỐ
const BLOCKS = VCNB_UNITS.length + 1;
const HELP_BASE = FIRST + BLOCKS * W;
const helpCol = (i: number, k: number) => HELP_BASE + i * HELP + k;
export const VCNB_COLS = HELP_BASE + BLOCKS * HELP - 1;
const FIRST_DAY = 6;
const LAST_DAY = FIRST_DAY + 30;
const TOTAL_ROW = LAST_DAY + 1;

/** cột lấy số từ máy chủ: [vị trí trong khối, mã, chỉ tiêu, nhóm lọc] */
type Group = "dsx" | "bt" | "bth" | "spnt" | "dcn" | "tsx" | "tcn";
const SOURCE_COLS: [number, string, Measure, Group][] = [
  [0, "dsx-m3", "totalM3", "dsx"], [2, "dsx-tkm", "totalTkm", "dsx"],
  [3, "bt-m3", "totalM3", "bt"], [5, "bt-tkm", "totalTkm", "bt"],
  [6, "bth-m3", "totalM3", "bth"], [8, "bth-tkm", "totalTkm", "bth"],
  [9, "spnt-m3", "totalM3", "spnt"], [11, "spnt-tkm", "totalTkm", "spnt"],
  [12, "dcn-m3", "totalM3", "dcn"], [14, "dcn-tkm", "totalTkm", "dcn"],
  [21, "tsx-t", "totalTon", "tsx"], [22, "tsx-tkm", "totalTkm", "tsx"],
  [24, "tcn-t", "totalTon", "tcn"], [25, "tcn-tkm", "totalTkm", "tcn"],
];
/** cột tấn ẩn (để tính cung độ) theo thứ tự HELP */
const HELP_GROUPS: [Group, string][] = [["dsx", "Đất SX + SPNT"], ["bt", "Tr.đó đổ Băng tải"], ["bth", "Tr.đó bãi thải"], ["spnt", "Tr.đó SPNT"], ["dcn", "Đất CN"]];
/** cột cộng được (dòng TỔNG = SUM; khối TỔNG SỐ = cộng các PXVT) */
const SUMMABLE = new Set([0, 2, 3, 5, 6, 8, 9, 11, 12, 14, 15, 16, 18, 19, 21, 22, 24, 25]);

const FILTER_BASE: SourceFilters = { units: [], classes: [], products: [], loadingIds: [], unloadingIds: [], areaIds: [], cargoIds: [], excavators: [], excavatorUnits: [], cargoSuffix: "", loadingContains: "", cargoCodes: [], excludeCargoCodes: [], vehicles: [], rainy: "" };
const groupFilters = (unit: string, g: Group): SourceFilters => {
  const f: SourceFilters = { ...FILTER_BASE, units: [unit] };
  switch (g) {
    case "dsx": return { ...f, products: ["Dat_SX"] };
    case "bt": return { ...f, products: ["Dat_SX"], unloadingCodes: ["Băng tải."] };
    case "bth": return { ...f, products: ["Dat_SX"], unloadingCodes: ["BangNau.", "Khe Chàm."] };
    case "spnt": return { ...f, products: ["Dat_SX"], cargoCodes: ["ĐĐLT.VIA"] };
    case "dcn": return { ...f, products: ["Dat_CN"] };
    case "tsx": return { ...f, products: ["Than_SX"] };
    case "tcn": return { ...f, products: ["Than_CN"] };
  }
};

/** Nguồn số cố định của tờ: mỗi PXVT 14 cột số + 5 cột tấn ẩn. */
export const vcnbSources = (): SheetSource[] =>
  VCNB_UNITS.flatMap(({ code }, i) => [
    ...SOURCE_COLS.map(([off, tag, measure, g]): SheetSource => ({ id: `vc-${code}-${tag}`, col: blockBase(i) + off, measure, filters: groupFilters(code, g) })),
    ...HELP_GROUPS.map(([g], k): SheetSource => ({ id: `vc-${code}-${g}-t`, col: helpCol(i, k), measure: "totalTon", filters: groupFilters(code, g) })),
  ]);

const HEAD: CellStyle = { h: "center", v: "middle", w: 1, b: 1, sz: PT.colHead, bd: 15 };
const BODY: CellStyle = { h: "right", v: "middle", sz: PT.body, bd: 15 };
const INT = "#,##0";
const DEC1 = "#,##0.0";
const DEC3 = "#,##0.000";
/** kiểu ô thân bảng theo vị trí trong khối: [màu nền, định dạng số, đậm, chữ đỏ] */
const BODY_LOOK: [string | undefined, string, boolean, boolean][] = [
  ["#FFFF00", INT, false, false], [undefined, DEC3, false, false], ["#FFFF00", INT, false, false],
  ["#92CDDC", INT, false, false], [undefined, DEC3, false, false], ["#92CDDC", INT, false, false],
  ["#E6B8B7", INT, false, false], [undefined, DEC3, false, false], ["#E6B8B7", INT, false, false],
  ["#FFFF00", INT, false, false], [undefined, DEC3, false, false], ["#FFFF00", INT, false, false],
  ["#FFFF00", INT, false, false], [undefined, DEC3, false, false], ["#FFFF00", INT, false, false],
  [undefined, INT, true, false], [undefined, INT, true, false], [undefined, DEC3, false, false],
  [undefined, DEC1, false, false], [undefined, DEC1, false, false], [undefined, DEC3, false, false],
  ["#B1A0C7", DEC1, true, false], ["#B1A0C7", INT, true, false], ["#B1A0C7", DEC3, false, true],
  ["#C4BD97", DEC1, true, false], ["#C4BD97", INT, true, false], ["#C4BD97", DEC3, false, true],
];
const MEASURE_HEAD = ["m3", "Cung độ", "Tkm", "m3", "Cung độ", "Tkm", "m3", "Cung độ", "Tkm", "m3", "Cung độ", "Tkm", "m3", "Cung độ", "Tkm", "m3", "Tkm", "CĐBQ", "Tấn", "Tkm", "CĐBQ", "Tấn", "Tkm", "CĐBQ", "Tấn", "Tkm", "CĐBQ"];
const ROW3: [number, number, string][] = [[0, 11, "ĐẤT SX"], [12, 14, "ĐẤT CN"], [15, 17, "TỔNG ĐẤT (SX+CN)"], [18, 20, "TỔNG THAN SX + CN"], [21, 23, "THAN SX"], [24, 26, "THAN CN"]];
const ROW4: [number, string][] = [[0, "Đất SX + SPNT"], [3, "Tr.đó đổ Băng tải"], [6, "Tr.đó bãi thải"], [9, "Tr.đó SPNT"]];

/** Cột CĐBQ (TỔNG ĐẤT, TỔNG THAN, THAN SX, THAN CN): ô gõ tay ở mọi khối và cả dòng TỔNG — "biểu này CĐBQ gõ tay nhé" (2026-12-23). */
const HAND = new Set([17, 20, 23, 26]);

/** Công thức của ô tính trong khối ở dòng r; null = ô số (nguồn hoặc cộng). */
function blockFormula(i: number, off: number, r: number): string | null {
  const L = (o: number) => `${colLetter(blockBase(i) + o)}${r}`;
  const T = (k: number) => `${colLetter(helpCol(i, k))}${r}`;
  const div = (a: string, b: string) => `IFERROR(${a}/(${b}),"")`;
  switch (off) {
    case 1: return div(L(2), T(0));
    case 4: return div(L(5), T(1));
    case 7: return div(L(8), T(2));
    case 10: return div(L(11), T(3));
    case 13: return div(L(14), T(4));
    case 15: return `${L(0)}+${L(12)}`;
    case 16: return `${L(2)}+${L(14)}`;
    case 18: return `${L(21)}+${L(24)}`;
    case 19: return `${L(22)}+${L(25)}`;
    default: return null; // CĐBQ (17, 20, 23, 26) gõ tay
  }
}

export function buildVcnbModel(): SheetModel {
  const styles: CellStyle[] = [];
  const index = new Map<string, number>();
  const st = (s: CellStyle) => {
    const k = JSON.stringify(s);
    let i = index.get(k);
    if (i === undefined) {
      styles.push(s);
      i = styles.length;
      index.set(k, i);
    }
    return i;
  };
  const cells: CellRec[] = [];
  const merges: [number, number, number, number][] = [];
  const box = (r1: number, c1: number, r2: number, c2: number, style: number, text?: string) => {
    for (let r = r1; r <= r2; r++) for (let c = c1; c <= c2; c++) cells.push(r === r1 && c === c1 && text !== undefined ? [r, c, style, "t", text] : [r, c, style]);
    if (r1 !== r2 || c1 !== c2) merges.push([r1, c1, r2, c2]);
  };
  const head = st(HEAD);
  box(1, 1, 5, 1, head, "THỜI GIAN");
  for (let i = 0; i < BLOCKS; i++) {
    const b = blockBase(i);
    box(1, b, 1, b + W - 1, st({ ...HEAD, bg: "#DAEEF3", fc: "#FF0000" }), i < VCNB_UNITS.length ? VCNB_UNITS[i].label : "TỔNG SỐ");
    box(2, b, 2, b + 17, st({ ...HEAD, bg: "#4BACC6" }), "ĐẤT");
    box(2, b + 18, 2, b + W - 1, st({ ...HEAD, bg: "#92D050" }), "THAN");
    for (const [o1, o2, t] of ROW3) box(3, b + o1, 3, b + o2, head, t);
    for (const [o, t] of ROW4) box(4, b + o, 4, b + o + 2, head, t);
    for (let o = 0; o < W; o++) {
      if (o < 12) cells.push([5, b + o, head, "t", MEASURE_HEAD[o]]);
      else box(4, b + o, 5, b + o, head, MEASURE_HEAD[o]);
    }
    for (let k = 0; k < HELP; k++) box(1, helpCol(i, k), 5, helpCol(i, k), head, `Tấn ${HELP_GROUPS[k][1]} (ẩn — để tính cung độ)`);
  }
  const dayStyle = st({ ...BODY, h: "center", b: 1, fc: "#FF0000" });
  const units = VCNB_UNITS.map((_, i) => i);
  const sumAcross = (col: (i: number) => number, r: number) => units.map((u) => `${colLetter(col(u))}${r}`).join("+");
  for (let r = FIRST_DAY; r <= TOTAL_ROW; r++) {
    const total = r === TOTAL_ROW;
    if (total) cells.push([r, 1, dayStyle, "t", "TỔNG"]);
    else cells.push([r, 1, dayStyle, "n", r - FIRST_DAY + 1]);
    for (let i = 0; i < BLOCKS; i++) {
      for (let o = 0; o < W; o++) {
        const [bg, nf, bold, red] = BODY_LOOK[o];
        const style = st({ ...BODY, nf, ...(bg ? { bg } : {}), ...(bold || total ? { b: 1 } : {}), ...(red || total ? { fc: "#FF0000" } : {}) });
        const c = blockBase(i) + o;
        const f = blockFormula(i, o, r);
        if (HAND.has(o)) cells.push([r, c, style]); // CĐBQ gõ tay (chủ dự án 2026-12-23)
        else if (f &&(!SUMMABLE.has(o) || !total)) cells.push([r, c, style, "f", f]);
        else if (total && SUMMABLE.has(o)) cells.push([r, c, style, "f", `SUM(${colLetter(c)}${FIRST_DAY}:${colLetter(c)}${LAST_DAY})`]);
        else if (i === VCNB_UNITS.length) cells.push([r, c, style, "f", sumAcross((u) => blockBase(u) + o, r)]);
        else cells.push([r, c, style]);
      }
      for (let k = 0; k < HELP; k++) {
        const c = helpCol(i, k);
        const style = st({ ...BODY, nf: DEC1 });
        if (total) cells.push([r, c, style, "f", `SUM(${colLetter(c)}${FIRST_DAY}:${colLetter(c)}${LAST_DAY})`]);
        else if (i === VCNB_UNITS.length) cells.push([r, c, style, "f", sumAcross((u) => helpCol(u, k), r)]);
        else cells.push([r, c, style]);
      }
    }
  }
  const widths = Array.from({ length: VCNB_COLS }, (_, x) => {
    const c = x + 1;
    if (c === 1) return 7;
    if (c >= HELP_BASE) return 9;
    const o = (c - FIRST) % W;
    return [1, 4, 7, 10, 13, 17, 20, 23, 26].includes(o) ? 7.5 : 10;
  });
  const heights: Record<string, number> = { "1": 24, "2": 20, "3": 20, "4": 30, "5": 20 };
  for (let r = FIRST_DAY; r <= TOTAL_ROW; r++) heights[String(r)] = 18;
  const hiddenCols = Array.from({ length: BLOCKS * HELP }, (_, k) => HELP_BASE + k);
  return { rows: TOTAL_ROW, cols: VCNB_COLS, dataStart: FIRST_DAY, widths, heights, hiddenCols, hiddenRows: [], merges, styles, cells };
}
