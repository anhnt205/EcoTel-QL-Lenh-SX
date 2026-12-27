/**
 * Báo cáo "Đá xúc ra khỏi bunke băng tải" (2026-12-12, theo file Excel mẫu của chủ dự án): mỗi dòng là NGÀY × MÁY XÚC × PXVT × SỐ XE
 * với số chuyến và V (m³); khối lượng (tấn) = ROUND(thể trọng bình quân × V, 0); sau mỗi ngày có dòng "Ngày dd" cộng, cuối bảng "Tổng cộng".
 * Dùng chung cho màn hình và file Excel.
 */
import { NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";

export interface OutRow {
  /** yyyy-MM-dd */
  date: string | null;
  excavator: string | null;
  /** PXVT: đơn vị quản lý xe (mã phòng ban của xe) */
  unit: string | null;
  vehicle: string | null;
  trips: number;
  m3: number | null;
  /** số chuyến chưa tính được V */
  pending: number;
}

export type OutKind = "item" | "day";

export interface OutLine {
  kind: OutKind;
  /** cột NGÀY: số ngày ở dòng đầu của ngày; dòng cộng = "Ngày 16" */
  day: string;
  excavator: string;
  unit: string;
  vehicle: string;
  trips: number;
  m3: number;
  ton: number;
}

export interface OutSheet {
  lines: OutLine[];
  total: { trips: number; m3: number; ton: number };
  pending: number;
  /** MỌI giá trị có số liệu (kể cả đang ẩn), để dựng bộ lọc: PXVT, số xe, máy xúc */
  options: { units: string[]; vehicles: string[]; excavators: string[] };
}

/** Thể trọng bình quân gõ kiểu Việt Nam ("2,637") hoặc quốc tế ("2.637"); trống / sai → null. */
export function parseDensity(raw: string | undefined): number | null {
  const s = (raw ?? "").trim().replace(/\s+/g, "").replace(",", ".");
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const n = Number(s);
  return n > 0 ? n : null;
}

/** Mặc định theo file mẫu: 2,637 tấn/m³ (địa chất cấp). */
export const DEFAULT_OUT_DENSITY = "2,637";

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
const weight = (density: number | null, m3: number) => (density === null ? 0 : Math.round(density * m3));
const dayNo = (date: string | null) => (date && /^\d{4}-\d{2}-\d{2}/.test(date) ? String(Number(date.slice(8, 10))) : "");

/**
 * hidden dùng lại ConveyorHidden để lưu / lọc: areas = PXVT, floors = số xe, excavators = máy xúc (giá trị người dùng TẮT).
 */
export function buildOutSheet(rows: OutRow[], hidden: ConveyorHidden = NO_HIDDEN, density: number | null = null): OutSheet {
  const all = rows.map((r) => ({
    date: r.date ?? "",
    excavator: r.excavator ?? "",
    unit: r.unit ?? "",
    vehicle: r.vehicle ?? "",
    trips: Number(r.trips ?? 0),
    m3: Number(r.m3 ?? 0),
    pending: Number(r.pending ?? 0),
  }));
  const options = {
    units: [...new Set(all.map((r) => r.unit))].sort(natural),
    vehicles: [...new Set(all.map((r) => r.vehicle))].sort(natural),
    excavators: [...new Set(all.map((r) => r.excavator))].sort(natural),
  };
  const items = all
    .filter((r) => !hidden.areas.includes(r.unit) && !hidden.floors.includes(r.vehicle) && !hidden.excavators.includes(r.excavator))
    .sort((a, b) => natural(a.date, b.date) || natural(a.excavator, b.excavator) || natural(a.unit, b.unit) || natural(a.vehicle, b.vehicle));

  const lines: OutLine[] = [];
  for (const date of new Set(items.map((i) => i.date))) {
    const inDay = items.filter((i) => i.date === date);
    let lastExcavator: string | null = null;
    let lastUnit: string | null = null;
    inDay.forEach((i, n) => {
      const newExcavator = i.excavator !== lastExcavator;
      if (newExcavator) lastUnit = null;
      lines.push({
        kind: "item",
        day: n === 0 ? dayNo(date) : "",
        excavator: newExcavator ? i.excavator : "",
        unit: newExcavator || i.unit !== lastUnit ? i.unit : "",
        vehicle: i.vehicle,
        trips: i.trips,
        m3: i.m3,
        ton: weight(density, i.m3),
      });
      lastExcavator = i.excavator;
      lastUnit = i.unit;
    });
    const trips = inDay.reduce((s, x) => s + x.trips, 0);
    const m3 = inDay.reduce((s, x) => s + x.m3, 0);
    lines.push({ kind: "day", day: `Ngày ${dayNo(date)}`.trim(), excavator: "", unit: "", vehicle: "", trips, m3, ton: weight(density, m3) });
  }
  const totalTrips = items.reduce((s, x) => s + x.trips, 0);
  const totalM3 = items.reduce((s, x) => s + x.m3, 0);
  return {
    lines,
    total: { trips: totalTrips, m3: totalM3, ton: weight(density, totalM3) },
    pending: items.reduce((s, x) => s + x.pending, 0),
    options,
  };
}

/** Mẫu chữ của báo cáo (đầu trang, tiêu đề, người ký) theo file Excel mẫu. */
export const defaultOutDoc = (year: number, month: number): ConveyorDoc => {
  const mm = String(month).padStart(2, "0");
  return {
    texts: {
      leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN-KHOÁNG SẢN VIỆT NAM",
      leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN-TKV",
      rightTop: "CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM",
      motto: "Độc lập- Tự Do - Hạnh Phúc",
      placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`,
      title: "TỔNG HỢP SẢN LƯỢNG ĐÁ XÚC RA KHỎI BUNKE BĂNG TẢI VÀ ĐƯỢC",
      subtitle: `MÁY XÚC, XE CỦA CAO SƠN BỐC XÚC, VẬN CHUYỂN RA BÃI THẢI THÁNG ${mm} NĂM ${year}`,
      attach: `( Kèm theo biên bản làm việc ngày ...../...../${year} giữa Công ty Cổ phần Than Cao Sơn -TKV\nvà Công ty cổ phần Tân Phú Xuân)`,
    },
    signers: [
      { org: "CÔNG TY CP THAN CAO SƠN-TKV", title: "KT GIÁM ĐỐC\nPHÓ GIÁM ĐỐC", name: "" },
      { org: "CÔNG TY CỔ PHẦN\nTÂN PHÚ XUÂN", title: "PHÓ GIÁM ĐỐC", name: "" },
    ],
    reviewers: [
      { title: "T.Phòng TĐ-ĐC", name: "" },
      { title: "P.Phòng TĐ-ĐC", name: "" },
      { title: "P.Phòng Kế Toán", name: "" },
    ],
    outM3: "",
    outTon: "",
    density: DEFAULT_OUT_DENSITY,
  };
};

export const fmtTrips = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
/** V (m³) tối đa 2 số lẻ, bỏ số 0 thừa (mẫu: 440; 308,7). */
export const fmtVolume = (n: number) => n.toLocaleString("vi-VN", { maximumFractionDigits: 0 });
