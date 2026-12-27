// 2026-12-03 (chủ dự án: "bỏ chữ tải trọng, chuyển thành Roda(2/3T); Khác, trong đó có 3 option: Đủ tải, Roda(2/3T), Khác,
// chọn mặc định là Đủ tải"): Roda và 2/3T GỘP thành một lựa chọn "Roda(2/3T)" = mức RODA_2_3 (hệ số 2/3 + phụ cấp Roda,
// tính như cũ). Áp cho cả Vận tải và Khai thác. Chữ cũ "Roda", "2/3T", "Roda (2/3)" đều đọc thành Roda(2/3T).
// (Bản 2026-12-01 tách Roda / 2/3T bằng giá trị phụ "2/3T" — giá trị đó vẫn có thể còn trong CSDL, giờ bỏ qua.)
/** Lớp ô thân bảng Nhập liệu (VT/KT, chuyến/nhiên liệu) — một chuỗi dùng chung để dòng ghi nhớ so sánh rẻ (2026-12-08). */
export const ENTRY_CELL_CLASS =
  "px-2 py-2 text-center border-r border-gray-100 dark:border-gray-800/60 whitespace-nowrap overflow-hidden text-ellipsis";

export const LOAD_FULL = "Đủ tải";
export const LOAD_RODA = "Roda";
export const LOAD_OTHER = "Khác";
/** Tiêu đề cột mức tải ở form + bảng nhập liệu (2026-12-03: bỏ chữ "Tải trọng"). */
export const LOAD_COLUMN_LABEL = "Roda; Khác";

export const LOAD_STATUS_OPTIONS = [
  { value: LOAD_FULL, label: LOAD_FULL },
  { value: LOAD_RODA, label: LOAD_RODA },
  { value: LOAD_OTHER, label: LOAD_OTHER },
] as const;

// 2026-12-03 (chủ dự án: "khu vực xúc bạn để chọn sẵn cho tôi là CS nhé, người dùng cần thì chọn lại"):
// dòng mới ở form Nhập liệu Vận tải chọn sẵn mã CS (Cao Sơn). Form Chỉnh sửa giữ nguyên khu vực đã lưu.
export const DEFAULT_EXCAVATION_AREA = "CS";

/** Khu vực xúc trống → mã mặc định CS; có giá trị thì giữ nguyên. */
export const withDefaultExcavationArea = (v?: string | null): string => String(v ?? "").trim() || DEFAULT_EXCAVATION_AREA;

/** Dòng Vận tải chưa nhập gì (chỉ có ngày/ca/khu vực xúc chọn sẵn) → bỏ qua khi lưu. Khu vực xúc KHÔNG tính vì luôn có CS mặc định. */
export const TRANSPORT_ROW_DATA_KEYS = ["vehicleNo", "cargoType", "tripCount", "unloadLocationName", "pickupLocation", "operatorBadgeNo", "excavatorEquipment"] as const;
export const isBlankTransportRow = (r: Record<string, string | undefined>): boolean =>
  TRANSPORT_ROW_DATA_KEYS.every((k) => !(r[k] ?? "").trim());

/** "Người nhập chuyến" dạng "thẻ lương - Tên" (2026-12-03); chuyến cũ chưa ghi → "". */
export const enteredByLabel = (salaryCode?: string | null, fullName?: string | null): string => {
  const code = String(salaryCode ?? "").trim();
  const name = String(fullName ?? "").trim();
  return code && name ? `${code} - ${name}` : code || name;
};

export type LoadLevelTypeCode ="FULL_LOAD" | "RODA_2_3" | "OTHER";

/** Nhãn của mức tải RODA_2_3 — luôn "Roda" (2026-12-28, chủ dự án: "sửa option Roda 2/3 > Roda"; trước đây "Roda(2/3T)") (giá trị phụ cũ "2/3T" nếu còn trong CSDL thì bỏ qua). */
// eslint-disable-next-line @typescript-eslint/no-unused-vars
export const rodaLabel = (_custom?: string | null): string => LOAD_RODA;

