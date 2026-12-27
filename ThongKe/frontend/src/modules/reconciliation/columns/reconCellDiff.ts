import type { ReconciliationItem } from "@/modules/dataentry/types/thong-ke";
import { RECON_FILTER_TEXT } from "./reconFilters";
import { balancedKeys, ktCargoKey, ktKey, vtCargoKey, vtKey } from "./reconGroupMatch";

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

/** Nơi nhận tải THIẾU (trống) thì tô vàng đúng ô trống (2026-12-26, chủ dự án: "nơi nhận tải thiếu thì bôi vàng"), kể cả dòng chỉ có một bên. */
function missingPointCols(it: ReconciliationItem): Set<string> {
  const out = new Set<string>();
  if (it.transportRecord && !norm(RECON_FILTER_TEXT.transReceivingPoint(it))) out.add("transReceivingPoint");
  if (it.miningRecord && !norm(RECON_FILTER_TEXT.miningReceivingPoint(it))) out.add("miningReceivingPoint");
  return out;
}

/** Ba ô so ngoài Loại hàng và Số chuyến, giá trị đã chuẩn hoá của từng phía. */
const FIELDS = [
  {
    t: "transLoadStatus",
    m: "miningLoadStatus",
    vt: (it: ReconciliationItem) =>
      loadKind(it.transportRecord?.loadStatus, (it.transportRecord as { loadStatusNote?: string } | undefined)?.loadStatusNote),
    kt: (it: ReconciliationItem) =>
      loadKind(it.miningRecord?.loadStatus, (it.miningRecord as { loadStatusNote?: string } | undefined)?.loadStatusNote),
  },
  {
    t: "transReceivingPoint",
    m: "miningReceivingPoint",
    vt: (it: ReconciliationItem) => norm(RECON_FILTER_TEXT.transReceivingPoint(it)),
    kt: (it: ReconciliationItem) => norm(RECON_FILTER_TEXT.miningReceivingPoint(it)),
  },
  {
    t: "transReceivingFloor",
    m: "miningReceivingFloor",
    vt: (it: ReconciliationItem) => normalizeFloor(it.transportRecord?.receivingFloor),
    kt: (it: ReconciliationItem) => normalizeFloor(it.miningRecord?.receivingFloor),
  },
] as const;

/**
 * Ô lệch của các dòng mà TỔNG Số chuyến theo Loại hàng đã bằng nhau (2026-12-27, chủ dự án: "so số tổng bằng thì không cần
 * bôi vàng, bôi chỗ lệch thôi") — cùng cách với Đối chiếu Vận tải ↔ Sàng tuyển: KHÔNG tô Số chuyến, chỉ tô cột (Roda, Nơi nhận
 * tải, Tầng) mà phần chưa khớp của hai bên ghi khác nhau, trên mọi dòng thuộc phần đó. Dòng không có trong map (tổng còn lệch)
 * dùng {@link mismatchedCols} như cũ. Gọi trên MỌI dòng trước khi lọc cột.
 */
export function balancedDiffCols(items: ReconciliationItem[]): Map<string, ReadonlySet<string>> {
  const exact = balancedKeys(items, vtKey, ktKey);
  const cargo = balancedKeys(items, vtCargoKey, ktCargoKey);
  // giá trị ghi ở phần CHƯA khớp đủ trường, gom theo Loại hàng (cả hai bên)
  const values = new Map<string, Set<string>[]>();
  const collect = (key: string, row: string[]) => {
    let sets = values.get(key);
    if (!sets) values.set(key, (sets = FIELDS.map(() => new Set<string>())));
    row.forEach((v, i) => sets![i].add(v));
  };
  for (const it of items) {
    if (it.transportRecord && !exact(vtKey(it))) collect(vtCargoKey(it), FIELDS.map((f) => f.vt(it)));
    if (it.miningRecord && !exact(ktKey(it))) collect(ktCargoKey(it), FIELDS.map((f) => f.kt(it)));
  }

  const out = new Map<string, ReadonlySet<string>>();
  for (const it of items) {
    const vt = !!it.transportRecord;
    const kt = !!it.miningRecord;
    if ((!vt && !kt) || (vt && !cargo(vtCargoKey(it))) || (kt && !cargo(ktCargoKey(it)))) continue;
    const cols = missingPointCols(it);
    if (vt && kt && norm(RECON_FILTER_TEXT.transCargo(it)) !== norm(RECON_FILTER_TEXT.miningCargo(it))) {
      cols.add("transCargo");
      cols.add("miningCargo");
    }
    FIELDS.forEach((f, i) => {
      if (vt && !exact(vtKey(it)) && values.get(vtCargoKey(it))![i].size > 1) cols.add(f.t);
      if (kt && !exact(ktKey(it)) && values.get(ktCargoKey(it))![i].size > 1) cols.add(f.m);
    });
    out.set(it.id, cols);
  }
  return out;
}

export function mismatchedCols(it: ReconciliationItem): ReadonlySet<string> {
  const out = missingPointCols(it);
  if (!it.transportRecord || !it.miningRecord) return out.size ? out : NONE;
  for (const p of PAIRS) {
    if (!p.same(it)) {
      out.add(p.t);
      out.add(p.m);
    }
  }
  return out.size ? out : NONE;
}
