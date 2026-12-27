/**
 * Khoá lưới "HS điều chỉnh NLĐM".
 *
 * Công thức thật của bảng tính:
 * ```
 * DP5 = DQ5 & "_" & LEFT(DB5,1)      DQ = Chủng loại xe (NL), DB = Hạng xe
 * EA5 = DP5 & "_" & AD5              AD = Phân loại DAT/Than
 * EC5 = INDEX(...) MATCH(EA5, dòng) MATCH(D5, cột)
 * ```
 *
 * - Khoá DÒNG: {@code <mã Chủng loại xe (NL)>_<CHỮ ĐẦU mã Hạng xe>_<DAT|Than>},
 *   vd {@code CAT777E_C_DAT}.
 * - Khoá CỘT: {@code T<tháng>.<nhóm khu vực>}, vd {@code T6.CS} — 12 tháng ×
 *   2 nhóm khu vực (QĐ-12), cộng 1 cột hệ số năm = tích 12 tháng.
 *
 * SỬA NGÀY 07/09/2026 (QĐ-10, QĐ-12, QĐ-13). Bản dựng ngày 06/09 dùng khoá
 * dòng {@code <xe>_<mã hạng đầy đủ>_<mã phân loại>.<mã khu vực>} và cột chỉ
 * là số tháng — sai bốn chỗ: hạng xe phải lấy CHỮ ĐẦU; "Phân loại" là
 * DAT/Than tự suy chứ không phải danh mục; khu vực thuộc về CỘT chứ không
 * phải hậu tố của dòng; và cột phải so theo NHÓM khu vực, không so mã.
 */

/**
 * Phân loại trong khoá dòng — lấy từ DANH MỤC PHÂN LOẠI (chủ dự án chốt 2026-11-15). Mã `DAT`/`THAN` của danh mục
 * được quy về đúng giá trị mà công thức `AD5` / engine tính sản lượng tra (`DAT`, `Than`); mã khác giữ nguyên.
 */
export type FuelAdjustClassification = string;

/** Giá trị phân loại dùng trong khoá dòng từ MÃ của danh mục Phân loại. */
export const classificationKeyOf = (code: string): string => {
  const u = (code ?? "").trim().toUpperCase();
  return u === "DAT" ? "DAT" : u === "THAN" ? "Than" : (code ?? "").trim();
};

export const FUEL_ADJUST_CLASSIFICATIONS: {
  value: FuelAdjustClassification;
  label: string;
}[] = [
  { value: "DAT", label: "DAT (Đất)" },
  { value: "Than", label: "Than" },
];

/** Nhóm khu vực xúc — bảng tính chỉ biết hai giá trị này (QĐ-13). */
export type AreaGroup = "CS" | "KC";

export const AREA_GROUPS: { value: AreaGroup; label: string }[] = [
  { value: "CS", label: "CS" },
  { value: "KC", label: "KC" },
];

export const MONTH_COUNT = 12;

/** 24 cột tháng × nhóm khu vực, xếp theo tháng rồi tới nhóm. */
export const MONTH_AREA_COLUMNS: { key: string; month: number; area: AreaGroup; label: string }[] =
  Array.from({ length: MONTH_COUNT }, (_, i) => i + 1).flatMap((month) =>
    AREA_GROUPS.map(({ value: area }) => ({
      key: monthColumnKeyOf(month, area),
      month,
      area,
      label: `T${month}.${area}`,
    })),
  );

export function monthColumnKeyOf(month: number, area: AreaGroup): string {
  return `T${month}.${area}`;
}

export const yearlyColumnKeyOf = (area: AreaGroup): string => `NAM.${area}`;

export const YEARLY_COL_LABEL = "HSNL điều chỉnh (năm)";

/**
 * Hai danh mục dùng CHUNG một màn (danh sách theo năm, bảng xem, cửa sổ Thêm / Sửa / Sao chép) — chỉ khác các cột số (2026-12-28,
 * chủ dự án: "làm giống Hệ số điều chỉnh NLDM, khác đầu số thôi"): HS điều chỉnh NLĐM = 12 tháng + hệ số năm; HSDML = một hệ số.
 */
export interface FuelAdjustSpec {
  /** Mã lưới ở máy chủ. */
  code: string;
  /** Tên danh mục. */
  noun: string;
  /** Tên trong tiêu đề cửa sổ. */
  modalNoun: string;
  description: string;
  trail: string[];
  draftKey: string;
  layoutKey: string;
  storageKey: string;
  /** Có cột hệ số năm = tích các cột số (cột `NAM.<nhóm>`). */
  yearly: boolean;
  /** Các cột số của MỖI nhóm khu vực. */
  values: { label: string; columnKey: (a: AreaGroup) => string }[];
  /** Cách gọi các cột số trong câu báo. */
  valuesNoun: string;
  createHint: string;
  editHint: string;
  quickTitle: string;
}

export const HSNL_SPEC: FuelAdjustSpec = {
  code: "HS_DIEU_CHINH_NLDM",
  noun: "HS điều chỉnh NLĐM",
  modalNoun: "HS điều chỉnh NLDM",
  description: "Quản lý hệ số điều chỉnh nhiên liệu định mức theo năm",
  trail: ["Danh mục", "Thống kê sản lượng"],
  draftKey: "fuel-adjust-add",
  layoutKey: "popup:fuel-adjust",
  storageKey: "view:fuel-adjust-year",
  yearly: true,
  values: Array.from({ length: MONTH_COUNT }, (_, i) => ({ label: `Tháng ${i + 1}`, columnKey: (a: AreaGroup) => monthColumnKeyOf(i + 1, a) })),
  valuesNoun: "12 tháng",
  createHint: "Chọn năm và nhóm khu vực, sau đó nhập hệ số cho từng tháng. Hệ số năm được hệ thống tự động cập nhật (tích các tháng).",
  editHint: "Sửa hệ số từng tháng của các dòng đã có (không thêm/bớt dòng). Hệ số năm tự động cập nhật (tích các tháng).",
  quickTitle: "Chụp ảnh bảng / chọn file Excel — tự tách xe, chất lượng, phân loại và 12 tháng",
};

