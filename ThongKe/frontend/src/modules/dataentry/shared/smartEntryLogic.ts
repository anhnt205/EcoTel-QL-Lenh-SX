import type { CatalogField } from "@/modules/catalog/types";
import type { RefOption } from "@/modules/catalog/design/refLookup";
import type { MasterOption } from "../hooks/useMasterData";
import { createDefaultSession, newTripRow } from "../store/useMiningDraftStore";
import { newTransportTripRow } from "../store/useTransportDraftStore";
import { LOAD_COLUMN_LABEL, LOAD_FULL, LOAD_RODA } from "./constants";
import { normText } from "@/lib/optionMatch";
import type { MiningSessionDraft, TripRow } from "../components/MiningBatchEntryModal";
import type { TransportSessionDraft, TransportTripRow } from "../components/TransportHeaderDetailModal";

/**
 * NHẬP LIỆU THÔNG MINH cho Nhập liệu Khai thác / Vận tải (cùng cửa sổ với các danh mục: dán chữ copy từ Excel, ảnh chụp bảng, hoặc file Excel).
 *
 * Dữ liệu dán là BẢNG PHẲNG — mỗi dòng một chuyến kèm các cột chung của phiếu (ngày, ca, máy xúc/số xe, số thẻ lương, nhiên liệu…), giống file Excel
 * xuất ra từ trang. Các dòng cùng (ngày, ca, máy xúc | số xe, số thẻ lương) được GOM thành MỘT PHIẾU (một tab trong form), mỗi dòng là một chuyến —
 * đúng cách phần nhập Excel phía máy chủ gom. Các ô chọn (ca, máy xúc, số xe, loại hàng, số thẻ lương, nơi nhận/dỡ tải…) khớp theo MÃ trong danh mục
 * (không phân biệt hoa/thường); chưa có trong danh mục thì dòng đỏ để sửa tại chỗ. Cột tự động (họ tên, đơn vị, chủng loại, nhóm hàng…) không cần dán.
 */

export type Row = Record<string, string>;
export type SmartKind = "mining" | "transport";

// ── Cột của bảng dán (thứ tự = thứ tự cột của file Excel xuất ra từ trang) ──────────────────────────────
const f = (key: string, label: string, type: CatalogField["type"], required = false): CatalogField => ({ key, label, type, required });

/** Ca xe (Vận tải, 2026-12-01): chỉ 1, 2 hoặc 3; "" = chưa nhập. Ô chọn dùng danh sách này (phần tử đầu là ô trống). */
export const VEHICLE_SHIFT_OPTIONS = ["", "1", "2", "3"] as const;
/** Chuẩn hoá Ca xe gõ/dán: "2", "Ca 2", "ca2", "2.0", "II" → "2"; trống → ""; giá trị khác → null (để báo lỗi, không âm thầm bỏ). */
export const normVehicleShift = (v: string | number | null | undefined): "" | "1" | "2" | "3" | null => {
  const s = String(v ?? "").trim().toLowerCase().replace(/^ca\s*/, "");
  if (s === "") return "";
  const roman: Record<string, "1" | "2" | "3"> = { i: "1", ii: "2", iii: "3" };
  if (roman[s]) return roman[s];
  const n = Number(s.replace(",", "."));
  return n === 1 || n === 2 || n === 3 ? (String(n) as "1" | "2" | "3") : null;
};

