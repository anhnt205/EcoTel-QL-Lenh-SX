import { buildPivot, fieldsCache, TRUNCATED, type PivotConfig, type PivotFields, type PivotLine, type PivotMeasure, type PivotRowOut, type PivotTable } from "./dynamicLogic";
import { measureKind, roundScale } from "../reportRound";

/**
 * Hai biểu theo ĐƠN VỊ dựng trên cùng khung "Báo cáo động" (2026-12-27, chủ dự án: "Chọn động Đơn vị, Ngày mưa (Có/Không), Số liệu … áp cho các
 * báo cáo khác, chỉ là 1 số báo cáo cố định các trường chọn sẵn"):
 *  - "rain"  Báo cáo xác nhận hệ số ngày mưa: mỗi đơn vị một dòng, cột Tổng số / Ngày không mưa / Ngày mưa / Tỷ lệ khuyến khích (= mưa ÷ tổng).
 *  - "diff"  Báo cáo chênh lệch sản lượng giữa số thống kê và số nghiệm thu: Thống kê / Nghiệm thu / Chênh lệch / Tỷ lệ (%).
 * Cấu hình lưu trong doc.layout (PivotConfig.view); máy chủ vẫn là bộ gom chung /pivot/rows, trình duyệt chỉ xếp lại thành cột.
 */

/** PXVT lấy vào hai biểu — chủ dự án bỏ PXVT3, PXVT7 (2026-12-27). */
export const UNIT_REPORT_UNITS = ["PXVT1", "PXVT4", "PXVT5", "PXVT6", "PXVT9"];
export const UNIT_DIM = "vehicleUnitCode";
const RECIPIENTS = "- Phòng TCLĐ (e-copy);\n- Phòng ĐKSX, KH, KT (e-copy);\n- Các PXVT (e-copy);\nLưu: VT, KT";

/** Mặc định của biểu Hệ số ngày mưa: số nghiệm thu (trắc địa) Tkm, đủ 5 PXVT, cả ngày mưa lẫn không mưa. */
export const RAIN_PIVOT: PivotConfig = {
  view: "rain",
  rows: [UNIT_DIM],
  filters: { [UNIT_DIM]: UNIT_REPORT_UNITS, rainy: [] },
  measures: ["surveyTkm"],
  recipients: RECIPIENTS,
};

/** Mặc định của biểu Chênh lệch trắc địa: Tkm thống kê (chưa trắc địa) so với Tkm nghiệm thu (trắc địa). */
export const DIFF_PIVOT: PivotConfig = {
  view: "diff",
  rows: [UNIT_DIM],
  filters: { [UNIT_DIM]: UNIT_REPORT_UNITS },
  measures: ["totalTkm", "surveyTkm"],
  recipients: RECIPIENTS,
};

/**
 * Biểu Ca xe sản xuất (file mẫu của chủ dự án, 2026-12-27): bảng chéo — mỗi dòng một xe (+ chủng loại, hạng xe), cột chia theo Ngày › Ca, ô = Số chuyến;
 * bộ lọc đầu bảng: PXVT, Mã chủng loại hàng, Khu vực xúc, SP nghiệm thu, Phân loại (Đất / Than).
 */
export const CA_XE_PIVOT: PivotConfig = {
  view: "xtab",
  rows: ["vehicle", "vehicleType", "vehicleRank"],
  cols: ["day", "shift"],
  filters: { [UNIT_DIM]: [], cargoTypeCode: [], area: [], product: [], class: [] },
  measures: ["tripCount"],
};

/**
 * Biểu Vượt máy xúc (966) (2026-12-27): m3 từng máy xúc theo ngày × ca (máy chủ: /pivot/excavator-over) so với ĐM xúc QĐ 966 của danh mục Năng suất xúc (966)
 * theo chủng loại + hạng máy; m3 vượt = max(0, m3 − ĐM). Bộ lọc như file mẫu: Tháng, Đơn vị (mã phòng ban máy xúc), Phân loại Đất / Than.
 */
export const OVER_PIVOT: PivotConfig = {
  view: "over",
  rows: [],
  filters: { excavatorUnitCode: [], class: [] }, // Đơn vị xúc: CTKT1, CTKT2, CTKT3, CKCĐ, STTT (mã phòng ban của máy xúc)
  measures: ["m3Excess"],
};

