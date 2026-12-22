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
  /** MỌI giá trị có số liệu (kể cả đang ẩn), theo thứ tự hiển thị — để dựng bộ lọc. Tầng: "" = chưa có tầng. */
  options: { areas: string[]; floors: string[]; excavators: string[] };
}

/**
 * Mặc định các nhóm vỉa TÁCH RIÊNG (chủ dự án 2026-12-12: "vỉa bạn cứ tách riêng"); bấm nút "Gộp nhóm vỉa" thì "13-1", "13-2", "13-1+13-2"
 * gộp thành một dòng "CỤM VỈA 13-2, 13-1" như file Excel mẫu. Không cố định danh sách nhóm vỉa: báo cáo hiện mọi nhóm có số liệu,
 * người dùng tự lọc nhóm muốn xem.
 */
/** Một nhóm gộp do người dùng chọn: các nhóm vỉa (nhãn gốc, vd "VỈA 13-1") gộp thành một dòng. name rỗng = tự đặt tên. */
export interface SeamMerge {
  name: string;
  members: string[];
}

/** Tên tự đặt cho dòng gộp: ["VỈA 13-2","VỈA 13-1"] → "CỤM VỈA 13-2, 13-1". */
export const autoMergeName = (members: string[]): string =>
  members.every((m) => /^VỈA\s/i.test(m)) ? `CỤM VỈA ${members.map((m) => m.replace(/^VỈA\s+/i, "")).join(", ")}` : `CỤM ${members.join(", ")}`;
export const mergeName = (m: SeamMerge): string => m.name.trim() || autoMergeName(m.members);
/** Thứ tự các nhóm quen thuộc như mẫu; nhóm khác xếp sau theo tên. */
const KNOWN_ORDER = ["VỈA 10", "VỈA 11", "VỈA 12", "VỈA 13-2", "VỈA 13-1", "VỈA 13-1+13-2", "VỈA 13-2+13-1", "VỈA 14-5"];

/** Nhãn khu vực: "10." → "VỈA 10"; nhóm không đánh số (vd "Ngoài Ktr") giữ nguyên tên. */
export const areaLabel = (seamGroup: string | null): string => {
  const name = (seamGroup ?? "").trim().replace(/[.\s]+$/, "");
  return name ? (/^\d/.test(name) ? `VỈA ${name}` : name) : "CHƯA CÓ NHÓM VỈA";
};

const areaRank = (label: string) => {
  const i = KNOWN_ORDER.indexOf(label);
  return i < 0 ? KNOWN_ORDER.length : i;
};

const natural = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true, sensitivity: "base" });
const densityOf = (m3: number, ton: number) => (m3 ? Math.round((ton / m3) * 1000) / 1000 : null);

/** Giá trị người dùng TẮT trong bộ lọc — dòng có giá trị đó không vào bảng và tổng. */
export interface ConveyorHidden {
  /** Chủng loại hàng đang tắt — chỉ báo cáo "Tổng hợp số liệu thống kê băng tải" dùng */
  cargos?: string[];
  /** Tầng dỡ tải đang tắt — chỉ báo cáo "Tổng hợp số liệu thống kê băng tải" dùng */
  unloadFloors?: string[];
  /** SPNT đang tắt — chỉ báo cáo "Các chỉ tiêu khối lượng thực hiện" dùng */
  products?: string[];
  areas: string[];
  floors: string[];
  excavators: string[];
}
export const NO_HIDDEN: ConveyorHidden = { areas: [], floors: [], excavators: [] };