/** Cột nhập của Khai thác — ĐÚNG THỨ TỰ cột của form Tạo mới nhiều dòng (kể cả cột tự động, để dán nguyên một hàng vẫn thẳng cột). */
export const MINING_FIELDS: CatalogField[] = [
  f("year", "Năm", "number", true),
  f("month", "Tháng", "number", true),
  f("day", "Ngày", "number", true),
  f("shift", "Ca", "select", true),
  f("excavator", "Máy xúc", "select", true),
  f("pickupLocation", "Nơi chất tải", "select"),
  f("vehicleNo", "Số xe", "select", true),
  f("tripCount", "Số chuyến", "number", true),
  f("material", "Loại hàng", "select", true),
  f("loadStatus", "Mức tải", "text"),
  f("initialFuel", "NL tồn đầu", "number"),
  f("finalFuel", "NL tồn cuối", "number"),
  f("receivedFuel", "NL lĩnh", "number"),
  f("auto_fuelUsed", "NL sử dụng", "text"),
  f("operatorBadgeNo", "Thẻ lương", "select"),
  f("auto_operatorName", "Nhân viên", "text"),
  f("auto_operatorUnit", "Đơn vị", "text"),
  f("auto_excavatorUnit", "ĐVQL máy", "text"),
  f("auto_vehicleUnit", "Đơn vị công tác", "text"),
  f("auto_vehicleType", "Chủng loại xe", "text"),
  f("auto_cargoGroup", "Nhóm hàng", "text"),
];

/** Cột nhập của Vận tải — ĐÚNG THỨ TỰ cột của form Tạo mới nhiều dòng (Năm/Tháng/Ngày gộp thành một cột Thời gian khi dán). */
export const TRANSPORT_FIELDS: CatalogField[] = [
  f("year", "Năm", "number", true),
  f("month", "Tháng", "number", true),
  f("day", "Ngày", "number", true),
  f("shift", "Ca", "select", true),
  f("excavationArea", "Khu vực xúc", "select"),
  f("excavatorEquipment", "Máy xúc", "select"),
  f("pickupLocation", "Nơi nhận tải (Vỉa/Kho)", "select"),
  f("pickupBench", "Tầng nhận tải", "text"),
  f("unloadBench", "Tầng dỡ tải", "text"),
  f("fullRouteDistance", "CĐ toàn tuyến (km)", "number"),
  f("fullRouteElevate", "Nâng tải toàn tuyến (m)", "number"),
  f("localSlopeDist", "CĐ dốc cục bộ (km)", "number"),
  f("localSlopeDegree", "Dốc cục bộ (m)", "number"),
  f("unloadLocationName", "Nơi dỡ tải", "select"),
  f("cargoType", "Chủng loại hàng", "select", true),
  f("vehicleNo", "Số xe", "select", true),
  f("tripCount", "Số chuyến", "number"),
  f("weighedWeightTon", "KL qua cân (tấn)", "number"),
  f("loadStatus", LOAD_COLUMN_LABEL, "text"),
  f("provisionalModel", "Mô hình (tạm tính)", "number"),
  f("provisionalDensity", "Tỷ trọng (tạm tính)", "number"),
  f("deductionAmount", "Trừ vơi (đất-m3, than-tấn)", "number"),
  f("vehicleShift", "Ca xe", "text"),
  f("isTraineeVehicle", "Xe bổ túc", "text"),
  f("isRainyDay", "Ngày mưa", "text"),
  f("ctnbDeviationCoefficient", "Hệ số chênh lệch CTNB", "number"), // Hệ số CTNB (2026-12-24)
  f("initialFuel", "NL tồn đầu", "number"),
  f("finalFuel", "NL tồn cuối", "number"),
  f("receivedFuel", "NL lĩnh", "number"),
  // Các cột TỰ ĐỘNG của form (máy tự tính/tra từ danh mục): có mặt để dán nguyên một hàng theo đúng thứ tự cột vẫn thẳng cột; giá trị dán vào bị bỏ qua.
  f("auto_fuelUsed", "NL sử dụng", "text"),
  f("operatorBadgeNo", "Thẻ lương", "select"),
  f("auto_operatorName", "Nhân viên", "text"),
  f("auto_operatorUnit", "ĐVQL xe", "text"),
  f("auto_vehicleUnit", "ĐVQL máy", "text"),
  f("auto_benchGroup", "Nhóm tầng nhận tải", "text"),
  f("auto_vehicleType", "Chủng loại xe", "text"),
  f("auto_seamGroup", "Nhóm vỉa", "text"),
  f("auto_cargoGroup", "Nhóm hàng", "text"), // tự động theo chủng loại hàng
];