/** Cột số của biểu Vượt máy xúc: chỉ m3 — mặc định "M3 tính vượt" (than quy đổi nếu có, không thì Tổng m3), hoặc Tổng m3 / m3 trắc địa. */
export const OVER_MEASURES = ["m3Excess", "totalM3", "surveyM3"];

/** "PXVT1" → "Phân xưởng VT 1"; mã khác giữ nguyên. */
export const unitName = (code: string): string => {
  const m = /^PXVT\s*(\d+)$/i.exec(code.trim());
  return m ? `Phân xưởng VT ${m[1]}` : code || "(trống)";
};

/** Yêu cầu gửi máy chủ: biểu "rain" xin thêm chiều Ngày mưa để tách cột; "diff" cần đúng hai cột số. */
export function requestPivot(cfg: PivotConfig): PivotConfig {
  if (cfg.view === "rain") return { ...cfg, rows: [cfg.rows[0] ?? UNIT_DIM, "rainy"], measures: [cfg.measures[0] ?? "surveyTkm"] };
  if (cfg.view === "diff") return { ...cfg, rows: [cfg.rows[0] ?? UNIT_DIM], measures: [cfg.measures[0] ?? "totalTkm", cfg.measures[1] ?? "surveyTkm"] };
  if (cfg.view === "xtab") return { ...cfg, rows: [...cfg.rows, ...(cfg.cols ?? [])], measures: [cfg.measures[0] ?? "tripCount"] };
  if (cfg.view === "over") return { ...cfg, rows: [], measures: [OVER_MEASURES.includes(cfg.measures[0]) ? cfg.measures[0] : "m3Excess"] };
  return cfg;
}

const collator = new Intl.Collator("vi", { numeric: true });

/** Bảng chéo: khoá hàng = các trường hàng, khoá cột = các trường cột (tối đa 2 cấp, cấp 1 thành nhóm tiêu đề), ô = số liệu; thêm cột Tổng và dòng Tổng cộng. */
function buildCrossTab(lines: PivotLine[], cfg: PivotConfig, fields: PivotFields | null, truncated: boolean): PivotTable {
  const nRow = cfg.rows.length;
  const colDims = cfg.cols ?? [];
  const m = meta(fields, cfg.measures[0] ?? "tripCount");
  const dimLabel = (id: string) => fields?.dims.find((d) => d.id === id)?.label ?? id;
  const colKey = (l: PivotLine) => l.keys.slice(nRow, nRow + colDims.length);
  const cols = new Map<string, string[]>();
  for (const l of lines) cols.set(JSON.stringify(colKey(l)), colKey(l));
  const colList = [...cols.values()].sort((a, b) => {
    for (let i = 0; i < Math.max(a.length, b.length); i++) {
      const c = collator.compare(a[i] ?? "", b[i] ?? "");
      if (c) return c;
    }
    return 0;
  });
  const colIndex = new Map(colList.map((k, i) => [JSON.stringify(k), i]));
  const rowMap = new Map<string, { keys: string[]; vals: (number | null)[] }>();
  const colTotals: (number | null)[] = Array<number | null>(colList.length).fill(null);
  let grand: number | null = null;
  for (const l of lines) {
    const rk = l.keys.slice(0, nRow);
    const id = JSON.stringify(rk);
    const row = rowMap.get(id) ?? { keys: rk, vals: Array<number | null>(colList.length).fill(null) };
    const i = colIndex.get(JSON.stringify(colKey(l))) ?? 0;
    const v = num(l.values[0]);
    row.vals[i] = sum(row.vals[i], v);
    colTotals[i] = sum(colTotals[i], v);
    grand = sum(grand, v);
    rowMap.set(id, row);
  }
  const leaf = colDims.length > 1 ? colList.map((k) => k[k.length - 1] || "(trống)") : colList.map((k) => k[0] || "(trống)");
  const groups: { label: string; span: number }[] = [];
  if (colDims.length > 1) for (const k of colList) {
    const last = groups[groups.length - 1];
    if (last && last.label === (k[0] || "(trống)")) last.span++;
    else groups.push({ label: k[0] || "(trống)", span: 1 });
  }
  const measures: PivotMeasure[] = [...leaf.map((label, i) => ({ id: `c${i}`, label, scale: m.scale })), { id: "total", label: "Tổng", scale: m.scale }];
  const rows: PivotRowOut[] = [...rowMap.values()].map((r) => ({
    cells: r.keys.map((x) => x || "(trống)"),
    values: [...r.vals, r.vals.reduce<number | null>((s, x) => sum(s, x), null)],
    kind: "leaf" as const,
  }));
  if (rows.length) rows.push({ cells: Object.assign(Array<string>(nRow).fill(""), { 0: "Tổng cộng" }), values: [...colTotals, grand], kind: "grand" });
  const monthLine = cfg.months && cfg.months.length > 1 ? [`Tháng: ${cfg.months.join(", ")}`] : [];
  return {
    heads: cfg.rows.map(dimLabel),
    measures,
    rows,
    filterLines: [...monthLine, `Số liệu: ${m.label}`],
    truncated,
    ...(groups.length ? { groups: [...groups, { label: "Tổng", span: 1 }] } : {}),
    compact: true,
  };
}