/** Lựa chọn/chữ nhập (Roda(2/3T), Roda, 2/3T, chữ cũ "Roda (2/3)") có phải mức tải RODA_2_3 không. "2/3" trần KHÔNG phải. */
export const isRodaStatus = (s?: string | null): boolean => {
  const t = String(s ?? "").replace(/\s+/g, "").toLowerCase();
  return t === "roda" || t === "roda(2/3t)" || t === "roda(2/3)" || t === "2/3t" || t === "roda_2_3";
};

/** Lựa chọn trên form → (loại mức tải, giá trị phụ) gửi lên máy chủ. */
export function loadStatusToLevel(
  status?: string | null,
  note?: string | null,
): { loadLevelType: LoadLevelTypeCode; loadLevelCustomValue: string | null } {
  const s = String(status ?? "").trim();
  if (isRodaStatus(s)) {
    return { loadLevelType: "RODA_2_3", loadLevelCustomValue: null };
  }
  if (s === LOAD_OTHER || s === "OTHER") {
    return { loadLevelType: "OTHER", loadLevelCustomValue: String(note ?? "").trim().replace(/\s+/g, "") || null };
  }
  return { loadLevelType: "FULL_LOAD", loadLevelCustomValue: null };
}

/**
 * 2026-12-03 (chủ dự án: "chỉ chỉnh sửa được chuyến do mình nhập"): đang chọn chuyến của người khác → lý do làm mờ
 * nút Chỉnh sửa / Xóa; undefined = được sửa. Cờ canModify do máy chủ tính (người nhập hoặc ADMIN; chuyến cũ chưa ghi
 * người nhập thì ai cũng sửa được).
 */
export function lockedReasonFor(
  rows: { id?: string; canModify?: boolean; enteredBy?: string }[],
  selectedIds: Set<string>,
): string | undefined {
  if (selectedIds.size === 0) return undefined;
  const others = rows.filter((r) => r.id && selectedIds.has(String(r.id)) && r.canModify === false);
  if (others.length === 0) return undefined;
  const names = Array.from(new Set(others.map((r) => r.enteredBy).filter(Boolean)));
  return `Đang chọn chuyến của ${names.length ? names.join(", ") : "người khác"} — chỉ người nhập chuyến được sửa/xoá.`;
}

/**
 * Cột Vận tải ẩn sẵn (ít khi nhập) ở form Tạo mới VÀ bảng danh sách — người dùng bật lại ở nút ẩn/hiện cột (2026-12-03,
 * chủ dự án: "sẽ tạm ẩn những cột này…", "ẩn cột Roda nhé, để mặc định là Đủ tải, ẩn cột ngày mưa/ xe bổ túc, cần thì
 * user tick hiện", "bên ngoài bảng cũng thế, cần thì user sẽ bật lên").
 */
export const TRANSPORT_DEFAULT_HIDDEN = [
  "weighedWeightTon", "provisionalModel", "provisionalDensity", "deductionAmount",
  "loadStatus", "isTraineeVehicle", "isRainyDay",
];

/**
 * Cột nhận giá trị khi DÁN nhiều ô từ Excel vào form Vận tải, bắt đầu từ cột thứ {@code startIdx} của bảng (cột đang hiện).
 * 2026-12-03 (chủ dự án: "khi tôi copy vào thì luôn không nhận số thẻ lương" — ảnh Excel thật: … Số chuyến, ca xe, NL tồn,
 * NL tồn, Gado lĩnh, Số thẻ, Tên) + "bạn tự động đẩy cột copy vào những cột được nhập liệu nhé": Excel KHÔNG có cột "NL sử
 * dụng" (máy tự tính) nên trước đây Số thẻ rơi vào ô đó và bị bỏ. Nay MỌI cột tự động (key "auto_…": NL sử dụng, Nhân viên,
 * Đơn vị…) KHÔNG chiếm chỗ — giá trị dán chỉ đổ lần lượt vào các cột NHẬP LIỆU đang hiện; thừa cột (vd Tên sau Số thẻ) thì bỏ.
 */
