import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * KHỚP TỔNG THEO LOẠI HÀNG ở Đối chiếu (2026-12-04). Chủ dự án gửi ảnh xe 96 / P12 (VT 2 + 4 + 3, KT 9): "chuyến này thì
 * sẽ được tick là duyệt này, vì tổng chuyến và các trường khác trùng nhau" → "Hiện tick khớp, người tự duyệt"; rồi ảnh xe
 * 136 / P11 (VT Bùn trộn 6 + 2, Đất trong PA bùn 6 + 2; KT Bùn trộn 8): "đầu tiên bạn phải gom theo loại hàng trước rồi xem
 * tổng số chuyến theo loại hàng bên vận tải với số chuyến bên khai thác".
 *
 * Trong mỗi nhóm (dòng CHƯA DUYỆT cùng Ngày + Ca + Số xe + Máy xúc), gom từng chuyến của mỗi bên theo LOẠI HÀNG (kèm Roda,
 * Nơi nhận tải, Tầng nhận tải — các trường phải trùng; tầng so theo số). Một loại hàng KHỚP khi có cả hai bên và tổng số
 * chuyến hai bên bằng nhau. Dòng được tick khi MỌI số liệu trên dòng (Vận tải và/hoặc Khai thác) thuộc loại hàng khớp.
 * Chỉ để HIỂN THỊ tick gợi ý — người dùng vẫn tự tick các dòng rồi bấm Duyệt.
 */
const s = (v: unknown) => (v == null ? "" : String(v).trim().toLowerCase());
const floor = (v: unknown) => {
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(s(v));
  return m ? String(Number(m[0].replace(",", "."))) : s(v);
};
const groupKey = (it: ReconciliationItem) =>
  [it.commonKey.year, it.commonKey.month, it.commonKey.day, it.commonKey.shift, it.commonKey.vehicleNo,
    (it.backendRow as { excavatorName?: string } | undefined)?.excavatorName ?? ""].join("|");
const sig = (cargo: unknown, load: unknown, point: unknown, fl: unknown) => [s(cargo), s(load), s(point), floor(fl)].join("¦");
const vtSig = (it: ReconciliationItem) => {
  const t = it.transportRecord!;
  return sig(t.cargoType, t.loadStatus, t.receivingPointName, t.receivingFloor);
};
const ktSig = (it: ReconciliationItem) => {
  const m = it.miningRecord!;
  return sig(m.material, m.loadStatus, m.receivingPointName, m.receivingFloor);
};

/** id các dòng mà mọi số liệu trên dòng thuộc loại hàng khớp tổng. */
export function groupMatchedIds(items: ReconciliationItem[]): Set<string> {
  const subs = new Map<string, { vt: number; kt: number; hasVt: boolean; hasKt: boolean }>();
  const sub = (k: string) => {
    let x = subs.get(k);
    if (!x) subs.set(k, (x = { vt: 0, kt: 0, hasVt: false, hasKt: false }));
    return x;
  };
  const open = items.filter((it) => it.reconciliationStatus !== "APPROVED");
  for (const it of open) {
    const g = groupKey(it);
    if (it.transportRecord) {
      const x = sub(`${g}#${vtSig(it)}`);
      x.vt += Number(it.transportRecord.tripCount) || 0;
      x.hasVt = true;
    }
    if (it.miningRecord) {
      const x = sub(`${g}#${ktSig(it)}`);
      x.kt += Number(it.miningRecord.tripCount) || 0;
      x.hasKt = true;
    }
  }
  const ok = (k: string) => {
    const x = subs.get(k);
    return !!x && x.hasVt && x.hasKt && x.vt === x.kt;
  };
  const out = new Set<string>();
  for (const it of open) {
    if (!it.transportRecord && !it.miningRecord) continue;
    const g = groupKey(it);
    if (it.transportRecord && !ok(`${g}#${vtSig(it)}`)) continue;
    if (it.miningRecord && !ok(`${g}#${ktSig(it)}`)) continue;
    out.add(it.id);
  }
  return out;
}

/** Loại hàng của dòng (Vận tải trước, không có thì Khai thác) — để xếp các dòng cùng loại hàng liền nhau. */
export const rowCargo = (it: ReconciliationItem) => String(it.transportRecord?.cargoType || it.miningRecord?.material || "");