const num = (v: number | string | null | undefined): number | null => (v === null || v === undefined || v === "" ? null : Number(v));
const sum = (a: number | null, b: number | null): number | null => (a === null && b === null ? null : (a ?? 0) + (b ?? 0));
const unitScale = (m: PivotMeasure): number => roundScale(measureKind(m.id), m.scale);

const meta = (fields: PivotFields | null, id: string): PivotMeasure => fields?.measures.find((m) => m.id === id) ?? { id, label: id, scale: 3 };

/** Dòng "Cộng" + các dòng đơn vị → PivotTable (bảng chung của Báo cáo động: tờ giấy và Excel dùng lại). */
function finish(rows: PivotRowOut[], measures: PivotMeasure[], filterLines: string[], truncated: boolean, grand: (number | null)[]): PivotTable {
  if (rows.length) rows.push({ cells: ["", "Cộng"], values: grand, kind: "grand" });
  return { heads: ["TT", "Đơn vị"], measures, rows, filterLines, truncated };
}

export function buildUnitView(all: PivotLine[], cfg: PivotConfig, fields: PivotFields | null = fieldsCache.value): PivotTable {
  if (cfg.view !== "rain" && cfg.view !== "diff" && cfg.view !== "xtab" && cfg.view !== "over") return buildPivot(all, cfg, fields);
  const truncated = all.some((l) => l.keys[0] === TRUNCATED);
  const lines = all.filter((l) => l.keys[0] !== TRUNCATED);
  const monthLine = cfg.months && cfg.months.length > 1 ? [`Tháng: ${cfg.months.join(", ")}`] : [];
  if (cfg.view === "xtab") return buildCrossTab(lines, cfg, fields, truncated);
  if (cfg.view === "over") return buildOver(lines, cfg, fields, truncated);

  if (cfg.view === "rain") {
    const m = meta(fields, cfg.measures[0] ?? "surveyTkm");
    const byUnit = new Map<string, { no: number | null; yes: number | null }>();
    for (const l of lines) {
      const cur = byUnit.get(l.keys[0] ?? "") ?? { no: null, yes: null };
      const v = num(l.values[0]);
      if (l.keys[1] === "Có") cur.yes = sum(cur.yes, v);
      else cur.no = sum(cur.no, v);
      byUnit.set(l.keys[0] ?? "", cur);
    }
    const ratio = (yes: number | null, total: number | null) => (yes === null || !total ? null : yes / total);
    const scale = unitScale(m);
    const measures: PivotMeasure[] = [
      { id: "total", label: "Tổng số", scale },
      { id: "noRain", label: "Ngày không mưa", scale },
      { id: "rain", label: "Ngày mưa", scale },
      { id: "ratio", label: "Tỷ lệ khuyến khích (mưa ÷ tổng)", scale: 3 },
    ];
    const rows: PivotRowOut[] = [];
    let gNo: number | null = null;
    let gYes: number | null = null;
    [...byUnit].forEach(([unit, v], i) => {
      const total = sum(v.no, v.yes);
      rows.push({ cells: [String(i + 1), unitName(unit)], values: [total, v.no, v.yes, ratio(v.yes, total)], kind: "leaf" });
      gNo = sum(gNo, v.no);
      gYes = sum(gYes, v.yes);
    });
    const gTotal = sum(gNo, gYes);
    return finish(rows, measures, [...monthLine, `Số liệu: ${m.label}`], truncated, [gTotal, gNo, gYes, ratio(gYes, gTotal)]);
  }

  const a = meta(fields, cfg.measures[0] ?? "totalTkm");
  const b = meta(fields, cfg.measures[1] ?? "surveyTkm");
  const titles = a.id === "totalTkm" && b.id === "surveyTkm" ? ["Sản lượng thống kê (Tkm)", "Sản lượng nghiệm thu (Tkm)", "Chênh lệch (Tkm)"] : [a.label, b.label, "Chênh lệch"];
  const measures: PivotMeasure[] = [
    { id: a.id, label: titles[0], scale: unitScale(a) },
    { id: b.id, label: titles[1], scale: unitScale(b) },
    { id: "diff", label: titles[2], scale: unitScale(b) },
    { id: "diffPct", label: "Tỷ lệ (%)", scale: 2 },
  ];
  const calc = (x: number | null, y: number | null): (number | null)[] => [x, y, x === null && y === null ? null : (y ?? 0) - (x ?? 0), y ? (((y ?? 0) - (x ?? 0)) / y) * 100 : null];
  const byUnit = new Map<string, [number | null, number | null]>();
  for (const l of lines) {
    const cur = byUnit.get(l.keys[0] ?? "") ?? [null, null];
    byUnit.set(l.keys[0] ?? "", [sum(cur[0], num(l.values[0])), sum(cur[1], num(l.values[1]))]);
  }
  const rows: PivotRowOut[] = [];
  let gA: number | null = null;
  let gB: number | null = null;
  [...byUnit].forEach(([unit, [x, y]], i) => {
    rows.push({ cells: [String(i + 1), unitName(unit)], values: calc(x, y), kind: "leaf" });
    gA = sum(gA, x);
    gB = sum(gB, y);
  });
  return finish(rows, measures, monthLine, truncated, calc(gA, gB));
}