// ── Lựa chọn từ danh mục (khớp theo MÃ trước, rồi nhãn, cuối cùng tên duy nhất) ─────────────────────────
const opt = (value: string, label: string, alt: (string | undefined | null)[] = []): RefOption => {
  const a = alt.map((x) => String(x ?? "").trim()).filter(Boolean);
  return { value, label, code: value, ...(a.length ? { alt: a } : null) };
};
// eslint-disable-next-line @typescript-eslint/no-explicit-any
type MO = MasterOption<any>[];

export interface SmartEntryMaster {
  shiftOptions: MO;
  excavatorOptions: MO;
  vehicleOptions: MO;
  operatorOptions: MO;
  cargoTypeOptions: MO;
  pickupPointOptions?: MO;
  excavationAreaOptions?: MO;
  receivingPointOptions?: MO;
  unloadingPointOptions?: MO;
}

/** Lựa chọn của từng ô chọn, theo khoá cột. */
export function buildSmartOptions(kind: SmartKind, m: SmartEntryMaster): Record<string, RefOption[]> {
  const shift = m.shiftOptions.map((o) => opt(o.value, o.label, [o.label]));
  const equip = (list: MO) => list.map((o) => opt(o.value, o.label, [o.rawData?.name, o.rawData?.vehicleNumber]));
  const operators = m.operatorOptions.map((o) => ({ ...opt(o.value, o.label, [o.rawData?.fullName]) }));
  // Danh mục có MÃ + TÊN (khu vực xúc, nơi nhận/dỡ tải, nơi chất tải, chủng loại hàng): TRA THEO MÃ — giá trị = mã (không có mã thì tên), nhãn "mã - tên".
  // Khi lưu, form đổi mã → tên (xem `nameOfCode`) vì phần lưu hiện có tra theo tên.
  const codeOpts = (list: MO = []): RefOption[] =>
    list.map((o) => {
      const code = String(o.rawData?.code ?? "").trim();
      const value = code || o.value;
      return { value, label: code && code !== o.value ? `${code} - ${o.value}` : o.value, code: value, alt: [o.value] };
    });
  const base = { shift, operatorBadgeNo: operators, vehicleNo: equip(m.vehicleOptions) };
  return kind === "mining"
    ? { ...base, excavator: equip(m.excavatorOptions), pickupLocation: codeOpts(m.pickupPointOptions), material: codeOpts(m.cargoTypeOptions) }
    : {
        ...base,
        excavationArea: codeOpts(m.excavationAreaOptions),
        excavatorEquipment: equip(m.excavatorOptions),
        pickupLocation: codeOpts(m.receivingPointOptions),
        unloadLocationName: codeOpts(m.unloadingPointOptions),
        cargoType: codeOpts(m.cargoTypeOptions),
      };
}

// ── Tra theo MÃ (khu vực xúc, nơi nhận/dỡ tải, nơi chất tải, chủng loại hàng) ─────────────────────────────
export interface CodeName {
  code?: string | null;
  name: string;
}
const keyOf = (s?: string | null) => (s ?? "").trim().toLowerCase().replace(/[.\s]+$/, "");
/** Lựa chọn cho ô chọn: GIÁ TRỊ = MÃ (không có mã thì tên), NHÃN = "mã - tên". */
export const codeOptions = (list: CodeName[]): { value: string; label: string }[] =>
  list.map((c) => {
    const code = (c.code ?? "").trim();
    return { value: code || c.name, label: code && code !== c.name ? `${code} - ${c.name}` : c.name };
  });
/**
 * Lựa chọn cho ô chọn mà phần lưu vẫn LƯU TÊN (vd ô sửa của Đối chiếu): GIÁ TRỊ = TÊN, NHÃN = "mã - tên", `code` = mã → ô combo hiện
 * mã sau khi chọn, gõ/dán mã vẫn nhận (xem ComboboxOption.code). Tên trùng chỉ giữ lựa chọn đầu.
 */
