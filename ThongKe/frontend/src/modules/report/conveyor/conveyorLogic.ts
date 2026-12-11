/**
 * Báo cáo "Băng tải – Bản kê" (2026-12-11): dựng bảng theo mẫu Excel của chủ dự án — Nhóm vỉa → Tầng xúc → Máy xúc, cộng tầng,
 * cộng vỉa (Σ), TỔNG SỐ. Thể trọng = Tỷ trọng; khối lượng (tấn) = V × tỷ trọng. Dùng chung cho màn hình và file Excel.
 */
import { parseNumber } from "@/modules/deptentry/entryLogic";

export interface ConveyorRow {
  seamGroup: string | null;
  floor: number | null;
  excavator: string | null;
  density: number | null;
  m3: number | null;
  ton: number | null;
  /** đã nhân hệ số trắc địa */
  m3Td: number | null;
  tonTd: number | null;
  /** số dòng báo chuyến chưa tính được sản lượng */
  pending: number;
}

export type LineKind = "item" | "floor" | "seam";

export interface SheetLine {
  kind: LineKind;
  /** nhãn cột Khu vực: chỉ ở dòng đầu của nhóm vỉa */
  area: string;
  /** cột Tầng xúc: số tầng ở dòng đầu của tầng; dòng cộng = "-90 Cộng:" */
  floor: string;
  excavator: string;
  /** dòng cộng vỉa: "Σ VỈA 10" */
  label: string;
  m3: number;
  ton: number;
  density: number | null;
}

export interface ConveyorSheet {
  lines: SheetLine[];
  total: { m3: number; ton: number; density: number | null };
  pending: number;
}

export const areaLabel = (seamGroup: string | null): string => {
  const name = (seamGroup ?? "").trim().replace(/[.\s]+$/, "");
  // "10." → "VỈA 10"; nhóm không đánh số (vd "Ngoài Ktr") giữ nguyên tên
  return name ? (/^\d/.test(name) ? `VỈA ${name}` : name) : "CHƯA CÓ NHÓM VỈA";
};

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
const densityOf = (m3: number, ton: number) => (m3 ? Math.round((ton / m3) * 1000) / 1000 : null);

export function buildConveyorSheet(rows: ConveyorRow[], adjusted: boolean): ConveyorSheet {
  const items = rows
    .map((r) => ({
      area: areaLabel(r.seamGroup),
      floor: r.floor,
      excavator: r.excavator ?? "",
      density: r.density,
      m3: Number((adjusted ? r.m3Td : r.m3) ?? 0),
      ton: Number((adjusted ? r.tonTd : r.ton) ?? 0),
    }))
    .filter((r) => r.m3 || r.ton)
    .sort(
      (a, b) =>
        natural(a.area, b.area) ||
        (b.floor ?? -Infinity) - (a.floor ?? -Infinity) || // tầng cao trước, như mẫu: -90, -105, -135…
        natural(a.excavator, b.excavator) ||
        (a.density ?? 0) - (b.density ?? 0),
    );
  const lines: SheetLine[] = [];
  const sum = (list: { m3: number; ton: number }[]) => {
    const m3 = list.reduce((s, x) => s + x.m3, 0);
    const ton = list.reduce((s, x) => s + x.ton, 0);
    return { m3, ton, density: densityOf(m3, ton) };
  };
  for (const area of [...new Set(items.map((i) => i.area))]) {
    const inArea = items.filter((i) => i.area === area);
    let first = true;
    for (const floor of [...new Set(inArea.map((i) => i.floor))]) {
      const inFloor = inArea.filter((i) => i.floor === floor);
      const text = floor === null ? "" : String(floor);
      inFloor.forEach((i, n) => {
        lines.push({ kind: "item", area: first ? area : "", floor: n === 0 ? text : "", excavator: i.excavator, label: "", m3: i.m3, ton: i.ton, density: i.density });
        first = false;
      });
      lines.push({ kind: "floor", area: "", floor: `${text} Cộng:`.trim(), excavator: "", label: "", ...sum(inFloor) });
    }
    lines.push({ kind: "seam", area: "", floor: "", excavator: "", label: `Σ ${area}`, ...sum(inArea) });
  }
  return { lines, total: sum(items), pending: rows.reduce((s, r) => s + (r.pending ?? 0), 0) };
}

// ── Chữ ngoài bảng + người ký ───────────────────────────────────────────────────────────────────────────────

