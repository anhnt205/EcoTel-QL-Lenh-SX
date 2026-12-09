import { loadXlsx } from "@/lib/xlsx";
import api from "@/config/api.config";
import { downloadWorkbook, isoToExcelDate, type XlsxColumn } from "@/lib/excelBook";
import { ID_HEADER, toIsoDate } from "../catalogExcel";
import { buildRefLookup, toRefOptions, type RefItem } from "../design/refLookup";
import type { ModelPeriodResponse } from "./types";
import { loadModelVehicles, resolveColumn, splitValues, type ModelVehicle } from "./vehicleSplit";

/**
 * Xuất/nhập Excel cho danh mục Mô hình.
 *
 * File phẳng, MỖI DÒNG = một khoảng thời gian của một chủng loại hàng (đúng một bản ghi `ModelPeriod`) với các cột như màn Thêm mới:
 * Khu vực xúc | Chủng loại hàng | Từ ngày | Đến ngày | Ghi chú | <mỗi Số xe một cột, giá trị m3/chuyến> | ID.
 * Cột tham chiếu (Khu vực xúc, Chủng loại hàng) là ô chọn lấy từ danh mục; tiêu đề các cột xe là SỐ XE (danh mục Xe) — từ 2026-12-05.
 * Nhập file có cột mã CHỦNG LOẠI XE vẫn được: cột đó tự tách ra cho từng số xe thuộc chủng loại (vehicleSplit.ts).
 * Cột ID (xám): dòng có ID → cập nhật bản ghi đó; không có → thêm mới (hoặc cập nhật nếu trùng khu vực + chủng loại hàng + từ ngày + đến ngày).
 */

const H_AREA = "Khu vực xúc";
const H_CARGO = "Chủng loại hàng";
const H_FROM = "Từ ngày";
const H_TO = "Đến ngày";
const H_NOTE = "Ghi chú";
const FIXED = new Set([H_AREA, H_CARGO, H_FROM, H_TO, H_NOTE, ID_HEADER].map((s) => s.toLowerCase()));
/** Chữ ở ô Khu vực xúc nghĩa là "áp cho mọi khu vực" (để trống cũng được). */
const ALL_AREAS = "Tất cả khu vực";

type Rec = Record<string, unknown>;

const listOf = (res: { data?: { data?: { content?: unknown[] } | unknown[] } }): Rec[] => {
  const d = res.data?.data;
  return ((Array.isArray(d) ? d : d?.content) ?? []) as Rec[];
};

/** Danh mục tham chiếu cho file Mô hình. */
export interface ModelRefs {
  areas: RefItem[];
  cargos: RefItem[];
  /** Các XE (số xe + chủng loại xe) — cột giá trị là SỐ XE từ 2026-12-05 (xem vehicleSplit.ts). */
  vehicles: ModelVehicle[];
}

export async function loadModelRefs(): Promise<ModelRefs> {
  const [a, c, vehicles] = await Promise.all([
    api.get("/excavation-areas", { params: { size: 500 } }),
    api.get("/cargo-types", { params: { size: 1000 } }),
    loadModelVehicles(),
  ]);
  return {
    areas: listOf(a) as unknown as RefItem[],
    cargos: listOf(c) as unknown as RefItem[],
    vehicles,
  };
}

