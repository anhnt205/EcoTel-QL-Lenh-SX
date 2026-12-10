import api from "@/config/api.config";

/**
 * MÔ HÌNH THEO SỐ XE (2026-12-05, chủ dự án: "bảng Mô hình sẽ set theo số xe thay vì chủng loại xe", "tôi sẽ nạp cho bạn bản theo
 * chủng loại xe, xong bạn phân tách theo đầu xe nhé").
 *
 * Khoá giá trị của Mô hình nay là SỐ XE (`Device.code`, đúng "Số xe" ở phiếu). Dữ liệu/ file khai theo CHỦNG LOẠI XE vẫn nhận được:
 * mỗi cột chủng loại xe được TÁCH ra thành một cột cho từng xe thuộc chủng loại đó (cùng giá trị). Cột số xe có sẵn thắng cột chủng loại.
 * Backend tra: cột số xe → (dự phòng) cột chủng loại xe của xe — ModelPeriodService.valueFor.
 */

export interface ModelVehicle {
  code: string;
  /** mã Chủng loại xe của xe ("" = chưa khai) */
  typeCode: string;
}

const listOf = (res: { data?: { data?: { content?: unknown[] } | unknown[] } }): Record<string, unknown>[] => {
  const d = res.data?.data;
  return ((Array.isArray(d) ? d : d?.content) ?? []) as Record<string, unknown>[];
};

const byCode = (a: string, b: string) => a.localeCompare(b, "vi", { numeric: true });

/** Danh sách XE (nhóm XE) + mã chủng loại xe của từng xe; xếp theo số xe. */
export async function loadModelVehicles(): Promise<ModelVehicle[]> {
  const res = await api.get("/devices", { params: { categoryGroup: "XE", size: 3000 } });
  const seen = new Set<string>();
  const out: ModelVehicle[] = [];
  for (const x of listOf(res)) {
    const code = String(x.code ?? "").trim();
    if (!code || seen.has(code.toLowerCase())) continue;
    seen.add(code.toLowerCase());
    out.push({ code, typeCode: String(x.vehicleTypeCode ?? "").trim() });
  }
  return out.sort((a, b) => byCode(a.code, b.code));
}

/**
 * Mã CHỦNG LOẠI XE trong DANH MỤC "Chủng loại xe" (2026-12-10, chủ dự án: "danh mục có đây" — chủng loại đã khai trong danh mục nhưng chưa có xe nào
 * gắn vẫn phải chọn được ở Mô hình, vì Mô hình nay khai theo chủng loại xe).
 */
export async function loadVehicleTypeCodes(): Promise<string[]> {
  const res = await api.get("/vehicle-types", { params: { size: 2000 } });
  return [...new Set(listOf(res).map((x) => String(x.code ?? "").trim()).filter(Boolean))].sort(byCode);
}

/** Gộp danh mục chủng loại xe với chủng loại đang có xe (không trùng, xếp theo mã). */
export function mergeTypeCodes(catalog: string[], vehicles: ModelVehicle[]): string[] {
  const seen = new Map<string, string>();
  [...catalog, ...typeCodesOf(vehicles)].forEach((t) => !seen.has(t.toLowerCase()) && seen.set(t.toLowerCase(), t));
  return [...seen.values()].sort(byCode);
}

/** Mã chủng loại xe (không trùng, xếp theo mã) có ít nhất một xe. */
export function typeCodesOf(vehicles: ModelVehicle[]): string[] {
  return [...new Set(vehicles.map((v) => v.typeCode).filter(Boolean))].sort(byCode);
}

/** Các số xe thuộc một chủng loại xe (không phân biệt hoa thường). */
export function vehiclesOfType(vehicles: ModelVehicle[], typeCode: string): string[] {
  const t = typeCode.trim().toLowerCase();
  return vehicles.filter((v) => v.typeCode.toLowerCase() === t).map((v) => v.code);
}

export type ColumnRef = { kind: "vehicle"; code: string } | { kind: "type"; code: string; vehicles: string[] };

/** Nhận diện tiêu đề/khoá cột: trùng SỐ XE trước, rồi tới mã CHỦNG LOẠI XE (có ≥1 xe); không khớp → null. */
export function resolveColumn(header: string, vehicles: ModelVehicle[]): ColumnRef | null {
  const h = header.trim().toLowerCase();
  if (!h) return null;
  const v = vehicles.find((x) => x.code.toLowerCase() === h);
  if (v) return { kind: "vehicle", code: v.code };
  const list = vehiclesOfType(vehicles, h);
  if (list.length) return { kind: "type", code: vehicles.find((x) => x.typeCode.toLowerCase() === h)!.typeCode, vehicles: list };
  return null;
}

/**
 * Tách các khoá CHỦNG LOẠI XE thành từng SỐ XE. Khoá số xe giữ nguyên và thắng giá trị tách từ chủng loại; khoá không nhận ra (hoặc
 * chủng loại chưa có xe nào) giữ nguyên để không mất dữ liệu.
 */
export function splitValues<T>(values: Record<string, T>, vehicles: ModelVehicle[]): Record<string, T> {
  const out: Record<string, T> = {};
  const direct: [string, T][] = [];
  for (const [k, val] of Object.entries(values)) {
    const ref = resolveColumn(k, vehicles);
    if (ref?.kind === "type") ref.vehicles.forEach((code) => (out[code] = val));
    else if (ref?.kind === "vehicle") direct.push([ref.code, val]);
    else out[k] = val;
  }
  direct.forEach(([code, val]) => (out[code] = val));
  return out;
}

/** Khoá nào đang là CHỦNG LOẠI XE (chưa tách ra số xe) — để nhắc người dùng tách. */
export function typeKeysIn(keys: string[], vehicles: ModelVehicle[]): string[] {
  return keys.filter((k) => resolveColumn(k, vehicles)?.kind === "type");
}
