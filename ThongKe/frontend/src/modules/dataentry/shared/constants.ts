// 2026-12-01 (chủ dự án: "Tải trọng ở nhập liệu vận tải > Roda; 2/3T; Khác" — giữ Đủ tải, áp cho cả Vận tải và Khai thác,
// "chỉ đổi tên, tính như cũ"): Roda và 2/3T đều là mức tải RODA_2_3 (hệ số 2/3 + phụ cấp Roda) — 2/3T chỉ khác NHÃN,
// lưu bằng loadLevelCustomValue = "2/3T" để mở lại vẫn thấy đúng lựa chọn. "Roda (2/3)" cũ đọc thành "Roda".
export const LOAD_FULL = "Đủ tải";
export const LOAD_RODA = "Roda";
export const LOAD_23T = "2/3T";
export const LOAD_OTHER = "Khác";

export const LOAD_STATUS_OPTIONS = [
  { value: LOAD_FULL, label: LOAD_FULL },
  { value: LOAD_RODA, label: LOAD_RODA },
  { value: LOAD_23T, label: LOAD_23T },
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

export type LoadLevelTypeCode ="FULL_LOAD" | "RODA_2_3" | "OTHER";

/** Nhãn của mức tải RODA_2_3: "2/3T" nếu đánh dấu, còn lại "Roda". */
export const rodaLabel = (custom?: string | null): string =>
  String(custom ?? "").trim().toUpperCase() === LOAD_23T.toUpperCase() ? LOAD_23T : LOAD_RODA;

/** Lựa chọn trên form (Roda / 2/3T, kể cả chữ cũ "Roda (2/3)") có phải mức tải RODA_2_3 không. */
export const isRodaStatus = (s?: string | null): boolean => {
  const t = String(s ?? "").trim().toLowerCase();
  return t === "roda" || t === "roda (2/3)" || t === "2/3t" || t === "roda_2_3";
};

/** Lựa chọn trên form → (loại mức tải, giá trị phụ) gửi lên máy chủ. */
export function loadStatusToLevel(
  status?: string | null,
  note?: string | null,
): { loadLevelType: LoadLevelTypeCode; loadLevelCustomValue: string | null } {
  const s = String(status ?? "").trim();
  if (isRodaStatus(s)) {
    return { loadLevelType: "RODA_2_3", loadLevelCustomValue: s.toLowerCase() === "2/3t" ? LOAD_23T : null };
  }
  if (s === LOAD_OTHER || s === "OTHER") {
    return { loadLevelType: "OTHER", loadLevelCustomValue: String(note ?? "").trim().replace(/\s+/g, "") || null };
  }
  return { loadLevelType: "FULL_LOAD", loadLevelCustomValue: null };
}
