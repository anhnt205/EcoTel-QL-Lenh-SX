import { useQuery, useQueryClient } from "@tanstack/react-query";
import api from "@/config/api.config";
import { fetchAllPages } from "@/lib/fetchAllPages";
import { transportApi } from "./transportChannel.ts";

/**
 * TRÙNG CHUYẾN ĐÃ BÁO → CẬP NHẬT BẢN MỚI NHẤT (2026-12-08, chủ dự án: "số liệu thay đổi liên tục nên cho phép người dùng update
 * số liệu liên tục, bạn check thông tin trùng hay gì đó thì update bản mới nhất"; "nếu trùng với chuyến đã duyệt thì bạn update số
 * liệu nhé"). Dòng MỚI trong form Nhập liệu trùng một chuyến đã lưu → lưu = SỬA chuyến đó bằng số liệu của dòng (không tạo chuyến thứ
 * hai, tránh đếm sản lượng hai lần). Chuyến đã khớp Đối chiếu thì máy chủ mở lại cặp để so lại (như "sửa 1 chuyến"). Khoá sửa khi
 * chốt sổ là tính năng làm sau.
 *
 * "Trùng" = cùng các trường NHẬN DIỆN chuyến (theo MÃ danh mục) — KHÔNG gồm các số liệu hay đổi (Số chuyến, tải, KL, trừ vơi...):
 *  - Khai thác: Ngày · Ca · Máy xúc · Tầng xúc · Số xe · Chủng loại hàng · Nơi nhận tải
 *  - Vận tải:   Ngày · Ca · Số xe · Máy xúc · Nơi nhận tải · Nơi dỡ tải · Chủng loại hàng
 * Khi SỬA phiếu, các chuyến của chính phiếu/chuyến đang sửa không tính.
 */

/** Tầng so theo SỐ ("+310" = "310") — giống ExcavationReportService.floorKey phía máy chủ. */
export function floorNorm(v: string | null | undefined): string {
  const s = (v ?? "").trim();
  const m = /[-+]?\d+(?:[.,]\d+)?/.exec(s);
  if (!m) return s.toLowerCase();
  return String(Number(m[0].replace(",", ".")));
}

const idPart = (v: unknown) => (v == null || v === "" ? "-" : String(v));

export function miningTripKey(x: {
  reportDate: string;
  shiftId: unknown;
  excavatorDeviceId: unknown;
  excavationFloor?: string | null;
  vehicleId: unknown;
  cargoTypeId: unknown;
  receivingPointId?: unknown;
}): string {
  return ["KT", x.reportDate, idPart(x.shiftId), idPart(x.excavatorDeviceId), floorNorm(x.excavationFloor), idPart(x.vehicleId), idPart(x.cargoTypeId), idPart(x.receivingPointId)].join("|");
}

export function transportTripKey(x: {
  reportDate: string;
  shiftId: unknown;
  vehicleId: unknown;
  excavatorDeviceId?: unknown;
  loadingPointId?: unknown;
  unloadingPointId?: unknown;
  cargoTypeId: unknown;
}): string {
  return ["VT", x.reportDate, idPart(x.shiftId), idPart(x.vehicleId), idPart(x.excavatorDeviceId), idPart(x.loadingPointId), idPart(x.unloadingPointId), idPart(x.cargoTypeId)].join("|");
}

export interface SavedTrip {
  tripId: number;
  reportId: number;
}
export type SavedTripIndex = Map<string, SavedTrip[]>;

type Kind = "mining" | "transport";
const SAVED_TRIP_INDEX_KEY = "saved-trip-index";

