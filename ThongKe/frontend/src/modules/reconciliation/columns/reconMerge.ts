import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";

/**
 * GỘP CHUYẾN ở Đối chiếu Phương án 1 — NGƯỜI DÙNG TỰ GỘP (2026-12-04, chủ dự án: "nên cho nút tick gộp chuyến, ví dụ như
 * bên vận tải báo rời 9 chuyến, còn khai thác báo tổng 9 chuyến"; "chỉ cho phép gộp chuyến với các dòng có tổng chuyến bằng
 * nhau, các trường khác cũng phải để khớp hoặc mở ra cho user phải nhập khớp, ví dụ 1 bên 2 3 1 bên là 5"; "người dùng tự
 * gộp chuyến chứ không được gộp tự động").
 *   - Người dùng tick chọn các dòng → nút "Gộp chuyến" → {@link mergeProblem} kiểm trước (máy chủ kiểm lại): cùng Ngày + Ca
 *     + Số xe + Máy xúc, 4 ô (Loại hàng, Roda, Nơi nhận tải, Tầng nhận tải) giống nhau ở MỌI chuyến hai bên, tổng số chuyến
 *     hai bên bằng nhau. Chưa khớp → báo lý do, các dòng vẫn mở để sửa cho khớp.
 *   - Gộp xong máy chủ ghi mã nhóm (`backendRow.mergeGroup`) + duyệt cả nhóm; {@link groupMergedItems} hiện MỘT dòng/nhóm.
 */

type Bk = {
  excavatorName?: string;
  unloadingPointName?: string;
  unloadingFloor?: string;
  matched?: boolean;
  merged?: boolean;
  mergedRows?: number;
  mergeGroup?: string | null;
  transportReportTripId?: number;
  excavationReportTripId?: number;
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
const distinctJoin = (vals: unknown[]) => Array.from(new Set(vals.map(s).filter(Boolean))).join(", ");

type Side = { cargo: string; load: string; point: string; floor: string; trips: number; id?: number };
const vtSide = (it: ReconciliationItem): Side | null =>
  it.transportRecord
    ? {
        cargo: s(it.transportRecord.cargoType).toLowerCase(),
        load: s(it.transportRecord.loadStatus).toLowerCase(),
        point: s(it.transportRecord.receivingPointName).toLowerCase(),
        floor: normFloor(it.transportRecord.receivingFloor),
        trips: Number(it.transportRecord.tripCount) || 0,
        id: bk(it).transportReportTripId,
      }
    : null;
const ktSide = (it: ReconciliationItem): Side | null =>
  it.miningRecord
    ? {
        cargo: s(it.miningRecord.material).toLowerCase(),
        load: s(it.miningRecord.loadStatus).toLowerCase(),
        point: s(it.miningRecord.receivingPointName).toLowerCase(),
        floor: normFloor(it.miningRecord.receivingFloor),
        trips: Number(it.miningRecord.tripCount) || 0,
        id: bk(it).excavationReportTripId,
      }
    : null;

/** Lý do KHÔNG gộp được các dòng đã chọn (null = gộp được) + id chuyến hai bên để gửi máy chủ. */
export function mergeProblem(items: ReconciliationItem[]): {
  problem: string | null;
  transportTripIds: number[];
  excavationTripIds: number[];
} {
  const vts = items.map(vtSide).filter((x): x is Side => x != null && x.id != null);
  const kts = items.map(ktSide).filter((x): x is Side => x != null && x.id != null);
  const out = {
    transportTripIds: Array.from(new Set(vts.map((x) => x.id!))),
    excavationTripIds: Array.from(new Set(kts.map((x) => x.id!))),
  };
  const fail = (problem: string) => ({ problem, ...out });
  if (items.some((it) => bk(it).merged || bk(it).mergeGroup)) return fail("Có dòng đã gộp — bỏ gộp dòng đó trước.");
  if (!vts.length || !kts.length) return fail("Cần chọn dòng có số liệu của CẢ HAI bên (Vận tải và Khai thác) để gộp.");
  if (new Set(items.map(baseKey)).size > 1) return fail("Chỉ gộp được các dòng cùng Ngày, Ca, Số xe và Máy xúc.");
  const all = [...vts, ...kts];
  const diff = (k: keyof Side, label: string) => (new Set(all.map((x) => x[k])).size > 1 ? label : null);
  const bad = [diff("cargo", "Loại hàng"), diff("load", "Roda"), diff("point", "Nơi nhận tải"), diff("floor", "Tầng nhận tải")].filter(Boolean);
  if (bad.length) return fail(`Các ô chưa khớp: ${bad.join(", ")} — sửa cho khớp rồi gộp lại.`);
  const vt = vts.reduce((n, x) => n + x.trips, 0);
  const kt = kts.reduce((n, x) => n + x.trips, 0);
  if (vt !== kt) return fail(`Tổng số chuyến chưa bằng nhau: Vận tải ${vt}, Khai thác ${kt}.`);
  return { problem: null, ...out };
}

/** Các dòng cùng nhóm gộp (máy chủ trả `mergeGroup`) → MỘT dòng hiển thị, đặt ở vị trí dòng đầu tiên của nhóm. */
export function groupMergedItems(items: ReconciliationItem[]): ReconciliationItem[] {
  const groups = new Map<string, ReconciliationItem[]>();
  for (const it of items) {
    const g = bk(it).mergeGroup;
    if (!g) continue;
    if (!groups.has(g)) groups.set(g, []);
    groups.get(g)!.push(it);
  }
  if (!groups.size) return items;
  const out: ReconciliationItem[] = [];
  const emitted = new Set<string>();
  for (const it of items) {
    const g = bk(it).mergeGroup;
    if (!g) {
      out.push(it);
      continue;
    }
    if (emitted.has(g)) continue;
    emitted.add(g);
    const rows = groups.get(g)!;
    const vt = rows.filter((x) => x.transportRecord);
    const kt = rows.filter((x) => x.miningRecord);
    const vtSum = vt.reduce((n, x) => n + (Number(x.transportRecord?.tripCount) || 0), 0);
    const ktSum = kt.reduce((n, x) => n + (Number(x.miningRecord?.tripCount) || 0), 0);
    const first = vt[0] ?? rows[0];
    out.push({
      ...first,
      id: `merged:${g}`,
      commonKey: { ...first.commonKey, tripCount: vtSum || ktSum },
      transportRecord: vt.length ? { ...vt[0].transportRecord!, tripCount: vtSum } : undefined,
      miningRecord: kt.length ? { ...kt[0].miningRecord!, tripCount: ktSum } : undefined,
      status: vt.length && kt.length ? "BOTH" : vt.length ? "TRANSPORT_ONLY" : "MINING_ONLY",
      reconciliationStatus: "APPROVED",
      requestNote: undefined,
      backendRow: {
        ...bk(first),
        unloadingPointName: distinctJoin(vt.map((x) => bk(x).unloadingPointName)),
        unloadingFloor: distinctJoin(vt.map((x) => bk(x).unloadingFloor)),
        matched: true,
        merged: true,
        mergeGroup: g,
        mergedVt: vt.length,
        mergedKt: kt.length,
        mergedRows: vt.length + kt.length,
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