export function buildConveyorSheet(rows: ConveyorRow[], hidden: ConveyorHidden = NO_HIDDEN, merges: SeamMerge[] = []): ConveyorSheet {
  // Nhóm gộp (từ 2 vỉa): vỉa thành viên đổi sang tên dòng gộp; dòng gộp xếp theo vỉa đứng đầu của nó
  const toGroup = new Map<string, string>();
  const orderKeyOf = new Map<string, string>();
  for (const m of merges.filter((x) => x.members.length >= 2)) {
    const name = mergeName(m);
    m.members.forEach((s) => toGroup.set(s, name));
    orderKeyOf.set(name, [...m.members].sort((a, b) => areaRank(a) - areaRank(b) || natural(a, b))[0]);
  }
  const all = rows
    .map((r) => ({
      area: ((raw) => toGroup.get(raw) ?? raw)(areaLabel(r.seamGroup)),
      floor: r.floor,
      excavator: r.excavator ?? "",
      density: r.density,
      // 2026-12-22 (chủ dự án: "tất cả các báo cáo lấy theo m3, tấn, tkm của trắc địa"): V = m3 Trắc địa; chuyến chưa có hệ số TĐ không cộng
      m3: Number(r.m3Td ?? 0),
      ton: Number(r.tonTd ?? 0),
    }))
    .filter((r) => r.m3 || r.ton);
  const orderKey = (a: string) => orderKeyOf.get(a) ?? a;
  const sortAreas = (a: string, b: string) => areaRank(orderKey(a)) - areaRank(orderKey(b)) || natural(orderKey(a), orderKey(b));
  const options = {
    areas: [...new Set(all.map((r) => r.area))].sort(sortAreas),
    floors: [...new Set(all.map((r) => (r.floor === null ? "" : String(r.floor))))].sort((a, b) => (b === "" ? -Infinity : Number(b)) - (a === "" ? -Infinity : Number(a))),
    excavators: [...new Set(all.map((r) => r.excavator))].sort(natural),
  };
  const items = all
    .filter((r) => !hidden.areas.includes(r.area) && !hidden.floors.includes(r.floor === null ? "" : String(r.floor)) && !hidden.excavators.includes(r.excavator))
    .sort(
      (a, b) =>
        sortAreas(a.area, b.area) ||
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
  return {
    lines,
    total: sum(items),
    pending: rows.reduce((s, r) => s + (r.pending ?? 0), 0),
    options,
  };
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
  /** thể trọng bình quân (tấn/m³) — chỉ báo cáo "Đá xúc ra khỏi bunke" dùng */
  density?: string;
  /** quy tắc lấy số liệu từng dòng — chỉ báo cáo "Các chỉ tiêu khối lượng thực hiện" dùng */
  rules?: Record<string, unknown>;
  /** cấu trúc bảng (nhóm cột, cột, dòng + quy tắc) — chỉ báo cáo "Các chỉ tiêu khối lượng thực hiện" dùng */
  layout?: unknown;
}

/** Chữ mặc định ghi THẲNG tháng/năm đang xem (2026-12-12: không dùng cú pháp {thang}/{nam} nữa — người dùng gõ thẳng vào ô). */
export const defaultDoc = (year: number, month: number): ConveyorDoc => {
  const mm = String(month).padStart(2, "0");
  return {
    ...DEFAULT_DOC,
    texts: {
      ...DEFAULT_DOC.texts,
      placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`,
      subtitle: `Khối lượng đất đá Công ty cổ phần Tân Phú Xuân vận chuyển thuê cho Công ty cổ phần Than Cao Sơn – TKV\nbằng hệ thống băng tải tháng ${mm}-${year}`,
      attach: `( Kèm theo biên bản số: ........../BB-TCS-KT ngày ...../...../${year})`,
    },
  };
};

export const DEFAULT_DOC: ConveyorDoc = {
  texts: {
    leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN - KHOÁNG SẢN VIỆT NAM",
    leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV",
    rightTop: "CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: "Cửa Ông, ngày ...... tháng ...... năm",
    title: "TỔNG HỢP",
    subtitle:
      "Khối lượng đất đá Công ty cổ phần Tân Phú Xuân vận chuyển thuê cho Công ty cổ phần Than Cao Sơn – TKV\nbằng hệ thống băng tải tháng",
    attach: "( Kèm theo biên bản số: ........../BB-TCS-KT ngày ...../...../)",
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
};

/** Mẫu trắng cho báo cáo chưa có số liệu: đầu trang chung, tên báo cáo, một người ký. */
export const blankDoc = (name: string, year: number, month: number): ConveyorDoc => ({
  ...DEFAULT_DOC,
  texts: { ...DEFAULT_DOC.texts, placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`, title: name.toLocaleUpperCase("vi"), subtitle: `Tháng ${month} năm ${year}`, attach: "" },
  signers: DEFAULT_DOC.signers.slice(0, 1),
  reviewers: [],
});

/** Bản lưu (có thể thiếu ô) → bản đầy đủ. Lấy từ tháng trước thì giữ chữ + người ký, bỏ số nhập tay của tháng đó. */
export function normalizeDoc(raw: Partial<ConveyorDoc> | null | undefined, fromOtherMonth: boolean, base: ConveyorDoc = DEFAULT_DOC, year = 0, month = 0): ConveyorDoc {
  const r = raw ?? {};
  // bản đã lưu từ trước còn {thang}/{nam} → đổi thành chữ thường theo tháng đang xem (chỉ khi biết tháng)
  const plain = (s: string) => (year ? fillText(s, year, month) : s);
  const texts = { ...base.texts, ...(r.texts ?? {}) };
  for (const k of Object.keys(texts) as TextKey[]) texts[k] = plain(texts[k]);
  return {
    texts,
    signers: r.signers ?? base.signers,
    reviewers: (r.reviewers ?? base.reviewers).map((p) => ({ ...p, title: plain(p.title) })),
    outM3: fromOtherMonth ? "" : (r.outM3 ?? ""),
    outTon: fromOtherMonth ? "" : (r.outTon ?? ""),
    density: r.density ?? base.density,
    // chỉ ghi khi có — để bản lưu của các báo cáo khác không đổi (chống trùng phiên bản)
    ...((r.rules ?? base.rules) ? { rules: r.rules ?? base.rules } : {}),
    ...((r.layout ?? base.layout) ? { layout: r.layout ?? base.layout } : {}),
  };
}

/** Chỉ để đọc bản lưu cũ còn `{thang}` / `{nam}`; chữ mới gõ thẳng, không dùng cú pháp này. */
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
