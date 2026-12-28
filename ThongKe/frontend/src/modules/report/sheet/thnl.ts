/**
 * BÁO CÁO QUYẾT TOÁN NHIÊN LIỆU VẬN TẢI (NLTH-THNL-NGTHU, 2026-12-28) — dựng theo sheet THNL_Ngthu: mỗi dòng là một CHỦNG LOẠI XE
 * của một phân xưởng. Cột nào Excel lấy từ sheet khác (tinh toan / QTNL_VTn) thì cộng từ phần mềm, đúng nguồn đó:
 *   F, G = TĐ.m3, TĐ.Tkm đất · D = TĐ.Tkm ÷ TĐ.tấn đất · J, K = TĐ.tấn, TĐ.Tkm than ·
 *   AA, AB = NLĐM hiện hành (tỉ lệ TĐ/TK) + dầu giải trình · AD = nhiên liệu thực hiện · AL = ca xe (số phiếu + ca xe phục vụ).
 * Dòng cộng, so sánh… là công thức trong mẫu. Cột còn lại (dầu nhờn, mỡ, xe phục vụ…) gõ tay — tháng 11 nạp theo file Excel.
 */
import type { SheetDataResult } from "../conveyor/conveyorService";
import { vtExcelValue } from "./excelVt";
import type { Overrides, SheetModel } from "./sheetModel";
import { NO_FILTERS, type Measure } from "./sheetSources";

export const THNL_CODE = "NLTH-THNL-NGTHU";

const DAT = ["Đất"];
const THAN = ["Than"];
const PARTS: { id: string; measure: Measure; classes?: string[] }[] = [
  { id: "thnl-dat-m3", measure: "surveyM3", classes: DAT },
  { id: "thnl-dat-tkm", measure: "surveyTkm", classes: DAT },
  { id: "thnl-dat-tan", measure: "surveyTon", classes: DAT },
  { id: "thnl-than-tan", measure: "surveyTon", classes: THAN },
  { id: "thnl-than-tkm", measure: "surveyTkm", classes: THAN },
  { id: "thnl-eg", measure: "fuelCurSurvey" },
  { id: "thnl-ca", measure: "reports" },
  { id: "thnl-nl", measure: "fuelUsed" },
];

export const thnlRequest = () =>
  PARTS.map((p) => ({ id: p.id, measure: p.measure, filters: { ...NO_FILTERS, ...(p.classes ? { classes: p.classes } : {}) }, splitBy: "vehicle" as const }));

const COL = { cungDo: 4, m3: 6, tkm: 7, tan: 10, tkmThan: 11, nlHienHanh: 27, nlDieuChinh: 28, nlThucHien: 30, ca: 38 };
const TOTAL_ROW = 55;

export interface ThnlRow {
  row: number;
  /** PXVT1… — null: dòng cộng toàn bộ */
  unit: string | null;
  /** mã chủng loại xe (CAT773E_C) — null: dòng cộng của phân xưởng */
  cls: string | null;
}

// cùng một loại xe ghi khác nhau giữa danh mục và file Excel: "VOLVOA40-F" / "VOLVOA40F", "VOLVOA40-Gcoi" / "VOLVOA40G"
const classKey = (s: string) => s.replace(/[\s-]+/g, "").toUpperCase().replace(/COI(?=_|$)/, "");

/** Đọc mẫu: dòng "Phân xưởng VTn" mở một phân xưởng, dòng có mã chủng loại ở cột C thuộc phân xưởng đó. */
export function thnlRows(model: SheetModel): ThnlRow[] {
  const text = new Map<string, string>();
  for (const [r, c, , kind, val] of model.cells) if (kind === "t" && (c === 2 || c === 3)) text.set(`${r},${c}`, String(val));
  const rows: ThnlRow[] = [];
  let unit: string | null = null;
  for (let r = model.dataStart ?? 1; r < TOTAL_ROW; r++) {
    const head = /Phân xưởng VT\s*(\d+)/i.exec(text.get(`${r},2`) ?? "");
    if (head) {
      unit = `PXVT${head[1]}`;
      rows.push({ row: r, unit, cls: null });
      continue;
    }
    const cls = (text.get(`${r},3`) ?? "").trim();
    if (unit && cls.includes("_")) rows.push({ row: r, unit, cls: classKey(cls) });
  }
  rows.push({ row: TOTAL_ROW, unit: null, cls: null });
  return rows;
}

type Sums = Record<string, number>;
const add = (to: Sums, id: string, v: number) => (to[id] = (to[id] ?? 0) + v);
const round = (v: number) => Math.round(v * 1e6) / 1e6;