export const nameValueCodeOptions = (list: CodeName[]): { value: string; label: string; code?: string }[] => {
  const seen = new Set<string>();
  return list.flatMap((c) => {
    const name = String(c.name ?? ""); // giữ nguyên chữ như các *Values cũ (giá trị lưu không đổi)
    if (!name.trim() || seen.has(name)) return [];
    seen.add(name);
    const code = (c.code ?? "").trim();
    const own = code && code !== name.trim();
    return [{ value: name, label: own ? `${code} - ${name.trim()}` : name, ...(own ? { code } : null) }];
  });
};
/**
 * Tra bản ghi theo MÃ trước, rồi theo tên (không phân biệt hoa/thường, bỏ dấu chấm cuối).
 * 2026-12-05 (chủ dự án: "copy có dấu . (ví dụ P2.) mà trong danh mục chỉ có P2 thì nhận theo P2 còn trong danh mục có P2. thì
 * nhận theo P2."): ĐÚNG Y chữ trước (mã → tên, rồi không phân biệt hoa thường), sau đó mới bỏ dấu chấm cuối — trước đây bỏ dấu
 * chấm ngay từ đầu nên khi danh mục có cả "P2" lẫn "P2." thì lấy mục nào đứng trước.
 */
const findByCodeRaw = <T extends CodeName>(list: T[], v: string): T | undefined => {
  const k = keyOf(v);
  if (!k) return undefined;
  const t = v.trim();
  // 2026-12-08 (chủ dự án: "bạn phải tra theo mã chứ, mã là duy nhất … tên mang tính hiển thị"): MÃ là khoá; TÊN chỉ dùng khi
  // DUY NHẤT — hai mục trùng tên (vd ĐĐLT.VIA / SPNT_UOT.VIA cùng "Đất đá lẫn than vỉa") thì không đoán, coi như không tìm thấy.
  const one = (hits: T[]) => (hits.length === 1 ? hits[0] : undefined);
  const same = list.find((c) => (c.code ?? "").trim() === t) ?? one(list.filter((c) => (c.name ?? "").trim() === t));
  if (same) return same;
  const tl = t.toLowerCase();
  const sameCi =
    one(list.filter((c) => (c.code ?? "").trim().toLowerCase() === tl)) ??
    one(list.filter((c) => (c.name ?? "").trim().toLowerCase() === tl));
  if (sameCi) return sameCi;
  const exact = one(list.filter((c) => keyOf(c.code) === k)) ?? one(list.filter((c) => keyOf(c.name) === k));
  if (exact) return exact;
  // 2026-12-05: cuối cùng mới so BỎ DẤU tiếng Việt (khớp với ô combo — lib/optionMatch), chỉ nhận khi DUY NHẤT
  const n = normText(v);
  const byCode = list.filter((c) => normText(c.code ?? "") === n);
  if (byCode.length === 1) return byCode[0];
  const byName = list.filter((c) => normText(c.name ?? "") === n);
  return byName.length === 1 ? byName[0] : undefined;
};
/** Thiết bị (xe / máy xúc) của danh sách thô. */
export interface DeviceLike {
  id: number | string;
  code?: string | null;
  vehicleNumber?: string | null;
  name?: string | null;
}
/**
 * Tra XE / MÁY XÚC theo chữ đã nhập (2026-12-05, chủ dự án: "copy có dấu . (ví dụ P2.) mà trong danh mục chỉ có P2 thì nhận theo
 * P2 còn trong danh mục có P2. thì nhận theo P2."). Thứ tự: đúng y MÃ → số xe → tên → id; không có mới so BỎ DẤU CHẤM CUỐI / hoa
 * thường, chỉ nhận khi DUY NHẤT. Trước đây tìm một lượt "mã HOẶC số xe HOẶC tên" nên có thể lấy nhầm xe khác có TÊN trùng mã
 * (vd xe "P19-KT1." tên "P19." ↔ xe mã "P19.").
 */
