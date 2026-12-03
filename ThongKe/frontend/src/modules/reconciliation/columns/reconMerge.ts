import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * "GỘP CHUYẾN" ở Đối chiếu Phương án 1 (2026-12-04, chủ dự án: "nên cho nút tick gộp chuyến, ví dụ như bên vận tải báo rời 9
 * chuyến, còn khai thác báo tổng 9 chuyến, cho nút tick gộp nhé"). Mỗi bên cộng dồn số chuyến các dòng CÙNG
 *   Ngày + Ca + Số xe + Máy xúc + Loại hàng + Roda + Nơi nhận tải + Tầng nhận tải
 * (Nơi dỡ tải / Tầng dỡ tải KHÔNG xét — Vận tải hay tách dòng theo nơi dỡ, Khai thác báo một dòng tổng), rồi đặt hai bên cạnh
 * nhau theo đúng khoá đó. Khớp khi cả hai bên có và tổng số chuyến bằng nhau. Dòng gộp chỉ để xem (không sửa).
 */

type Bk = {
  excavationAreaName?: string;
  excavatorName?: string;
  unloadingPointName?: string;
  unloadingFloor?: string;
  matched?: boolean;
  merged?: boolean;
  mergedRows?: number;
  pairingAmbiguous?: boolean;
  [k: string]: unknown;
};

const s = (v: unknown) => (v == null ? "" : String(v).trim());
/** Tầng so theo SỐ: "+310" = "310". */
export const normFloor = (v: unknown): string => {
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(s(v));
  return m ? String(Number(m[0].replace(",", "."))) : s(v).toLowerCase();
};
const bk = (it: ReconciliationItem): Bk => (it.backendRow ?? {}) as Bk;
const baseKey = (it: ReconciliationItem) =>
  [it.commonKey.year, it.commonKey.month, it.commonKey.day, it.commonKey.shift, it.commonKey.vehicleNo, bk(it).excavatorName ?? ""].join("|");
const vtKey = (it: ReconciliationItem) => {
  const t = it.transportRecord!;
  return [baseKey(it), s(t.cargoType).toLowerCase(), s(t.loadStatus).toLowerCase(), s(t.receivingPointName).toLowerCase(), normFloor(t.receivingFloor)].join("¦");
};
const ktKey = (it: ReconciliationItem) => {
  const m = it.miningRecord!;
  return [baseKey(it), s(m.material).toLowerCase(), s(m.loadStatus).toLowerCase(), s(m.receivingPointName).toLowerCase(), normFloor(m.receivingFloor)].join("¦");
};
const distinctJoin = (vals: unknown[]) => Array.from(new Set(vals.map(s).filter(Boolean))).join(", ");

export function mergeReconItems(items: ReconciliationItem[]): ReconciliationItem[] {
  const groups = new Map<string, { vt: ReconciliationItem[]; kt: ReconciliationItem[] }>();
  const get = (k: string) => {
    let g = groups.get(k);
    if (!g) groups.set(k, (g = { vt: [], kt: [] }));
    return g;
  };
  for (const it of items) {
    if (it.transportRecord) get(vtKey(it)).vt.push(it);
    if (it.miningRecord) get(ktKey(it)).kt.push(it);
  }
  const out: ReconciliationItem[] = [];
  for (const [key, g] of groups) {
    const first = g.vt[0] ?? g.kt[0];
    const vtSum = g.vt.reduce((n, x) => n + (Number(x.transportRecord?.tripCount) || 0), 0);
    const ktSum = g.kt.reduce((n, x) => n + (Number(x.miningRecord?.tripCount) || 0), 0);
    const both = g.vt.length > 0 && g.kt.length > 0;
    const all = [...g.vt, ...g.kt];
    const allApproved = all.every((x) => x.reconciliationStatus === "APPROVED");
    out.push({
      ...first,
      id: `merged:${key}`,
      commonKey: { ...first.commonKey, tripCount: vtSum || ktSum },
      transportRecord: g.vt.length ? { ...g.vt[0].transportRecord!, tripCount: vtSum } : undefined,
      miningRecord: g.kt.length ? { ...g.kt[0].miningRecord!, tripCount: ktSum } : undefined,
      status: both ? "BOTH" : g.vt.length ? "TRANSPORT_ONLY" : "MINING_ONLY",
      reconciliationStatus: allApproved ? "APPROVED" : "PENDING",
      requestNote: undefined,
      backendRow: {
        ...bk(first),
        unloadingPointName: distinctJoin((g.vt.length ? g.vt : g.kt).map((x) => bk(x).unloadingPointName)),
        unloadingFloor: distinctJoin(g.vt.map((x) => bk(x).unloadingFloor)),
        matched: both && vtSum === ktSum,
        merged: true,
        mergedRows: all.length,
        pairingAmbiguous: false,
        transportReportTripId: undefined,
        excavationReportTripId: undefined,
        transportHistoryAvailable: false,
        excavationHistoryAvailable: false,
      },
    } as ReconciliationItem);
  }
  return out;
}
