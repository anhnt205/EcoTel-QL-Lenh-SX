/** Một bản ghi Mô hình đã lưu — mirror `ModelPeriodResponse` phía backend. */
export interface ModelPeriodResponse {
  id: number;
  cargoTypeId: number;
  cargoTypeCode: string;
  cargoTypeName: string;
  /** Null = áp cho mọi khu vực xúc (`excavationAreaName` khi đó là "Tất cả khu vực"). */
  excavationAreaId?: number | null;
  excavationAreaName?: string;
  effectiveFrom: string;
  effectiveTo: string;
  note: string | null;
  /** Loại giá trị (2026-12-03, gộp Hệ số tách bùn vào Mô hình): MO_HINH (mặc định) hoặc BUN_KR — Bùn khối rời. */
  valueKind?: string | null;
  /** Khoá = mã chủng loại xe (không đuôi .CS/.KC từ 2026-11-26; khu vực xúc là trường riêng) -> giá trị (m3/chuyến). */
  values: Record<string, number>;
}
