import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";
import { RECON_FILTER_TEXT } from "./reconFilters";

/**
 * Ô LỆCH của một dòng Đối chiếu (2026-12-19, chủ dự án: "tô vàng đúng ô lệch dữ liệu thôi, không tô cả dòng").
 * "Khớp" ở máy chủ = 5 ô giống nhau (ReconciliationService.fieldsMatch + Số chuyến): Loại hàng, Số chuyến, Roda, Nơi nhận tải,
 * Tầng nhận tải. Hàm này chỉ chỉ ra Ô NÀO trong 5 cặp đang lệch — cùng luật so với máy chủ:
 *  - Roda: so theo LOẠI (Đủ tải / Roda-2/3T là một / Khác kèm giá trị) — Vận tải ghi "Roda", Khai thác ghi "2/3T" vẫn khớp.
 *  - Tầng: so theo SỐ đầu tiên trong chữ ("+310" = 310).
 * Trả tập id cột (cả hai phía của mỗi cặp lệch). Dòng đã khớp / thiếu một bên → rỗng (thiếu một bên là chuyện "thiếu", không phải "lệch").
 */
const norm = (v: string) => v.trim().toLowerCase();

const FLOOR_NUMBER = /[-+]?\d+(?:[.,]\d+)?/;
export function normalizeFloor(v: string | number | null | undefined): string {
  const s = v == null ? "" : String(v).trim();
  if (!s) return "";
  const m = FLOOR_NUMBER.exec(s);
  if (m) return String(Number(m[0].replace(",", ".").replace("+", "")));
  return s.toLowerCase();
}

/** Roda theo loại: "" / "Đủ tải" → full; "Khác" → khac:<ghi chú>; còn lại (Roda, 2/3T…) → roda. */
export function loadKind(loadStatus: string | undefined, note: string | undefined): string {
  const s = norm(loadStatus ?? "");
  if (!s || s === "đủ tải") return "full";
  if (s === "khác") return `khac:${norm(note ?? "")}`;
  return "roda";
}

const PAIRS: ReadonlyArray<{ t: string; m: string; same: (it: ReconciliationItem) => boolean }> = [
  { t: "transCargo", m: "miningCargo", same: (it) => norm(RECON_FILTER_TEXT.transCargo(it)) === norm(RECON_FILTER_TEXT.miningCargo(it)) },
  { t: "transTrips", m: "miningTrips", same: (it) => (it.transportRecord?.tripCount ?? 0) === (it.miningRecord?.tripCount ?? 0) },
  {
    t: "transLoadStatus",
    m: "miningLoadStatus",
    same: (it) =>
      loadKind(it.transportRecord?.loadStatus, (it.transportRecord as { loadStatusNote?: string } | undefined)?.loadStatusNote) ===
      loadKind(it.miningRecord?.loadStatus, (it.miningRecord as { loadStatusNote?: string } | undefined)?.loadStatusNote),
  },
  {
    t: "transReceivingPoint",
    m: "miningReceivingPoint",
    same: (it) => norm(RECON_FILTER_TEXT.transReceivingPoint(it)) === norm(RECON_FILTER_TEXT.miningReceivingPoint(it)),
  },
  {
    t: "transReceivingFloor",
    m: "miningReceivingFloor",
    same: (it) => normalizeFloor(it.transportRecord?.receivingFloor) === normalizeFloor(it.miningRecord?.receivingFloor),
  },
];

const NONE: ReadonlySet<string> = new Set();

export function mismatchedCols(it: ReconciliationItem): ReadonlySet<string> {
  const out = new Set<string>();
  // Nơi nhận tải THIẾU (trống) thì tô vàng đúng ô trống (2026-12-26, chủ dự án: "nơi nhận tải thiếu thì bôi vàng"), kể cả dòng chỉ có một bên
  if (it.transportRecord && !norm(RECON_FILTER_TEXT.transReceivingPoint(it))) out.add("transReceivingPoint");
  if (it.miningRecord && !norm(RECON_FILTER_TEXT.miningReceivingPoint(it))) out.add("miningReceivingPoint");
  if (!it.transportRecord || !it.miningRecord) return out.size ? out : NONE;
  for (const p of PAIRS) {
    if (!p.same(it)) {
      out.add(p.t);
      out.add(p.m);
    }
  }
  return out.size ? out : NONE;
}
