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

export type LoadLevelTypeCode = "FULL_LOAD" | "RODA_2_3" | "OTHER";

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
