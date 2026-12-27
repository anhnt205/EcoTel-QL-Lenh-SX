import type { ConveyorDoc } from "./conveyorLogic";
import { defaultChiTieuDoc } from "./chiTieuLogic";
import { measureKind, roundScale } from "../reportRound";

/**
 * Báo cáo động (2026-12-13): bảng tổng hợp kiểu PivotTable trên kết quả tính sản lượng — cùng các trường của màn Báo cáo thống kê.
 * Trường chữ (combo box) dùng để LỌC và để GOM dòng; cột số được CỘNG. Máy chủ gom (không trả từng chuyến), trình duyệt chỉ dựng
 * các dòng con / dòng tổng và tờ giấy.
 */
export interface PivotDim {
  id: string;
  label: string;
}
export interface PivotMeasure {
  id: string;
  label: string;
  scale: number;
}
export interface PivotFields {
  dims: PivotDim[];
  measures: PivotMeasure[];
}
/** Thiết kế của người dùng — lưu trong doc.layout của báo cáo. */
export interface PivotConfig {
  /** trường gom dòng, theo thứ tự lồng nhau */
  rows: string[];
  /** trường → các giá trị được lấy (rỗng / không có = lấy tất cả) */
  filters: Record<string, string[]>;
  /** cột số, theo thứ tự */
  measures: string[];
  /** các tháng (1–12) của NĂM đang xem được gộp vào báo cáo; trống = chỉ tháng đang xem */
  months?: number[];
  /** true = không chèn dòng "Tổng …" sau mỗi nhóm (bảng phẳng như PivotTable dạng bảng — biểu Soát CĐ) */
  noSubtotals?: boolean;
  /** Kiểu bảng: "table" (mặc định, như PivotTable), "rain" = Hệ số ngày mưa (cột Tổng / Không mưa / Mưa / Tỷ lệ), "diff" = Chênh lệch trắc địa (Thống kê / Nghiệm thu / Chênh lệch / Tỷ lệ) — xem unitViews.ts */
  view?: "table" | "rain" | "diff" | "xtab" | "over";
  /** Chỉ view "xtab" (bảng chéo): các trường chia CỘT, tối đa 2 cấp (vd Ngày › Ca); rows = các cột bên trái, measures[0] = số điền vào ô */
  cols?: string[];
  /** Dòng "Nơi nhận" dưới bảng (mỗi dòng một nơi); chỉ biểu theo đơn vị dùng */
  recipients?: string;
}
/** Một dòng máy chủ trả về: giá trị các trường hàng + các cột số (theo thứ tự yêu cầu). */
export interface PivotLine {
  keys: string[];
  values: (number | string | null)[];
}

/** dòng giả máy chủ thêm vào cuối khi bảng bị cắt bớt */
export const TRUNCATED = "__TRUNCATED__";

/** Cột tỉ số: dòng tổng KHÔNG cộng các tỉ số con mà tính lại từ tổng tử ÷ tổng mẫu (vd CĐBQ = Tkm ÷ tấn, như PivotTable Excel). */
export const RATIO_PARTS: Record<string, [string, string]> = { avgDistance: ["totalTkm", "totalTon"] };

/** Các cột số cần xin máy chủ: cột người dùng chọn + tử/mẫu của cột tỉ số nếu chưa có (ẩn, chỉ để tính). */
export function fetchMeasures(cfg: PivotConfig): string[] {
  const out = [...cfg.measures];
  for (const id of cfg.measures) for (const p of RATIO_PARTS[id] ?? []) if (!out.includes(p)) out.push(p);
  return out;
}

/**
 * Báo cáo động đổ chủng loại hàng theo MÃ (chủ dự án 2026-12-23): chiều "Chủng loại hàng" (tên) không còn trong ô chọn trường của báo cáo động;
 * thiết kế đã lưu dùng nó để gom dòng được đổi sang "Mã chủng loại hàng". Lọc cũ theo tên đã chọn giá trị thì giữ nguyên (máy chủ vẫn lọc đúng).
 */
export const DYNAMIC_HIDDEN_DIMS = ["cargoType"];
const DIM_RENAMES: Record<string, string> = { cargoType: "cargoTypeCode" };

export const DEFAULT_PIVOT: PivotConfig = {
  rows: ["excavator", "cargoTypeCode"],
  filters: {},
  measures: ["tripCount", "surveyM3", "surveyTon", "surveyTkm"], // 2026-12-22 (chủ dự án): báo cáo lấy số Trắc địa
};