const resolveDeviceRaw = <T extends DeviceLike>(list: T[], v: string): T | undefined => {
  const t = (v ?? "").trim();
  if (!t) return undefined;
  const fields: ((d: T) => string | null | undefined)[] = [(d) => d.code, (d) => d.vehicleNumber, (d) => d.name];
  for (const f of fields) {
    const hit = list.find((d) => (f(d) ?? "").trim() === t);
    if (hit) return hit;
  }
  const byId = list.find((d) => String(d.id) === t);
  if (byId) return byId;
  const k = keyOf(t);
  for (const f of fields) {
    const hits = list.filter((d) => keyOf(f(d)) === k);
    if (hits.length === 1) return hits[0];
    if (hits.length > 1) return undefined; // vd "p2" khi có cả "P2." lẫn "p2." — không đoán
  }
  return undefined;
};

/**
 * NHỚ KẾT QUẢ TRA theo (danh sách, chữ tra) — 2026-12-08 (hiệu năng, chủ dự án: "chọn 200 dòng ấn chỉnh sửa thì treo và giật"):
 * findByCode / resolveDevice quét cả danh mục nhiều lượt (mỗi lượt bỏ dấu từng mục) và được gọi cho TỪNG dòng × từng cột khi vẽ
 * cột tự tính, kiểm lỗi, dựng phiếu lưu. Danh mục là mảng cố định từ máy chủ (react-query) → cùng chữ tra lại lấy ngay kết quả cũ;
 * danh mục tải lại = mảng mới = tính lại. Logic khớp KHÔNG đổi (vẫn gọi đúng hàm gốc lần đầu).
 */
function memoByList<L extends object, R>(fn: (list: L, v: string) => R): (list: L, v: string) => R {
  const cache = new WeakMap<L, Map<string, R>>();
  return (list, v) => {
    let m = cache.get(list);
    if (!m) cache.set(list, (m = new Map()));
    const key = v ?? "";
    if (m.has(key)) return m.get(key) as R;
    const r = fn(list, key);
    if (m.size > 20_000) m.clear();
    m.set(key, r);
    return r;
  };
}
const findByCodeMemo = memoByList((list: CodeName[], v: string) => findByCodeRaw(list, v));
const resolveDeviceMemo = memoByList((list: DeviceLike[], v: string) => resolveDeviceRaw(list, v));
/** Tra mục danh mục theo MÃ (tên chỉ khi duy nhất) — xem findByCodeRaw. Kết quả được nhớ theo danh sách. */
export const findByCode = <T extends CodeName>(list: T[], v: string): T | undefined =>
  (Array.isArray(list) ? findByCodeMemo(list, v) : findByCodeRaw(list, v)) as T | undefined;
/** Tra XE / MÁY XÚC — xem resolveDeviceRaw. Kết quả được nhớ theo danh sách. */
export const resolveDevice = <T extends DeviceLike>(list: T[], v: string): T | undefined =>
  (Array.isArray(list) ? resolveDeviceMemo(list, v) : resolveDeviceRaw(list, v)) as T | undefined;
/** TÊN để đưa cho phần lưu (đang tra theo tên) từ mã/tên đã nhập; không tra ra thì giữ nguyên chữ nhập để phần lưu báo lỗi rõ. */
export const nameOfCode = (list: CodeName[], v: string): string => findByCode(list, v)?.name ?? v.trim();
/**
 * Mã (hoặc tên) → MÃ SỐ (id) của mục danh mục, dạng chữ — dùng khi lưu (2026-12-08). Trước đây đổi mã → TÊN rồi tra ngược theo tên:
 * hai mục TRÙNG TÊN (vd ĐĐLT.VIA và SPNT_UOT.VIA cùng tên "Đất đá lẫn than vỉa") thì lưu nhầm sang mục kia. Không tìm thấy → giữ nguyên chữ.
 */
export const idOfCode = (list: (CodeName & { id: number | string })[], v: string): string => {
  const hit = findByCode(list, v);
  return hit ? String(hit.id) : v.trim();
};
/**
 * Mục danh mục từ giá trị form khi LƯU (2026-12-08): MÃ SỐ (id) trước — form gửi id qua `idOfCode` — rồi MÃ, cuối cùng TÊN khi
 * duy nhất (xem findByCode). Không bao giờ lấy "mục đầu tiên trùng tên".
 */
