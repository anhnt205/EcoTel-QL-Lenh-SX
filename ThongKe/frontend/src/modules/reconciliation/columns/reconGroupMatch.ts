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

/** Khoá gom đủ trường (Loại hàng + Roda + Nơi nhận + Tầng) của từng phía trên dòng. */
export const vtKey = (it: ReconciliationItem) => `${groupKey(it)}#${vtSig(it)}`;
export const ktKey = (it: ReconciliationItem) => `${groupKey(it)}#${ktSig(it)}`;
/** Khoá gom CHỈ theo Loại hàng — dùng để biết tổng Số chuyến đã khớp chưa. */
export const vtCargoKey = (it: ReconciliationItem) => `${groupKey(it)}#${s(it.transportRecord!.cargoType)}`;
export const ktCargoKey = (it: ReconciliationItem) => `${groupKey(it)}#${s(it.miningRecord!.material)}`;

/** Khoá nào có cả hai bên và tổng Số chuyến bằng nhau. */
export function balancedKeys(
  items: ReconciliationItem[],
  vtOf: (it: ReconciliationItem) => string,
  ktOf: (it: ReconciliationItem) => string,
): (key: string) => boolean {
  const subs = new Map<string, { vt: number; kt: number; hasVt: boolean; hasKt: boolean }>();
  const sub = (k: string) => {
    let x = subs.get(k);
    if (!x) subs.set(k, (x = { vt: 0, kt: 0, hasVt: false, hasKt: false }));
    return x;
  };
  // 2026-12-23: tính CẢ dòng đã duyệt cũ (đã bỏ logic duyệt — dữ liệu cũ phần lớn mang cờ APPROVED nên nhóm 13 + 1 = 14 vẫn phải tick)
  const open = items;
  for (const it of open) {
    if (it.transportRecord) {
      const x = sub(vtOf(it));
      x.vt += Number(it.transportRecord.tripCount) || 0;
      x.hasVt = true;
    }
    if (it.miningRecord) {
      const x = sub(ktOf(it));
      x.kt += Number(it.miningRecord.tripCount) || 0;
      x.hasKt = true;
    }
  }
  return (k: string) => {
    const x = subs.get(k);
    return !!x && x.hasVt && x.hasKt && x.vt === x.kt;
  };
}

/** id các dòng mà mọi số liệu trên dòng thuộc loại hàng khớp tổng. */
export function groupMatchedIds(items: ReconciliationItem[]): Set<string> {
  const ok = balancedKeys(items, vtKey, ktKey);
  const out = new Set<string>();
  for (const it of items) {
    if (!it.transportRecord && !it.miningRecord) continue;
    if (it.transportRecord && !ok(vtKey(it))) continue;
    if (it.miningRecord && !ok(ktKey(it))) continue;
    out.add(it.id);
  }
  return out;
}

/**
 * Các dòng ĐANG TICK có duyệt được không (2026-12-04, chủ dự án: "hiện nút duyệt lên (để dạng disable), khi nào tổng chuyến
 * vận tải = khai thác thì mới duyệt được (các thông tin khác cũng phải khớp nhau)"). Gom các dòng tick theo nhóm + loại hàng
 * (kèm Roda, Nơi nhận tải, Tầng nhận tải); MỖI loại hàng phải có cả hai bên và tổng số chuyến bằng nhau. null = duyệt được,
 * còn lại là lý do (hiện ở nút Duyệt).
 */
export function approveProblem(selected: ReconciliationItem[]): string | null {
  if (!selected.length) return "Tick các dòng cần duyệt";
  if (selected.some((it) => it.reconciliationStatus === "APPROVED")) return "Có dòng đã duyệt — bỏ tick dòng đó";
  const subs = new Map<string, { label: string; vt: number; kt: number }>();
  const add = (k: string, label: string, side: "vt" | "kt", n: number) => {
    const x = subs.get(k) ?? { label, vt: 0, kt: 0 };
    x[side] += n;
    subs.set(k, x);
  };
  for (const it of selected) {
    const g = groupKey(it);
    const veh = `xe ${it.commonKey.vehicleNo ?? ""}`;
    if (it.transportRecord) add(`${g}#${vtSig(it)}`, `${veh} – ${it.transportRecord.cargoType ?? ""}`, "vt", Number(it.transportRecord.tripCount) || 0);
    if (it.miningRecord) add(`${g}#${ktSig(it)}`, `${veh} – ${it.miningRecord.material ?? ""}`, "kt", Number(it.miningRecord.tripCount) || 0);
  }
  const bad = [...subs.values()].filter((x) => x.vt !== x.kt);
  if (!bad.length) return null;
  return (
    "Chưa khớp: " +
    bad
      .slice(0, 4)
      .map((x) => `${x.label}: Vận tải ${x.vt} ≠ Khai thác ${x.kt}`)
      .join("; ") +
    (bad.length > 4 ? "; …" : "") +
    " (tổng chuyến theo từng loại hàng hai bên phải bằng nhau, Roda / Nơi nhận tải / Tầng nhận tải trùng nhau)"
  );
}

/** Loại hàng của dòng (Vận tải trước, không có thì Khai thác) — để xếp các dòng cùng loại hàng liền nhau. */
export const rowCargo = (it: ReconciliationItem) => String(it.transportRecord?.cargoType || it.miningRecord?.material || "");
