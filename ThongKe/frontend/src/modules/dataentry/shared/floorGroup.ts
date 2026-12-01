/**
 * "Nhóm tầng nhận tải" — CÙNG công thức với máy chủ (`ReceivingFloorGroupCalculator.java`, cột AK của bảng tính):
 *   khu vực thuộc nhóm KC và tầng < -195 → -200;
 *   tầng < 0 → (-1 + TRUNC((tầng + 1) / 15)) × 15;
 *   còn lại → TRUNC(tầng / 15) × 15.
 * Nhóm khu vực lấy theo `areaGroup` (CS/KC); chưa khai thì suy từ mã (mã "CS" → CS, còn lại KC); không chọn khu vực thì coi là KC (như máy chủ).
 * Nếu đổi công thức ở backend thì PHẢI đổi cả ở đây (và test `floorGroup.test.ts`).
 * Trả chuỗi rỗng khi Tầng nhận tải chưa phải số nguyên.
 */
export function receivingFloorGroup(bench: string, area?: { areaGroup?: string | null; code?: string | null } | null): string {
  const t = bench.trim();
  if (!/^-?\d+$/.test(t)) return "";
  const f = Number(t);
  const declared = (area?.areaGroup ?? "").trim().toUpperCase();
  const group = declared === "CS" || declared === "KC" ? declared : area && (area.code ?? "").trim().toUpperCase() === "CS" ? "CS" : "KC";
  if (group === "KC" && f < -195) return "-200";
  return String(f < 0 ? (-1 + Math.trunc((f + 1) / 15)) * 15 : Math.trunc(f / 15) * 15);
}