export const resolveCatalog = <T extends CodeName & { id: number | string }>(list: T[] | undefined, v: unknown): T | undefined => {
  const t = String(v ?? "").trim();
  if (!t || !list) return undefined;
  return (
    list.find((c) => (c.code ?? "").trim() === t) ?? // mã đúng y — khoá chính
    list.find((c) => String(c.id) === t) ?? // mã số do form gửi (idOfCode); danh mục 6883 không có mã toàn chữ số
    findByCode(list, t)
  );
};

// ── Gom dòng thành phiếu ────────────────────────────────────────────────────────────────────────────────
const num = (s?: string): number | "" => {
  const t = (s ?? "").trim().replace(",", ".");
  return t !== "" && !Number.isNaN(Number(t)) ? Number(t) : "";
};
export const truthy = (s?: string) => /^(x|có|co|1|true|yes|y|✓|mưa|mua)$/i.test((s ?? "").trim());
/** Dòng đầu tiên của nhóm có giá trị cho `key` (các cột chung của phiếu chỉ cần ghi ở một dòng). */
export const firstOf = (rows: Row[], key: string) => rows.find((r) => (r[key] ?? "").trim() !== "")?.[key]?.trim() ?? "";

/**
 * Nhiên liệu theo ĐẦU XE: Excel ghi xe chạy nhiều quãng thành nhiều dòng nhưng nhiên liệu chỉ nhập ở MỘT dòng (các dòng còn lại để trống hoặc 0).
 * → lấy giá trị KHÁC 0 đầu tiên của nhóm; không có giá trị nào khác 0 thì lấy giá trị đầu tiên có ghi (kể cả 0), không có gì thì để trống.
 * (Không cộng dồn: nếu file lặp lại cùng số nhiên liệu ở mọi dòng của xe thì cộng sẽ sai.)
 */
export const fuelOf = (rows: Row[], key: string): string => {
  const vals = rows.map((r) => (r[key] ?? "").trim()).filter(Boolean);
  const nonZero = vals.find((v) => {
    const n = Number(v.replace(",", "."));
    return !Number.isNaN(n) && n !== 0;
  });
  return nonZero ?? vals[0] ?? "";
};

/**
 * Mức tải: "Đủ tải" | "Roda(2/3T)" (nhận cả "Roda", "2/3T", chữ cũ "Roda (2/3)") | "Khác (x/y)" hoặc chỉ "x/y".
 * 2026-12-03: Roda và 2/3T gộp thành một lựa chọn Roda(2/3T) (xem shared/constants.ts).
 */
export function parseLoadStatus(raw: string): { loadStatus: string; loadStatusNote: string } {
  const s = raw.trim();
  // 2026-12-05 (chủ dự án: "dán chữ d hoặc bỏ trống thì là đủ tải … bình thường cứ để mặc định là đủ tải"): "d" = Đủ tải
  if (!s || /^(đủ tải|du tai)/i.test(s) || /^(d|đ)$/i.test(s)) return { loadStatus: LOAD_FULL, loadStatusNote: "" };
  if (/roda/i.test(s)) return { loadStatus: LOAD_RODA, loadStatusNote: "" };
  // 2026-12-05 (chủ dự án: "cột roda nếu copy chữ r thì là roda nhé"): "r" / "rd" (hoa thường đều được) = Roda(2/3T)
  if (/^r(d)?$/i.test(s)) return { loadStatus: LOAD_RODA, loadStatusNote: "" };
  // chỉ "2/3T" (có chữ T); "2/3" trần vẫn là Khác (2/3) như cũ — hệ số giống nhưng KHÔNG có phụ cấp Roda (QĐ-25 mục 2)
  if (/^2\s*\/\s*3\s*t$/i.test(s)) return { loadStatus: LOAD_RODA, loadStatusNote: "" };
  return { loadStatus: "Khác", loadStatusNote: s.replace(/^khác\s*\(?/i, "").replace(/\)\s*$/, "").trim() };
}