/**
 * Biểu Soát CĐ (file so_t_cd.xlsx, 2026-12-17): máy xúc › ca › nơi nhận tải › tầng nhận › tầng dỡ › nơi dỡ tải › chủng loại hàng › cung độ › nâng tải ›
 * chênh cao thanh toán nhiên liệu, cộng số chuyến; bộ lọc như đầu bảng gốc (Ngày, Số xe, PXVT, Khu vực xúc); bảng phẳng, không dòng tổng nhóm.
 */
export const SOAT_CD_PIVOT: PivotConfig = {
  rows: ["excavator", "shift", "loadingPoint", "loadFloor", "unloadFloor", "unloadingPoint", "cargoTypeCode", "routeKm", "routeLiftM", "fuelPaymentLift"],
  filters: { day: [], vehicle: [], vehicleUnitCode: [], area: [] },
  measures: ["tripCount"],
  noSubtotals: true,
};

const strs = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);

/** Đọc thiết kế đã lưu; hỏng hoặc chưa có thì dùng mặc định. Trùng lặp bị bỏ. */
export function cleanPivot(raw: unknown): PivotConfig {
  const r = raw as Partial<PivotConfig> | null | undefined;
  if (!r || typeof r !== "object" || !Array.isArray(r.rows) || !Array.isArray(r.measures)) return DEFAULT_PIVOT;
  const uniq = (l: string[]) => [...new Set(l)];
  const filters: Record<string, string[]> = {};
  if (r.filters && typeof r.filters === "object")
    for (const [k, v] of Object.entries(r.filters)) {
      if (!Array.isArray(v)) continue;
      const vals = strs(v);
      const key = DIM_RENAMES[k] && vals.length === 0 ? DIM_RENAMES[k] : k; // ô lọc "Tất cả" theo tên → ô lọc theo mã
      if (!(key in filters)) filters[key] = vals;
    }
  const months = Array.isArray(r.months) ? [...new Set(r.months.filter((x): x is number => Number.isInteger(x) && x >= 1 && x <= 12))].sort((a, b) => a - b) : [];
  return { rows: uniq(strs(r.rows).map((id) => DIM_RENAMES[id] ?? id)), filters, measures: uniq(strs(r.measures)), ...(months.length ? { months } : {}), ...(r.noSubtotals === true ? { noSubtotals: true } : {}), ...(r.view === "rain" || r.view === "diff" || r.view === "xtab" || r.view === "over" ? { view: r.view } : {}), ...(r.view === "xtab" && Array.isArray(r.cols) ? { cols: uniq(strs(r.cols)).slice(0, 2) } : {}), ...(typeof r.recipients === "string" ? { recipients: r.recipients } : {}) };
}

/** Khoảng ngày + bộ lọc tháng gửi máy chủ: không chọn tháng nào = chỉ tháng đang xem; chọn nhiều tháng = từ đầu tháng nhỏ nhất tới cuối tháng lớn nhất, lọc đúng các tháng đã chọn. */
export function periodRequest(year: number, month: number, months?: number[]): { from: string; to: string; monthFilter: Record<string, string[]> } {
  const ms = months && months.length ? months : [month];
  const first = Math.min(...ms);
  const last = Math.max(...ms);
  const mm = (n: number) => String(n).padStart(2, "0");
  const lastDay = new Date(year, last, 0).getDate();
  return { from: `${year}-${mm(first)}-01`, to: `${year}-${mm(last)}-${mm(lastDay)}`, monthFilter: months && months.length > 1 ? { month: ms.map(String) } : {} };
}

export const defaultDynamicDoc = (year: number, month: number): ConveyorDoc => ({
  ...defaultChiTieuDoc(year, month),
  texts: { ...defaultChiTieuDoc(year, month).texts, title: "BÁO CÁO", subtitle: `Khối lượng đất đá Tân Phú Xuân vận chuyển thuê cho Than Cao Sơn – TKV bằng băng tải tháng ${String(month).padStart(2, "0")}-${year}` },
  layout: DEFAULT_PIVOT,
});

/** Nhãn các trường — nạp một lần ở trang, dùng chung cho dựng bảng (bảng cũ chưa nạp kịp thì hiện mã). */
export const fieldsCache: { value: PivotFields | null } = { value: null };

export interface PivotRowOut {
  /** ô của các cột trường hàng; trống khi lặp lại giá trị dòng trên (như PivotTable) */
  cells: string[];
  values: (number | null)[];
  kind: "leaf" | "subtotal" | "grand";
}
export interface PivotTable {
  /** tiêu đề các cột trường hàng */
  heads: string[];
  measures: PivotMeasure[];
  rows: PivotRowOut[];
  /** "Trường: giá trị, giá trị" cho các bộ lọc đang bật */
  filterLines: string[];
  truncated: boolean;
  /** Hàng tiêu đề nhóm phía trên các cột số (bảng chéo: Ngày › Ca); tổng span = số cột số */
  groups?: { label: string; span: number }[];
  /** Bảng rộng nhiều cột số nhỏ (bảng chéo): chữ nhỏ, cột hẹp */
  compact?: boolean;
}