/**
 * Số cả tháng của từng ô lấy từ nguồn tách theo xe.
 * missing: chủng loại xe có số trong phần mềm nhưng mẫu không có dòng (để người dùng biết bảng đang thiếu).
 */
export function thnlBound(
  model: SheetModel,
  data: Pick<SheetDataResult, "values" | "vehicleClasses">,
  period: string,
  /** ca xe phục vụ đã lưu trên biên bản từng xe (undefined = đơn vị chưa lưu → số của file Excel) */
  service?: (unit: string, vehicle: string) => number | undefined,
): { cells: Overrides; missing: string[] } {
  const vehicles = new Map<string, Sums>(); // "PXVT1|CAT-106"
  for (const [key, days] of Object.entries(data.values ?? {})) {
    const [id, unit, ...name] = key.split("|");
    if (!name.length || !PARTS.some((p) => p.id === id)) continue;
    const vehicle = `${unit}|${name.join("|")}`;
    const sums = vehicles.get(vehicle) ?? {};
    for (const v of Object.values(days as Record<string, number>)) if (Number.isFinite(v)) add(sums, id, v);
    vehicles.set(vehicle, sums);
  }

  const rows = thnlRows(model);
  const listed = new Set(rows.filter((r) => r.cls).map((r) => `${r.unit}|${r.cls}`));
  const byClass = new Map<string, Sums>();
  const byUnit = new Map<string, Sums>();
  const all: Sums = {};
  const missing = new Set<string>();
  for (const [vehicle, sums] of vehicles) {
    const [unit, name] = [vehicle.slice(0, vehicle.indexOf("|")), vehicle.slice(vehicle.indexOf("|") + 1)];
    // dầu giải trình + nhiên liệu thực hiện: số gõ tay ở biên bản từng xe (file Excel), tháng không có file → số trên phiếu
    const explain = vtExcelValue(unit, period, name, 31);
    const used = vtExcelValue(unit, period, name, 34);
    const shifts = service?.(unit, name) ?? vtExcelValue(unit, period, name, 46) ?? 0; // ca xe phục vụ
    const row: Sums = { ...sums, "thnl-ca": (sums["thnl-ca"] ?? 0) + shifts, nlHienHanh: (sums["thnl-eg"] ?? 0) + (explain ?? 0), nlThucHien: used === null ? (sums["thnl-nl"] ?? 0) : (used ?? 0) };
    const cls = classKey(data.vehicleClasses?.[vehicle] ?? "");
    const key = `${unit}|${cls}`;
    const inUnit = rows.some((r) => r.unit === unit);
    if (!inUnit) continue; // đơn vị không thuộc Vận tải
    if (!listed.has(key)) missing.add(`${unit} · ${cls || "chưa có chủng loại"} (${name})`);
    const c = byClass.get(key) ?? {};
    const u = byUnit.get(unit) ?? {};
    for (const [id, v] of Object.entries(row)) {
      add(c, id, v);
      add(u, id, v);
      add(all, id, v);
    }
    byClass.set(key, c);
    byUnit.set(unit, u);
  }

  const cells: Overrides = {};
  const seen = new Set<string>();
  for (const r of rows) {
    const put = (col: number, v: number) => (cells[`${r.row},${col}`] = round(v));
    const sums = r.cls ? byClass.get(`${r.unit}|${r.cls}`) : r.unit ? byUnit.get(r.unit) : all;
    const tonnes = sums?.["thnl-dat-tan"] ?? 0;
    if (tonnes) put(COL.cungDo, (sums?.["thnl-dat-tkm"] ?? 0) / tonnes);
    if (!r.cls) continue; // các cột còn lại của dòng cộng là công thức
    const key = `${r.unit}|${r.cls}`;
    if (seen.has(key)) continue; // chủng loại ghi hai dòng: chỉ dòng đầu nhận số, không cộng đôi
    seen.add(key);
    put(COL.m3, sums?.["thnl-dat-m3"] ?? 0);
    put(COL.tkm, sums?.["thnl-dat-tkm"] ?? 0);
    put(COL.tan, sums?.["thnl-than-tan"] ?? 0);
    put(COL.tkmThan, sums?.["thnl-than-tkm"] ?? 0);
    put(COL.nlHienHanh, sums?.nlHienHanh ?? 0);
    put(COL.nlDieuChinh, sums?.nlHienHanh ?? 0);
    put(COL.nlThucHien, sums?.nlThucHien ?? 0);
    put(COL.ca, sums?.["thnl-ca"] ?? 0);
  }
  return { cells, missing: [...missing].sort() };
}
