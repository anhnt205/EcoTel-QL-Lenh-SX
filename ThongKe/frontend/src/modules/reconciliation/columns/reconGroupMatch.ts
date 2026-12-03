import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * KHỚP TỔNG NHÓM ở Đối chiếu (2026-12-04, chủ dự án gửi ảnh xe 96 / P12: Vận tải 2 + 4 + 3, Khai thác 9 — "chuyến này thì
 * sẽ được tick là duyệt này, vì tổng chuyến và các trường khác trùng nhau"; chọn "Hiện tick khớp, người tự duyệt").
 * Nhóm = các dòng CHƯA DUYỆT cùng Ngày + Ca + Số xe + Máy xúc. Nhóm khớp khi có cả hai bên, TỔNG số chuyến hai bên bằng
 * nhau và Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải (so theo số) giống nhau ở mọi chuyến hai bên. Chỉ để HIỂN THỊ tick
 * gợi ý — người dùng vẫn tự tick các dòng rồi bấm Duyệt.
 */
const s = (v: unknown) => (v == null ? "" : String(v).trim().toLowerCase());
const floor = (v: unknown) => {
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(s(v));
  return m ? String(Number(m[0].replace(",", "."))) : s(v);
};
const groupKey = (it: ReconciliationItem) =>
  [it.commonKey.year, it.commonKey.month, it.commonKey.day, it.commonKey.shift, it.commonKey.vehicleNo,
    (it.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? ""].join("|");

/** id các dòng thuộc nhóm khớp tổng. */
export function groupMatchedIds(items: ReconciliationItem[]): Set<string> {
  const groups = new Map<string, ReconciliationItem[]>();
  for (const it of items) {
    if (it.reconciliationStatus === "APPROVED") continue;
    const k = groupKey(it);
    if (!groups.has(k)) groups.set(k, []);
    groups.get(k)!.push(it);
  }
  const out = new Set<string>();
  for (const rows of groups.values()) {
    const vt = rows.filter((r) => r.transportRecord).map((r) => r.transportRecord!);
    const kt = rows.filter((r) => r.miningRecord).map((r) => r.miningRecord!);
    if (!vt.length || !kt.length) continue;
    const sig = (cargo: unknown, load: unknown, point: unknown, fl: unknown) => [s(cargo), s(load), s(point), floor(fl)].join("¦");
    const sigs = new Set([
      ...vt.map((t) => sig(t.cargoType, t.loadStatus, t.receivingPointName, t.receivingFloor)),
      ...kt.map((m) => sig(m.material, m.loadStatus, m.receivingPointName, m.receivingFloor)),
    ]);
    if (sigs.size !== 1) continue;
    const sum = (xs: { tripCount?: number | null }[]) => xs.reduce((n, x) => n + (Number(x.tripCount) || 0), 0);
    if (sum(vt) !== sum(kt)) continue;
    rows.forEach((r) => out.add(r.id));
  }
  return out;
}
