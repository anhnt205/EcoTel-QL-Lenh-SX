/**
 * Báo cáo "Tổng hợp số liệu thống kê băng tải" (2026-12-12, mẫu Excel 2026-T10-TH SỐ TK BĂNG TẢI — sheet mới nhất T09-2026): m3 theo
 * MÁY XÚC × CHỦNG LOẠI HÀNG (dòng) và NGÀY (cột, chỉ ngày có số liệu), có cột cộng và dòng "Tổng Cộng". Dùng chung cho màn hình và Excel.
 */
import { NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";

export interface MatrixRow {
  /** yyyy-MM-dd */
  date: string | null;
  excavator: string | null;
  cargoCode: string | null;
  cargoName: string | null;
  seamGroup: string | null;
  floor: number | null;
  /** Tầng dỡ tải của chuyến Vận tải (bản lưu cũ chưa có) */
  unloadingFloor?: string | null;
  m3: number | null;
  /** số dòng chưa tính được V */
  pending: number;
}

export interface MatrixLine {
  cargo: string;
  /** m3 theo ngày trong tháng */
  cells: Record<number, number>;
  total: number;
}
export interface MatrixGroup {
  excavator: string;
  lines: MatrixLine[];
}
export interface MatrixSheet {
  /** các ngày có số liệu, tăng dần */
  days: number[];
  groups: MatrixGroup[];
  dayTotals: Record<number, number>;
  grandTotal: number;
  pending: number;
  /** MỌI giá trị có số liệu (kể cả đang ẩn) để dựng bộ lọc */
  options: { excavators: string[]; cargos: string[]; unloadFloors: string[] };
}

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
/** Thứ tự chủng loại thường gặp trong file mẫu; loại khác xếp sau theo chữ cái. */
const CARGO_ORDER = ["nomin.", "d.uot", "dthai.", "b.chan", "dbchan", "b.tron", "dbtron"];
const cargoRank = (c: string) => {
  const i = CARGO_ORDER.indexOf(c.trim().toLowerCase());
  return i < 0 ? CARGO_ORDER.length : i;
};
const cargoLabel = (r: MatrixRow) => (r.cargoCode ?? r.cargoName ?? "").trim();

/** hidden: excavators = Máy xúc, cargos = Chủng loại hàng, unloadFloors = Tầng dỡ tải (giá trị người dùng TẮT; areas / floors cũ của bản lưu không còn tác dụng). */
export function buildMatrixSheet(rows: MatrixRow[], hidden: ConveyorHidden = NO_HIDDEN): MatrixSheet {
  const all = rows.map((r) => ({
    day: r.date && /^\d{4}-\d{2}-\d{2}/.test(r.date) ? Number(r.date.slice(8, 10)) : 0,
    excavator: r.excavator ?? "",
    cargo: cargoLabel(r),
    unloadFloor: (r.unloadingFloor ?? "").trim(),
    m3: Number(r.m3 ?? 0),
    pending: Number(r.pending ?? 0),
  }));
  const options = {
    excavators: [...new Set(all.map((r) => r.excavator))].sort(natural),
    cargos: [...new Set(all.map((r) => r.cargo))].sort((a, b) => cargoRank(a) - cargoRank(b) || natural(a, b)),
    unloadFloors: [...new Set(all.map((r) => r.unloadFloor))].sort(natural),
  };
  // 2026-12-20: bỏ ô lọc «Chủng loại (trong bảng)» (chủ dự án) — lọc chủng loại dùng ô «Chủng loại hàng» phía trên; `hidden.cargos` của bản lưu cũ không còn tác dụng
  const hiddenUnload = hidden.unloadFloors ?? [];
  const items = all.filter((r) => !hidden.excavators.includes(r.excavator) && !hiddenUnload.includes(r.unloadFloor));
  const days = [...new Set(items.filter((r) => r.m3 !== 0 || r.day > 0).map((r) => r.day))].filter((d) => d > 0).sort((a, b) => a - b);
  const dayTotals: Record<number, number> = {};
  const byExcavator = new Map<string, Map<string, Record<number, number>>>();
  for (const r of items) {
    if (r.day <= 0) continue;
    dayTotals[r.day] = (dayTotals[r.day] ?? 0) + r.m3;
    const cargos = byExcavator.get(r.excavator) ?? new Map<string, Record<number, number>>();
    byExcavator.set(r.excavator, cargos);
    const cells = cargos.get(r.cargo) ?? {};
    cargos.set(r.cargo, cells);
    cells[r.day] = (cells[r.day] ?? 0) + r.m3;
  }
  const groups: MatrixGroup[] = [...byExcavator.keys()].sort(natural).map((excavator) => ({
    excavator,
    lines: [...byExcavator.get(excavator)!.entries()]
      .sort(([a], [b]) => cargoRank(a) - cargoRank(b) || natural(a, b))
      .map(([cargo, cells]) => ({ cargo, cells, total: Object.values(cells).reduce((s, v) => s + v, 0) })),
  }));
  return {
    days,
    groups,
    dayTotals,
    grandTotal: Object.values(dayTotals).reduce((s, v) => s + v, 0),
    pending: items.reduce((s, r) => s + r.pending, 0),
    options,
  };
}

export const defaultMatrixDoc = (year: number, month: number): ConveyorDoc => ({
  texts: {
    leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN-KHOÁNG SẢN VIỆT NAM",
    leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN-TKV",
    rightTop: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`,
    title: `TỔNG HỢP SỐ LIỆU THỐNG KÊ SẢN LƯỢNG ĐẤT ĐÁ ĐỔ BUNKE BĂNG TẢI ĐÁ THÁNG ${month} NĂM ${year}`,
    subtitle: "",
    attach: `( Kèm theo biên bản làm việc ngày ...../...../${year} giữa Công ty CP Than Cao Sơn -TKV và Công ty CP Tân Phú Xuân)`,
  },
  signers: [
    { org: "Công ty Cổ Phần Than Cao Sơn-TKV", title: "KT GIÁM ĐỐC\nPHÓ GIÁM ĐỐC", name: "" },
    { org: "Công ty cổ phần\nTân Phú Xuân", title: "PHÓ GIÁM ĐỐC", name: "" },
  ],
  reviewers: [],
  outM3: "",
  outTon: "",
});

export const fmtM3 = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 1 });