/** Gom theo khoá, giữ thứ tự xuất hiện đầu tiên (thứ tự nhập). */
function groupRows(rows: Row[], keyOf: (r: Row) => string): Row[][] {
  const map = new Map<string, Row[]>();
  for (const r of rows) {
    const k = keyOf(r);
    const g = map.get(k);
    if (g) g.push(r);
    else map.set(k, [r]);
  }
  return [...map.values()];
}

export interface SmartLookups {
  getExcavatorDetails: (code: string) => { excavatorManagementUnit: string };
  getVehicleDetails: (no: string) => { vehicleManagementUnit: string; vehicleType: string };
  getOperatorDetails: (badge: string) => { operatorName: string; operatorUnit: string };
  getCargoGroupDetails: (cargo: string) => string;
}

/** Khai thác: một phiếu = (ngày, ca, máy xúc, số thẻ lương); mỗi dòng có số xe/số chuyến/loại hàng là một chuyến. */
export function buildMiningSessions(rows: Row[], lk: SmartLookups): MiningSessionDraft[] {
  // Một MÁY XÚC trong một ca = một phiếu (tầng xúc, nơi nhận tải, nhiên liệu, thẻ lương theo đầu máy; nhiều xe/chuyến = nhiều dòng trong phiếu)
  return groupRows(rows, (r) => [r.workingDate, r.shift, (r.excavator ?? "").trim().toLowerCase()].join("|")).map((g) => {
    const s = createDefaultSession();
    const excavator = firstOf(g, "excavator");
    const badge = firstOf(g, "operatorBadgeNo");
    const op = lk.getOperatorDetails(badge);
    const trips = g
      .filter((r) => (r.vehicleNo ?? "").trim() || (r.tripCount ?? "").trim() || (r.material ?? "").trim())
      .map((r): TripRow => {
        const t = newTripRow("");
        const v = lk.getVehicleDetails(r.vehicleNo ?? "");
        return { ...t, vehicleNo: (r.vehicleNo ?? "").trim(), vehicleManagementUnit: v.vehicleManagementUnit, vehicleType: v.vehicleType, tripCount: num(r.tripCount), material: (r.material ?? "").trim(), ...parseLoadStatus(r.loadStatus ?? "") };
      });
    return {
      ...s,
      workingDate: g[0].workingDate,
      shift: g[0].shift,
      excavator,
      excavatorManagementUnit: lk.getExcavatorDetails(excavator).excavatorManagementUnit,
      pickupLocation: firstOf(g, "pickupLocation"),
      totalScoops: num(firstOf(g, "totalScoops")),
      initialFuel: num(fuelOf(g, "initialFuel")),
      receivedFuel: num(fuelOf(g, "receivedFuel")),
      finalFuel: num(fuelOf(g, "finalFuel")),
      operatorBadgeNo: badge,
      operatorName: op.operatorName,
      operatorUnit: op.operatorUnit,
      trips: trips.length > 0 ? trips : s.trips,
    };
  });
}