export const HSDML_SPEC: FuelAdjustSpec = {
  code: "HSDML",
  noun: "HSDML",
  modalNoun: "HSDML",
  description: "Hệ số HSDML theo năm — NLĐM đã ĐCHS theo tháng = HSDML × Tổng NLĐM hiện hành_Ngthu",
  trail: ["Danh mục", "Danh mục khác"],
  draftKey: "fuel-hsdml-add",
  layoutKey: "popup:fuel-hsdml",
  storageKey: "view:fuel-hsdml-year",
  yearly: false,
  values: [{ label: "HSDML", columnKey: (a: AreaGroup) => `HS.${a}` }],
  valuesNoun: "hệ số",
  createHint: "Chọn năm và nhóm khu vực, sau đó nhập hệ số HSDML cho từng Chủng loại xe + Chất lượng + Phân loại.",
  editHint: "Sửa hệ số của các dòng đã có (không thêm/bớt dòng).",
  quickTitle: "Chụp ảnh bảng / chọn file Excel — tự tách xe, chất lượng, phân loại và hệ số",
};

export const rowKeyOf = (
  fuelClassCode: string,
  rankCode: string,
  classification: FuelAdjustClassification,
): string => `${fuelClassCode}_${firstChar(rankCode)}_${classification}`;

/** `LEFT(x,1)` — chuỗi rỗng cho ra chuỗi rỗng, khớp hành vi backend. */
function firstChar(v: string): string {
  const t = (v ?? "").trim();
  return t === "" ? "" : t.slice(0, 1);
}

/** Khoá ghép đúng như bảng tính: `<xe>_<hạng>_<DAT|Than>`, vd `CAT777E_C_DAT` (hạng "C1" lấy chữ đầu). */
const COMPOSITE_KEY = /^\s*(.+?)_([ABC])\d?_(dat|than)\s*$/i;
const MONTH_HEADER = /^\s*(th[aá]ng|t)\s*\d{1,2}(\.(cs|kc))?\s*$/i;

/**
 * Nhập liệu thông minh (2026-12-28, chủ dự án: "phần này bạn phải tạo khóa để nhập liệu thông minh"): bảng nguồn ghi MỘT cột khoá ghép
 * thì tách thành 3 cột Chủng loại xe / Chất lượng / Phân loại; các cột số phía sau giữ nguyên thứ tự (đi vào Tháng 1, 2…).
 * Dòng tiêu đề của bảng nguồn: có tên tháng thì giữ để ghép theo tên cột, không thì bỏ. Không có khoá ghép → trả nguyên.
 */
export function expandRowKeys(rows: string[][]): string[][] {
  const first = rows.findIndex((r) => r.some((c) => COMPOSITE_KEY.test(c)));
  if (first < 0) return rows;
  const col = rows[first].findIndex((c) => COMPOSITE_KEY.test(c));
  const put = (r: string[], three: string[]) => [...r.slice(0, col), ...three, ...r.slice(col + 1)];
  return rows.flatMap((r, n) => {
    const m = COMPOSITE_KEY.exec(r[col] ?? "");
    if (m) return [put(r, [m[1], m[2].toUpperCase(), m[3].toUpperCase() === "DAT" ? "DAT" : "Than"])];
    if (n > first) return [put(r, [r[col] ?? "", "", ""])];
    return r.some((c) => MONTH_HEADER.test(c)) ? [put(r, ["Chủng loại xe", "Chất lượng", "Phân loại"])] : [];
  });
}

/**
 * HSNL điều chỉnh (năm) = TÍCH các tháng, KHÔNG làm tròn (2026-12-28, chủ dự án) — đúng bảng tính: FY5 = GA5*GC5*…*GW5.
 * Nhân bằng số nguyên để không lẫn sai số dấu phẩy động (0,95 × 0,94 ra 0.893 chứ không phải 0.8929999…).
 * Ô trống / không phải số bỏ qua (coi như × 1); không có ô nào → null. Trả chuỗi, ít nhất 2 chữ số lẻ.
 */
export function productOf(values: (string | undefined)[]): string | null {
  let digits = BigInt(1);
  let scale = 0;
  let seen = false;
  for (const raw of values) {
    const m = /^(-?)(\d*)(?:[.,](\d*))?$/.exec((raw ?? "").trim());
    if (!m || (!m[2] && !m[3])) continue;
    const frac = (m[3] ?? "").replace(/0+$/, "");
    digits *= BigInt(`${m[1]}${m[2] || "0"}${frac}`);
    scale += frac.length;
    seen = true;
  }
  if (!seen) return null;
  const sign = digits < BigInt(0) ? "-" : "";
  const all = String(digits < BigInt(0) ? -digits : digits).padStart(scale + 1, "0");
  const whole = all.slice(0, all.length - scale);
  const frac = all.slice(all.length - scale).replace(/0+$/, "");
  return `${sign}${whole}.${frac.padEnd(2, "0")}`;
}