export function pasteColumnsFrom<T extends { key: string; kind?: string }>(cols: T[], startIdx: number): T[] {
  return cols.slice(Math.max(0, startIdx)).filter((c) => c.kind !== "auto" && !c.key.startsWith("auto_"));
}

/**
 * Ô dán có ghi đè ô của bảng không. Ô trống thường bỏ qua (giữ số đang có), riêng cột Roda(2/3T); Khác (kind "load") ô trống
 * = Đủ tải (2026-12-23, chủ dự án: "nếu user paste vào, để trống thì cũng nhận là đủ tải hoặc d, còn nếu ghi là r hoặc Roda thì
 * nhận là Roda" — trước đây dán ô trống vào dòng đang Roda thì vẫn để Roda).
 */
export const pasteCellApplies = (kind: string | undefined, value: string): boolean => value !== "" || kind === "load";

/**
 * Thứ tự bảng xem chuyến (2026-12-04, chủ dự án: "nhập liệu thứ tự như thế này thì ở bảng view giữ nguyên như thế" → "Ngày mới
 * trước, trong ngày theo thứ tự nhập"): ngày giảm dần; cùng ngày theo mã chuyến tăng dần (= thứ tự lưu = thứ tự dòng lúc nhập).
 */
export function sortTripsDayDescEntryAsc<T extends { year?: number; month?: number; day?: number; tripId?: number | string }>(rows: T[]): T[] {
  const dayKey = (r: T) => (r.year ?? 0) * 10000 + (r.month ?? 0) * 100 + (r.day ?? 0);
  return [...rows].sort((a, b) => dayKey(b) - dayKey(a) || (Number(a.tripId) || 0) - (Number(b.tripId) || 0));
}

type DayShiftRow = { year?: number; month?: number; day?: number; shift?: string | number; tripId?: number | string };
const dayKeyOf = (r: DayShiftRow) => (r.year ?? 0) * 10000 + (r.month ?? 0) * 100 + (r.day ?? 0);
const shiftKeyOf = (r: DayShiftRow) => {
  const n = parseInt(String(r.shift ?? "").replace(/\D+/g, " ").trim(), 10);
  return Number.isFinite(n) ? n : 99;
};
const entryKeyOf = (r: DayShiftRow) => Number(r.tripId) || 0;

/**
 * Thứ tự "TỪ SỚM ĐẾN MUỘN" (2026-12-05, chủ dự án: "bảng nhiên liệu khi lọc cũng xếp thứ tự lần lượt nhé", "ca 1,2,3", "ngày tháng
 * năm cũng vậy", rồi "cả 2 đều để mới nhất lên nhé, khi lọc thì xếp thứ tự từ sớm đến muộn"): dùng cho bảng chuyến + bảng nhiên
 * liệu KHI ĐANG LỌC — ngày TĂNG dần (năm → tháng → ngày), cùng ngày Ca 1 → 2 → 3, cùng ca theo thứ tự nhập (mã chuyến tăng).
 */
export function sortDayShiftAsc<T extends DayShiftRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => dayKeyOf(a) - dayKeyOf(b) || shiftKeyOf(a) - shiftKeyOf(b) || entryKeyOf(a) - entryKeyOf(b));
}
/** Bảng nhiên liệu chưa lọc: ngày MỚI NHẤT lên trước, cùng ngày Ca 1 → 2 → 3, cùng ca theo thứ tự nhập. */
export function sortFuelDayDescShiftAsc<T extends DayShiftRow>(rows: T[]): T[] {
  return [...rows].sort((a, b) => dayKeyOf(b) - dayKeyOf(a) || shiftKeyOf(a) - shiftKeyOf(b) || entryKeyOf(a) - entryKeyOf(b));
}