/** Tải xuống: các bản ghi truyền vào (kèm dữ liệu) + dòng trống đã gắn sẵn ô chọn để nhập thêm. */
export async function downloadModelExcel(records: ModelPeriodResponse[], refs: ModelRefs): Promise<{ count: number }> {
  const areaOpts = toRefOptions(refs.areas);
  const cargoOpts = toRefOptions(refs.cargos);
  // 2026-12-07 (chủ dự án: "dữ liệu ở excel để dạng mã thôi", "còn ấn chọn thì dạng mã-tên"): ô ghi MÃ; danh sách thả xuống "mã - tên"
  // (không chặn cứng để ô chỉ có mã vẫn hợp lệ; khi tải lên nhận cả mã lẫn "mã - tên")
  const areaLabelById = new Map(areaOpts.map((o) => [Number(o.value), o.code || o.label]));
  const cargoLabelById = new Map(cargoOpts.map((o) => [Number(o.value), o.code || o.label]));

  // Cột xe: toàn bộ SỐ XE trong danh mục Xe + mọi khoá đã có giá trị (vd cột chủng loại xe của dữ liệu cũ, số xe đã bị xoá — để không mất dữ liệu)
  const vehicleCols = Array.from(new Set([...refs.vehicles.map((v) => v.code), ...records.flatMap((r) => Object.keys(r.values ?? {}))]));

  const columns: XlsxColumn[] = [
    { header: H_AREA, width: 24, list: [ALL_AREAS, ...areaOpts.map((o) => o.label)], strict: false, hint: "Để trống hoặc chọn \"Tất cả khu vực\" = áp cho mọi khu vực. Gõ MÃ cũng được." },
    { header: H_CARGO, width: 30, required: true, list: cargoOpts.map((o) => o.label), strict: false, hint: "Chọn trong danh sách (mã - tên) hoặc gõ MÃ." },
    { header: H_FROM, width: 14, required: true, kind: "date", hint: "Dạng dd/MM/yyyy." },
    { header: H_TO, width: 14, required: true, kind: "date", hint: "Dạng dd/MM/yyyy." },
    { header: H_NOTE, width: 24 },
    ...vehicleCols.map<XlsxColumn>((code) => ({ header: code, kind: "number", width: Math.max(code.length + 2, 12), hint: "Giá trị m3/chuyến; để trống = không khai báo." })),
    { header: ID_HEADER, info: true, locked: true, hidden: true, width: 10, hint: "Mã hệ thống của dòng đã có — KHÔNG sửa. Để trống = thêm dòng mới." },
  ];

  const body = records.map((r) => [
    r.excavationAreaId ? (areaLabelById.get(r.excavationAreaId) ?? r.excavationAreaName ?? "") : ALL_AREAS,
    cargoLabelById.get(r.cargoTypeId) ?? r.cargoTypeCode ?? r.cargoTypeName,
    isoToExcelDate(r.effectiveFrom),
    isoToExcelDate(r.effectiveTo),
    r.note ?? "",
    ...vehicleCols.map((code) => (r.values?.[code] === undefined || r.values?.[code] === null ? "" : r.values[code])),
    r.id,
  ]);

  const guide: string[][] = [
    ["HƯỚNG DẪN NHẬP MÔ HÌNH"],
    [],
    ["Cột", "Bắt buộc", "Ghi chú"],
    [H_AREA, "Không", "Chọn trong danh sách thả xuống; để trống hoặc \"Tất cả khu vực\" = áp cho mọi khu vực"],
    [H_CARGO, "Có", "Chọn trong danh sách thả xuống (hiện \"mã - tên\"); gõ MÃ cũng được"],
    [H_FROM, "Có", "Dạng dd/MM/yyyy"],
    [H_TO, "Có", "Dạng dd/MM/yyyy"],
    [H_NOTE, "Không", "Nhập tự do"],
    ["<Số xe>", "Ít nhất 1 cột", "Mỗi cột là một SỐ XE trong danh mục Xe, giá trị m3/chuyến; để trống = không khai báo"],
    ["<Chủng loại xe>", "Không", "Được dùng mã CHỦNG LOẠI XE làm tiêu đề cột: khi nhập, cột đó tự TÁCH ra cho từng số xe thuộc chủng loại (cùng giá trị). Cột số xe có sẵn được ưu tiên."],
    [ID_HEADER, "Không", "Mã hệ thống của dòng đã có — không sửa. Để trống = thêm mới"],
    [],
    ["Lưu ý:"],
    ["- Mỗi dòng là MỘT khoảng thời gian của một chủng loại hàng (một khu vực xúc). Cần tách khoảng thời gian thì thêm dòng mới."],
    ["- Giữ nguyên dòng tiêu đề. Tiêu đề màu cam là cột bắt buộc, màu xám chỉ để xem. Cột xe phải là số xe hoặc chủng loại xe có trong danh mục."],
    ["- Dòng có ID → cập nhật đúng dòng đó. Dòng không có ID → thêm mới (trùng khu vực + chủng loại hàng + từ ngày + đến ngày với dòng đã có thì cập nhật dòng đó)."],
    ["- Các khoảng thời gian của cùng (khu vực xúc, chủng loại hàng) không được chồng lấn nhau."],
    ["- Xoá dòng trong file KHÔNG xoá dữ liệu trong hệ thống."],
  ];

  await downloadWorkbook("mo-hinh.xlsx", [{ name: "DuLieu", columns, rows: body, freezeCols: 2 }], guide);
  return { count: records.length };
}

/** Một bản ghi Mô hình đã đọc từ file, sẵn sàng gửi backend. */
export interface ModelImportItem {
  id: number | null;
  payload: {
    cargoTypeId: number;
    excavationAreaId: number | null;
    effectiveFrom: string;
    effectiveTo: string;
    note: string | null;
    values: Record<string, number>;
  };
  /** Mã xe có cột trong file (cột KHÔNG có trong file thì giữ giá trị hiện có khi cập nhật). */
  fileVehicleCols: Set<string>;
}

export interface ParsedModelImport {
  items: ModelImportItem[];
  errors: string[];
}