export interface SignerBlock {
  org: string;
  title: string;
  name: string;
  /** tài khoản được chọn — để tích hợp ký số sau này */
  userId?: number | null;
}
export interface Reviewer {
  title: string;
  name: string;
  userId?: number | null;
}
export const TEXT_KEYS = ["leftTop", "leftOrg", "rightTop", "motto", "placeDate", "title", "subtitle", "attach"] as const;
export type TextKey = (typeof TEXT_KEYS)[number];

export interface ConveyorDoc {
  texts: Record<TextKey, string>;
  signers: SignerBlock[];
  reviewers: Reviewer[];
  /** khối lượng đá đã xúc ra khỏi bunke (nhập tay ở dòng TỔNG SỐ): m3, tấn */
  outM3: string;
  outTon: string;
  adjusted: boolean;
}

export const DEFAULT_DOC: ConveyorDoc = {
  texts: {
    leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN - KHOÁNG SẢN VIỆT NAM",
    leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV",
    rightTop: "CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: "Cửa Ông, ngày ...... tháng ...... năm {nam}",
    title: "TỔNG HỢP",
    subtitle:
      "Khối lượng đất đá Công ty cổ phần Tân Phú Xuân vận chuyển thuê cho Công ty cổ phần Than Cao Sơn – TKV\nbằng hệ thống băng tải tháng {thang}-{nam}",
    attach: "( Kèm theo biên bản số: ........../BB-TCS-KT ngày ...../...../{nam})",
  },
  signers: [
    { org: "CÔNG TY CP THAN CAO SƠN - TKV", title: "KT GIÁM ĐỐC\nPHÓ GIÁM ĐỐC", name: "" },
    { org: "CÔNG TY CP TÂN PHÚ XUÂN", title: "PHÓ GIÁM ĐỐC", name: "" },
  ],
  reviewers: [
    { title: "2. TP TĐ-ĐC", name: "" },
    { title: "3. PP TĐ-ĐC", name: "" },
    { title: "4. PP Kế Toán", name: "" },
  ],
  outM3: "",
  outTon: "",
  adjusted: false,
};

/** Mẫu trắng cho báo cáo chưa có số liệu: đầu trang chung, tên báo cáo, một người ký. */
export const blankDoc = (name: string): ConveyorDoc => ({
  ...DEFAULT_DOC,
  texts: { ...DEFAULT_DOC.texts, title: name.toLocaleUpperCase("vi"), subtitle: "Tháng {thang} năm {nam}", attach: "" },
  signers: DEFAULT_DOC.signers.slice(0, 1),
  reviewers: [],
});

/** Bản lưu (có thể thiếu ô) → bản đầy đủ. Lấy từ tháng trước thì giữ chữ + người ký, bỏ số nhập tay của tháng đó. */
export function normalizeDoc(raw: Partial<ConveyorDoc> | null | undefined, fromOtherMonth: boolean, base: ConveyorDoc = DEFAULT_DOC): ConveyorDoc {
  const r = raw ?? {};
  return {
    texts: { ...base.texts, ...(r.texts ?? {}) },
    signers: r.signers ?? base.signers,
    reviewers: r.reviewers ?? base.reviewers,
    outM3: fromOtherMonth ? "" : (r.outM3 ?? ""),
    outTon: fromOtherMonth ? "" : (r.outTon ?? ""),
    adjusted: r.adjusted ?? false,
  };
}

/** `{thang}` / `{nam}` trong chữ tự đổi theo tháng đang xem. */
export const fillText = (text: string, year: number, month: number): string =>
  text.replace(/\{thang\}/gi, String(month).padStart(2, "0")).replace(/\{nam\}/gi, String(year));

/** Số gõ tay kiểu Việt Nam: "8.472" là tám nghìn, "3213,5" là số lẻ. */
export function parseQuantity(raw: string): number | null {
  const s = (raw ?? "").trim().replace(/\s+/g, "");
  if (/^[+-]?\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) return Number(s.replace(/\./g, "").replace(",", "."));
  return parseNumber(s);
}

export const fmt0 = (n: number | null) => (n === null ? "" : Math.round(n).toLocaleString("vi-VN"));
export const fmt3 = (n: number | null) => (n === null ? "" : n.toLocaleString("vi-VN", { minimumFractionDigits: 3, maximumFractionDigits: 3 }));