/* eslint-disable @typescript-eslint/no-explicit-any */
export function indexSavedTrips(kind: Kind, reports: any[]): SavedTripIndex {
  const idx: SavedTripIndex = new Map();
  for (const rep of reports ?? []) {
    for (const t of rep?.trips ?? []) {
      const key =
        kind === "mining"
          ? miningTripKey({ reportDate: rep.reportDate, shiftId: rep.shiftId, excavatorDeviceId: rep.excavatorDeviceId, excavationFloor: rep.excavationFloor, vehicleId: t.vehicleId, cargoTypeId: t.cargoTypeId, receivingPointId: t.receivingPointId })
          : transportTripKey({ reportDate: rep.reportDate, shiftId: rep.shiftId, vehicleId: rep.vehicleId, excavatorDeviceId: t.excavatorDeviceId, loadingPointId: t.loadingPointId, unloadingPointId: t.unloadingPointId, cargoTypeId: t.cargoTypeId });
      idx.set(key, [...(idx.get(key) ?? []), { tripId: Number(t.id), reportId: Number(rep.id) }]);
    }
  }
  for (const list of idx.values()) list.sort((a, b) => a.tripId - b.tripId); // nhập trước nhận dòng trùng trước
  return idx;
}

/**
 * Chia các ngày đang nhập thành từng khoảng ≤ 93 ngày (2026-12-09): máy chủ từ chối khoảng dài hơn, trước đây lỗi đó bị coi là
 * "chưa có chuyến nào" nên dòng trùng được lưu thành chuyến thứ hai.
 */
export function dateWindows(dates: string[], maxDays = 93): [string, string][] {
  const sorted = [...new Set(dates.filter(Boolean))].sort();
  const out: [string, string][] = [];
  for (const d of sorted) {
    const last = out[out.length - 1];
    if (last && (Date.parse(d) - Date.parse(last[0])) / 86_400_000 < maxDays) last[1] = d;
    else out.push([d, d]);
  }
  return out;
}

/** Các chuyến đã lưu quanh các ngày của những dòng đang nhập (tải lại khi ngày đổi; lỗi mạng = coi như chưa có). */
export function useSavedTripIndex(kind: Kind, dates: string[], enabled: boolean): { index: SavedTripIndex; refresh: () => void } {
  const qc = useQueryClient();
  const windows = dateWindows(dates);
  const path = kind === "mining" ? "/excavation-reports" : transportApi();
  const { data } = useQuery({
    queryKey: [SAVED_TRIP_INDEX_KEY, kind, windows, path],
    enabled: enabled && windows.length > 0,
    staleTime: 20_000,
    queryFn: async () => {
      const reports: any[] = [];
      for (const [fromDate, toDate] of windows) {
        const found = await fetchAllPages<any>(async (page, size) => {
          const r = await api.get(path, { params: { fromDate, toDate, page, size } });
          return r.data?.data;
        });
        reports.push(...found.content);
      }
      return indexSavedTrips(kind, reports);
    },
  });
  return { index: data ?? EMPTY, refresh: () => void qc.invalidateQueries({ queryKey: [SAVED_TRIP_INDEX_KEY, kind] }) };
}
/* eslint-enable @typescript-eslint/no-explicit-any */
const EMPTY: SavedTripIndex = new Map();

/**
 * Dòng MỚI (không thuộc phiếu đang sửa) trùng chuyến đã lưu → id chuyến sẽ được CẬP NHẬT. Mỗi chuyến đã lưu nhận MỘT dòng theo thứ tự
 * (dòng trùng thứ k → chuyến trùng thứ k); dòng trùng dư ra (nhiều hơn số chuyến đã lưu) thì lưu thành chuyến mới như thường.
 * `own` = chuyến thuộc chính phiếu/chuyến đang sửa (không tính).
 */
export function planDuplicates(
  items: { id: string; key: string | null; isNew: boolean }[],
  index: SavedTripIndex,
  own: (t: SavedTrip) => boolean,
): Map<string, number> {
  const plan = new Map<string, number>();
  const claimed = new Set<number>();
  for (const it of items) {
    if (!it.key || !it.isNew) continue;
    const target = (index.get(it.key) ?? []).find((t) => !own(t) && !claimed.has(t.tripId));
    if (!target) continue;
    claimed.add(target.tripId);
    plan.set(it.id, target.tripId);
  }
  return plan;
}

export const updatedNote = (k: number) => (k > 0 ? ` ${k} dòng trùng chuyến đã báo → đã cập nhật số liệu mới vào chuyến đó.` : "");