export async function parseModelExcel(file: File, refs: ModelRefs): Promise<ParsedModelImport> {
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  const sheetName = wb.SheetNames.includes("DuLieu") ? "DuLieu" : wb.SheetNames[0];
  const raw = XLSX.utils.sheet_to_json<Rec>(wb.Sheets[sheetName]);
  const headerRow = (XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1 })[0] ?? []) as unknown[];
  const headers = headerRow.map((h) => String(h ?? "").trim()).filter(Boolean);

  const items: ModelImportItem[] = [];
  const errors: string[] = [];

  const areaLookup = buildRefLookup(refs.areas);
  const cargoLookup = buildRefLookup(refs.cargos);
  // Cột xe = mọi tiêu đề không thuộc nhóm cố định: SỐ XE, hoặc mã CHỦNG LOẠI XE (tự tách ra từng số xe của chủng loại đó — 2026-12-05)
  const vehicleHeaders: { header: string; code: string }[] = [];
  // cột "phủ" bởi file: số xe (kể cả số xe tách từ chủng loại) + chính mã chủng loại (để khoá chủng loại cũ bị thay khi cập nhật)
  const fileVehicleCols = new Set<string>();
  for (const h of headers) {
    if (FIXED.has(h.toLowerCase())) continue;
    const ref = resolveColumn(h, refs.vehicles);
    if (!ref) {
      errors.push(`Cột "${h}": không phải số xe hay chủng loại xe (có xe) trong danh mục (hoặc sai tên cột) — cột này bị bỏ qua.`);
      continue;
    }
    vehicleHeaders.push({ header: h, code: ref.code });
    fileVehicleCols.add(ref.code);
    if (ref.kind === "type") ref.vehicles.forEach((c) => fileVehicleCols.add(c));
  }
  if (vehicleHeaders.length === 0) errors.push("File không có cột số xe / chủng loại xe nào — kiểm tra lại dòng tiêu đề.");

  const seenIds = new Set<number>();
  raw.forEach((r, i) => {
    const line = i + 2;
    let bad = false;
    const fail = (m: string) => {
      errors.push(`Dòng ${line}: ${m}`);
      bad = true;
    };

    // ID
    const idRaw = String(r[ID_HEADER] ?? "").trim();
    let id: number | null = null;
    if (idRaw) {
      const n = Number(idRaw);
      if (!Number.isInteger(n) || n <= 0) fail(`ID "${idRaw}" không hợp lệ (để trống nếu là dòng mới).`);
      else if (seenIds.has(n)) fail(`ID ${n} bị trùng trong file.`);
      else {
        id = n;
        seenIds.add(n);
      }
    }

    // Khu vực xúc (trống / "Tất cả khu vực" = mọi khu vực)
    const areaRaw = String(r[H_AREA] ?? "").trim();
    let areaId: number | null = null;
    if (areaRaw && areaRaw.toLowerCase() !== ALL_AREAS.toLowerCase()) {
      const a = areaLookup.get(areaRaw.toLowerCase());
      if (a === undefined) fail(`"${H_AREA}" = "${areaRaw}" không có trong danh mục.`);
      else areaId = a;
    }

    // Chủng loại hàng
    const cargoRaw = String(r[H_CARGO] ?? "").trim();
    let cargoId: number | null = null;
    if (!cargoRaw) fail(`thiếu "${H_CARGO}".`);
    else {
      const c = cargoLookup.get(cargoRaw.toLowerCase());
      if (c === undefined) fail(`"${H_CARGO}" = "${cargoRaw}" không có trong danh mục.`);
      else cargoId = c;
    }

    // Thời gian
    const fromRaw = String(r[H_FROM] ?? "").trim();
    const toRaw = String(r[H_TO] ?? "").trim();
    const from = fromRaw ? toIsoDate(fromRaw) : null;
    const to = toRaw ? toIsoDate(toRaw) : null;
    if (!fromRaw) fail(`thiếu "${H_FROM}".`);
    else if (!from) fail(`"${H_FROM}" = "${fromRaw}" không phải ngày hợp lệ (dùng dd/MM/yyyy).`);
    if (!toRaw) fail(`thiếu "${H_TO}".`);
    else if (!to) fail(`"${H_TO}" = "${toRaw}" không phải ngày hợp lệ (dùng dd/MM/yyyy).`);
    if (from && to && from > to) fail(`"${H_FROM}" phải trước hoặc bằng "${H_TO}".`);

    // Giá trị theo cột xe → tách cột chủng loại xe ra từng số xe (cột số xe thắng)
    const rawValues: Record<string, number> = {};
    for (const v of vehicleHeaders) {
      const t = String(r[v.header] ?? "").trim();
      if (!t) continue;
      const n = Number(t.replace(",", "."));
      if (Number.isNaN(n)) fail(`cột "${v.header}" = "${t}" không phải số.`);
      else rawValues[v.code] = n;
    }
    const values = splitValues(rawValues, refs.vehicles);
    if (!bad && Object.keys(values).length === 0) fail("chưa nhập giá trị cho số xe nào.");

    if (!bad && cargoId !== null && from && to) {
      items.push({
        id,
        payload: { cargoTypeId: cargoId, excavationAreaId: areaId, effectiveFrom: from, effectiveTo: to, note: String(r[H_NOTE] ?? "").trim() || null, values },
        fileVehicleCols,
      });
    }
  });

  if (raw.length === 0) errors.push(`File không có dòng dữ liệu nào (sheet "${sheetName}"). Kiểm tra lại dòng tiêu đề.`);

  // Các khoảng của cùng (khu vực, chủng loại hàng) không được chồng lấn nhau — kiểm tra ngay trong file cho báo lỗi rõ
  const groups = new Map<string, ModelImportItem[]>();
  items.forEach((it) => {
    const k = `${it.payload.excavationAreaId ?? "all"}|${it.payload.cargoTypeId}`;
    groups.set(k, [...(groups.get(k) ?? []), it]);
  });
  const overlapped = new Set<ModelImportItem>();
  groups.forEach((list) => {
    const s = [...list].sort((a, b) => a.payload.effectiveFrom.localeCompare(b.payload.effectiveFrom));
    for (let i = 1; i < s.length; i++) {
      if (s[i].payload.effectiveFrom <= s[i - 1].payload.effectiveTo) {
        errors.push(`Các khoảng thời gian chồng lấn nhau trong file (cùng khu vực xúc + chủng loại hàng): ${s[i - 1].payload.effectiveFrom} → ${s[i - 1].payload.effectiveTo} và ${s[i].payload.effectiveFrom} → ${s[i].payload.effectiveTo}.`);
        overlapped.add(s[i]);
      }
    }
  });
  return { items: items.filter((it) => !overlapped.has(it)), errors };
}