/**
 * Vượt máy xúc (966): dòng = (máy, ngày, ca) với m3, ĐM và m3 vượt; như PivotTable, ô Số hiệu máy / Chủng loại / Hạng chỉ ghi ở dòng đầu của máy,
 * ô Ngày chỉ ở dòng đầu của ngày; mỗi máy có dòng "Tổng", cuối bảng "Tổng cộng". Chưa khai ĐM (danh mục 966) thì ĐM và m3 vượt để trống.
 */
function buildOver(lines: PivotLine[], cfg: PivotConfig, fields: PivotFields | null, truncated: boolean): PivotTable {
  const m = meta(fields, cfg.measures[0] ?? "m3Excess");
  const measures: PivotMeasure[] = [
    { id: "m3", label: m.label, scale: 0 },
    { id: "norm", label: "ĐM xúc QĐ 966 (m3/ca)", scale: 0 },
    { id: "over", label: "M3 vượt", scale: 0 },
  ];
  const rows: PivotRowOut[] = [];
  const grand: (number | null)[] = [null, null, null];
  let machine: { key: string; sum: (number | null)[]; label: string } | null = null;
  const flush = () => {
    if (machine) rows.push({ cells: ["", "", "", "", ""].map((_, i) => (i === 0 ? `Tổng ${machine!.label}` : "")), values: machine.sum, kind: "subtotal" });
    machine = null;
  };
  let lastDay = "";
  for (const l of lines) {
    const [code, type, rank, day, shift] = l.keys;
    const v = [num(l.values[0]), num(l.values[1]), num(l.values[2])];
    const key = `${code}|${type}|${rank}`;
    const first = !machine || machine.key !== key;
    if (first) {
      flush();
      machine = { key, sum: [null, null, null], label: code || "(trống)" };
      lastDay = "";
    }
    rows.push({ cells: [first ? code || "(trống)" : "", first ? type : "", first ? rank : "", day === lastDay ? "" : day, shift], values: v, kind: "leaf" });
    lastDay = day;
    machine!.sum[0] = sum(machine!.sum[0], v[0]);
    machine!.sum[2] = sum(machine!.sum[2], v[2]);
    grand[0] = sum(grand[0], v[0]);
    grand[2] = sum(grand[2], v[2]);
  }
  flush();
  if (rows.length) rows.push({ cells: ["Tổng cộng", "", "", "", ""], values: grand, kind: "grand" });
  const monthLine = cfg.months && cfg.months.length > 1 ? [`Tháng: ${cfg.months.join(", ")}`] : [];
  return { heads: ["Số hiệu máy", "Chủng loại máy", "Hạng máy", "Ngày", "Ca"], measures, rows, filterLines: monthLine, truncated };
}
