/**
 * Báo cáo "Sản lượng" (2026-12-12, sheet "Sản lượng" của file NLTH — PivotTable theo PXVT): cộng chỉ tiêu sản lượng + nhiên liệu của
 * kết quả tính sản lượng theo PXVT, có dòng "Grand Total". Máy chủ trả các dòng đã cộng gộp theo (PXVT × Nơi nhận tải × SPNT × Máy xúc × Chủng loại xe);
 * bộ lọc và bảng PXVT dựng ở đây. Dùng chung cho màn hình và Excel.
 */
import { NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";

export interface PivotRow {
  unit: string | null;
  loadingPointId: number | null;
  loadingPoint: string | null;
  acceptanceProduct: string | null;
  /** "Đất" | "Than" */
  classification: string | null;
  excavator: string | null;
  vehicleKey: string | null;
  trips: number;
  totalM3: number | null;
  totalTon: number | null;
  totalTkm: number | null;
  surveyM3: number | null;
  surveyTon: number | null;
  surveyTkm: number | null;
  fuelCurrentNorm: number | null;
  fuelCurrentNormAccepted: number | null;
  fuelBase: number | null;
  bsnlSupplementary: number | null;
  bsnlRainyDay: number | null;
  bsnlMud: number | null;
  bsnlSpnt: number | null;
  bsnlRoda: number | null;
  fuelNormSeasonal: number | null;
  bsnlOther: number | null;
  bsnlMaintenance: number | null;
}

type SumKey = Exclude<keyof PivotRow, "unit" | "loadingPointId" | "loadingPoint" | "acceptanceProduct" | "classification" | "excavator" | "vehicleKey">;

export interface PivotColumn {
  /** khoá cột; "cdbq" tính ra (Tổng Tkm ÷ Tổng KLVC), "bsnlSpntCn" chưa có công thức nên để trống */
  key: SumKey | "cdbq" | "bsnlSpntCn";
  label: string;
  /** số chữ số thập phân khi hiện */
  scale: number;
}

/** Thứ tự và tên cột đúng sheet mẫu (bỏ hai cột phụ "Sum of Ngày", "Sum of THANG"). */
export const PIVOT_COLUMNS: PivotColumn[] = [
  { key: "trips", label: "Số chuyến", scale: 0 },
  { key: "totalM3", label: "Tổng m3", scale: 0 },
  { key: "totalTon", label: "Tổng KLVC (tấn)", scale: 0 },
  { key: "totalTkm", label: "Tổng Tkm", scale: 0 },
  { key: "surveyM3", label: "TĐ.Tổng m3", scale: 0 },
  { key: "surveyTon", label: "TĐ.Tổng KLVC (tấn)", scale: 0 },
  { key: "surveyTkm", label: "TĐ.Tổng Tkm", scale: 0 },
  { key: "fuelCurrentNorm", label: "NLĐM hiện hành (Số Tke)", scale: 0 },
  { key: "fuelCurrentNormAccepted", label: "Tổng NLĐM hiện hành_Ngthu", scale: 0 },
  { key: "fuelBase", label: "NL tiêu hao theo ĐM (lít)", scale: 0 },
  { key: "cdbq", label: "CĐBQ (km)", scale: 3 },
  { key: "bsnlSupplementary", label: "BSNL bổ túc", scale: 0 },
  { key: "bsnlSpntCn", label: "BSNL SPNT/CN", scale: 0 },
  { key: "bsnlRainyDay", label: "BSNL ngày mưa", scale: 0 },
  { key: "bsnlMud", label: "BSNL bùn", scale: 0 },
  { key: "bsnlSpnt", label: "BSNL SPNT", scale: 0 },
  { key: "bsnlRoda", label: "BSNL roda", scale: 0 },
  { key: "fuelNormSeasonal", label: "ĐMNL theo mùa", scale: 1 },
  { key: "bsnlOther", label: "BSNL khác", scale: 0 },
  { key: "bsnlMaintenance", label: "BSNL SC, BD", scale: 0 },
];

export interface PivotLine {
  unit: string;
  /** theo khoá cột; thiếu = 0 */
  values: Record<string, number>;
}
export interface PivotSheet {
  lines: PivotLine[];
  total: PivotLine;
  /** MỌI giá trị có số liệu (kể cả đang ẩn) để dựng bộ lọc */
  options: { loadings: string[]; classes: string[]; excavators: string[]; vehicles: string[] };
  pending: number;
}

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
const SUM_KEYS = PIVOT_COLUMNS.filter((c) => c.key !== "cdbq" && c.key !== "bsnlSpntCn").map((c) => c.key as SumKey);

const finish = (unit: string, values: Record<string, number>): PivotLine => {
  const ton = values.totalTon ?? 0;
  return { unit, values: { ...values, cdbq: ton ? (values.totalTkm ?? 0) / ton : 0 } };
};

/** hidden: areas = Nơi nhận tải, floors = Phân loại (Đất/Than), excavators = Máy xúc, cargos = Chủng loại xe + hạng xe (giá trị người dùng TẮT). */
export function buildPivotSheet(rows: PivotRow[], hidden: ConveyorHidden = NO_HIDDEN): PivotSheet {
  const all = rows.map((r) => ({ r, unit: r.unit ?? "", loading: r.loadingPoint ?? "", cls: r.classification ?? "", exc: r.excavator ?? "", veh: r.vehicleKey ?? "" }));
  const options = {
    loadings: [...new Set(all.map((x) => x.loading))].sort(natural),
    classes: [...new Set(all.map((x) => x.cls))].sort(natural),
    excavators: [...new Set(all.map((x) => x.exc))].sort(natural),
    vehicles: [...new Set(all.map((x) => x.veh))].sort(natural),
  };
  const hiddenVehicles = hidden.cargos ?? [];
  const items = all.filter((x) => !hidden.areas.includes(x.loading) && !hidden.floors.includes(x.cls) && !hidden.excavators.includes(x.exc) && !hiddenVehicles.includes(x.veh));
  const byUnit = new Map<string, Record<string, number>>();
  const grand: Record<string, number> = {};
  for (const { r, unit } of items) {
    const acc = byUnit.get(unit) ?? {};
    byUnit.set(unit, acc);
    for (const k of SUM_KEYS) {
      const v = Number(r[k] ?? 0);
      acc[k] = (acc[k] ?? 0) + v;
      grand[k] = (grand[k] ?? 0) + v;
    }
  }
  return {
    lines: [...byUnit.keys()].sort(natural).map((u) => finish(u, byUnit.get(u)!)),
    total: finish("Grand Total", grand),
    options,
    pending: 0,
  };
}

export const defaultPivotDoc = (year: number, month: number): ConveyorDoc => ({
  texts: {
    leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN-KHOÁNG SẢN VIỆT NAM",
    leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN-TKV",
    rightTop: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`,
    title: `BẢNG TỔNG HỢP SẢN LƯỢNG THÁNG ${month} NĂM ${year}`,
    subtitle: "",
    attach: "",
  },
  signers: [{ org: "Công ty Cổ Phần Than Cao Sơn-TKV", title: "NGƯỜI LẬP", name: "" }],
  reviewers: [],
  outM3: "",
  outTon: "",
});

export const fmtPivot = (n: number, scale: number) => n.toLocaleString("vi-VN", { minimumFractionDigits: scale === 3 ? 3 : 0, maximumFractionDigits: scale }); // scale 3 ở bảng này = Cung độ