/**
 * Ghi các dòng đã đọc: có ID (hoặc trùng khu vực + chủng loại hàng + từ ngày + đến ngày) → cập nhật; còn lại → thêm mới.
 * Khi cập nhật, cột xe KHÔNG có trong file giữ nguyên giá trị hiện có (backend ghi đè cả bộ `values`).
 */
export async function importModelRows(
  parsed: ParsedModelImport,
  existing: ModelPeriodResponse[],
  /** danh mục xe — có thì khoá CHỦNG LOẠI XE cũ được bỏ khi MỌI xe của chủng loại đó đã có giá trị riêng (2026-12-05) */
  vehicles: ModelVehicle[] = [],
): Promise<{ updated: number; created: number }> {
  const keyOf = (area: number | null | undefined, cargo: number, from: string, to: string) => `${area ?? "all"}|${cargo}|${from.slice(0, 10)}|${to.slice(0, 10)}`;
  const byId = new Map(existing.map((r) => [r.id, r]));
  const byKey = new Map(existing.map((r) => [keyOf(r.excavationAreaId, r.cargoTypeId, r.effectiveFrom, r.effectiveTo), r]));

  const updates: { id: number; body: ModelImportItem["payload"] }[] = [];
  const creates: ModelImportItem["payload"][] = [];
  const touched = new Set<number>();
  for (const it of parsed.items) {
    let cur: ModelPeriodResponse | undefined;
    if (it.id !== null) {
      cur = byId.get(it.id);
      if (!cur) throw new Error(`ID ${it.id} không có trong danh sách hiện tại (đã bị xoá) — xoá ô ID để thêm như dòng mới.`);
    } else {
      cur = byKey.get(keyOf(it.payload.excavationAreaId, it.payload.cargoTypeId, it.payload.effectiveFrom, it.payload.effectiveTo));
    }
    if (!cur) {
      creates.push(it.payload);
      continue;
    }
    if (touched.has(cur.id)) continue;
    touched.add(cur.id);
    const values = { ...it.payload.values };
    Object.entries(cur.values ?? {}).forEach(([code, v]) => {
      if (it.fileVehicleCols.has(code) || values[code] !== undefined) return;
      // khoá chủng loại xe cũ: mọi xe của chủng loại đã có giá trị riêng → bỏ (không còn dùng tới, tránh hiện thừa cột)
      const ref = resolveColumn(code, vehicles);
      if (ref?.kind === "type" && ref.vehicles.every((c) => values[c] !== undefined)) return;
      values[code] = v;
    });
    updates.push({ id: cur.id, body: { ...it.payload, values } });
  }

  // Cập nhật tuần tự: backend kiểm tra chồng lấn từng bản ghi nên không chạy song song
  for (const u of updates) await api.put(`/model-periods/${u.id}`, u.body);
  if (creates.length) await api.post("/model-periods/bulk", creates);
  return { updated: updates.length, created: creates.length };
}