const toNum = (v: number | string | null | undefined): number | null => (v === null || v === undefined || v === "" ? null : Number(v));

/** Dựng bảng: dòng con theo từng giá trị, dòng "Tổng …" sau mỗi nhóm (trừ cấp cuối) và dòng "Tổng cộng" cuối bảng. */
export function buildPivot(all: PivotLine[], cfg: PivotConfig, fields: PivotFields | null = fieldsCache.value): PivotTable {
  const truncated = all.some((l) => l.keys[0] === TRUNCATED);
  const lines = all.filter((l) => l.keys[0] !== TRUNCATED);
  const dimLabel = (id: string) => fields?.dims.find((d) => d.id === id)?.label ?? id;
  // làm tròn khi hiển thị theo quy tắc chung (reportRound.ts): số lượng nguyên, Cung độ 3 số lẻ
  const measures: PivotMeasure[] = cfg.measures.map((id) => fields?.measures.find((m) => m.id === id) ?? { id, label: id, scale: 3 }).map((m) => ({ ...m, scale: roundScale(measureKind(m.id), m.scale) }));
  const n = cfg.rows.length;
  const ids = fetchMeasures(cfg);
  const m = ids.length;
  const out: PivotRowOut[] = [];
  const add = (acc: (number | null)[], v: (number | null)[]) => v.forEach((x, i) => { if (x !== null) acc[i] = (acc[i] ?? 0) + x; });
  const blank = () => Array<string>(n).fill("");

  const walk = (sub: PivotLine[], level: number): (number | null)[] => {
    const sum: (number | null)[] = Array<number | null>(m).fill(null);
    let i = 0;
    while (i < sub.length) {
      const key = sub[i].keys[level] ?? "";
      let j = i;
      while (j < sub.length && (sub[j].keys[level] ?? "") === key) j++;
      const group = sub.slice(i, j);
      const start = out.length;
      let gsum: (number | null)[];
      if (level === n - 1) {
        gsum = Array<number | null>(m).fill(null);
        for (const l of group) {
          const vals = l.values.map(toNum);
          out.push({ cells: blank(), values: vals, kind: "leaf" });
          add(gsum, vals);
        }
      } else gsum = walk(group, level + 1);
      out[start].cells[level] = key || "(trống)";
      if (level < n - 1 && !cfg.noSubtotals) out.push({ cells: Object.assign(blank(), { [level]: `Tổng ${key || "(trống)"}` }), values: gsum, kind: "subtotal" });
      add(sum, gsum);
      i = j;
    }
    return sum;
  };

  let grand: (number | null)[];
  if (n === 0) {
    grand = Array<number | null>(m).fill(null);
    for (const l of lines) add(grand, l.values.map(toNum));
  } else grand = walk(lines, 0);
  if (lines.length) out.push({ cells: Object.assign(blank(), { 0: "Tổng cộng" }), values: grand, kind: "grand" });
  // chỉ giữ các cột người dùng chọn; cột tỉ số tính từ tử ÷ mẫu của chính dòng đó
  for (const row of out) {
    const v = row.values;
    row.values = cfg.measures.map((id) => {
      const parts = RATIO_PARTS[id];
      if (!parts) return v[ids.indexOf(id)];
      const num = v[ids.indexOf(parts[0])];
      const den = v[ids.indexOf(parts[1])];
      return num == null || den == null || den === 0 ? null : num / den;
    });
  }

  // mọi trường lọc đều hiện lên báo cáo; chưa chọn giá trị = "Tất cả"
  const monthLine = cfg.months && cfg.months.length > 1 ? [`Tháng: ${cfg.months.join(", ")}`] : [];
  const filterLines = monthLine.concat(Object.entries(cfg.filters).filter(([k, v]) => v.length > 0 || !cfg.rows.includes(k)).map(([k, v]) => `${dimLabel(k)}: ${v.length ? v.map((x) => x || "(trống)").join(", ") : "Tất cả"}`));
  return { heads: cfg.rows.map(dimLabel), measures, rows: out, filterLines, truncated };
}

export const fmtPivot = (v: number | null, scale: number, fixed = false): string =>
  v === null ? "" : v.toLocaleString("vi-VN", { minimumFractionDigits: fixed ? scale : 0, maximumFractionDigits: scale });