/** Vận tải: một phiếu = (ngày, ca, số xe, số thẻ lương); mỗi dòng là một chuyến. */
export function buildTransportSessions(rows: Row[], lk: SmartLookups, blank: () => TransportSessionDraft): TransportSessionDraft[] {
  // Một XE trong một ca = một phiếu (nhiên liệu và thẻ lương theo đầu xe; xe chạy nhiều chuyến khác điểm nhận/dỡ thì tách nhiều dòng chuyến trong cùng phiếu)
  return groupRows(rows, (r) => [r.workingDate, r.shift, (r.vehicleNo ?? "").trim().toLowerCase()].join("|")).map((g) => {
    const s = blank();
    const vehicleNo = firstOf(g, "vehicleNo");
    const veh = lk.getVehicleDetails(vehicleNo);
    const badge = firstOf(g, "operatorBadgeNo");
    const op = lk.getOperatorDetails(badge);
    const trips = g.map((r): TransportTripRow => {
      const t = newTransportTripRow();
      const cargoType = (r.cargoType ?? "").trim();
      return {
        ...t,
        excavationArea: (r.excavationArea ?? "").trim(),
        excavatorEquipment: (r.excavatorEquipment ?? "").trim(),
        pickupLocation: (r.pickupLocation ?? "").trim(),
        pickupBench: (r.pickupBench ?? "").trim(),
        unloadBench: (r.unloadBench ?? "").trim(),
        fullRouteDistance: num(r.fullRouteDistance),
        fullRouteElevate: num(r.fullRouteElevate),
        localSlopeDist: num(r.localSlopeDist),
        localSlopeDegree: num(r.localSlopeDegree),
        unloadLocationName: (r.unloadLocationName ?? "").trim(),
        cargoType,
        cargoGroup: cargoType ? lk.getCargoGroupDetails(cargoType) : "",
        tripCount: num(r.tripCount),
        averageLift: num(r.averageLift), // Nâng tải bình quân (2026-12-03, chỉ theo dõi) — bỏ khỏi form 2026-12-24, khoá ẩn giữ số cũ khi sửa
        weighedWeightTon: num(r.weighedWeightTon),
        provisionalModel: num(r.provisionalModel),
        provisionalDensity: num(r.provisionalDensity),
        deductionAmount: num(r.deductionAmount),
        // Đá thải: form nhiều dòng không có cột này — khi SỬA mang theo giá trị cũ (khoá ẩn), không làm mất số đã nhập
        wasteRockTon: num(r.wasteRockTon),
        isRainyDay: truthy(r.isRainyDay),
        ctnbDeviationCoefficient: num(r.ctnbDeviationCoefficient), // Hệ số CTNB (2026-12-24)
        vehicleShift: normVehicleShift(r.vehicleShift) ?? (r.vehicleShift ?? "").trim(),
        isTraineeVehicle: truthy(r.isTraineeVehicle),
        ...parseLoadStatus(r.loadStatus ?? ""),
      };
    });
    return {
      ...s,
      workingDate: g[0].workingDate,
      shift: g[0].shift,
      vehicleNo,
      equipmentUnit: veh.vehicleManagementUnit,
      vehicleType: veh.vehicleType,
      initialFuel: num(fuelOf(g, "initialFuel")),
      receivedFuel: num(fuelOf(g, "receivedFuel")),
      finalFuel: num(fuelOf(g, "finalFuel")),
      operatorBadgeNo: badge,
      operatorName: op.operatorName,
      operatorUnit: op.operatorUnit,
      trips: trips.length > 0 ? trips : s.trips,
    };
  });
}


// ── Thẻ lương: chấp nhận số thẻ, tên đăng nhập, "số thẻ - họ tên" hoặc HỌ TÊN (chỉ khi họ tên là DUY NHẤT) → trả về SỐ THẺ ──
export interface BadgeUser {
  salaryCode?: string | null;
  username?: string | null;
  fullName?: string | null;
}
const low = (s?: string | null) => (s ?? "").trim().toLowerCase().replace(/\s+/g, " ");
/**
 * Phần lưu tra người vận hành theo SỐ THẺ LƯƠNG — người nhập hay dán HỌ TÊN (Excel cột thẻ lương ghi tên) thì báo "không tồn tại".
 * Họ tên trùng nhiều người → KHÔNG đoán (giữ nguyên để báo lỗi), tránh gán chuyến cho nhầm người.
 */
export function resolveBadge(users: BadgeUser[], v: string): string {
  const t = v.trim();
  if (!t) return "";
  const k = low(t);
  const codeOf = (u: BadgeUser) => String(u.salaryCode || u.username || "").trim();
  const direct = users.find((u) => low(u.salaryCode) === k) ?? users.find((u) => low(u.username) === k);
  if (direct) return codeOf(direct);
  if (t.includes(" - ")) {
    const c = low(t.split(" - ")[0]);
    const byLabel = users.find((u) => low(u.salaryCode) === c);
    if (byLabel) return codeOf(byLabel);
  }
  const byName = users.filter((u) => low(u.fullName) === k);
  return byName.length === 1 ? codeOf(byName[0]) : t;
}
