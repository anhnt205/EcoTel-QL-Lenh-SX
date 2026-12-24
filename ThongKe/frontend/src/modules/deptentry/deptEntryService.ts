import api from "@/config/api.config";
import { loadXlsx } from "@/lib/xlsx";
import { downloadWorkbook, isoToExcelDate, saveWorkbook, type XlsxColumn } from "@/lib/excelBook";
import { daysInMonth, fillKhoanWorkbook, hasData, planKhoanImport, readKhoanSheets, type BookRead } from "./khoanWorkbook";
import { latestSheet, type SheetMachine } from "./sheetLogic";
import type { GridPage, GridRequest } from "@/modules/dataentry/shared/serverGrid";
import { ENTRY_CONFIGS, jobLabelData, variantConfigOf, variantFilter, withJobCols, type EntryConfig } from "./entryConfigs";
import { jobColsOfEntries, newJobCol } from "./coKhiLogic";
import { fetchDepartments } from "@/modules/dataentry/services/masterDataService";
import {
  BULK_BATCH,
  EXPORT_MAX_ROWS,
  EXPORT_PAGE_SIZE,
  cellsOfEntry,
  IMPORT_MAX_ROWS,
  buildColumns,
  chunk,
  overrideDerived,
  applyFormulas,
  hasComputed,
  applyComputed,
  deriveRequestOf,
  type DeriveRequestItem,
  type DeriveResultItem,
  excelCellValue,
  headerLookup,
  normHeader,
  rowFromExcelRecord,
  rowProblems,
  rowToPayload,
  shiftIdOf,
  type DeptEntry,
  type DeptRow,
  type DeptPayload,
} from "./entryLogic";
import type { DeptLookups } from "./deptSources";

/**
 * Gọi API nhập liệu phân xưởng `/dept-entries/{slug}` (hợp đồng với backend — 2026-12-09) + Tải xuống / Tải lên Excel ở trình duyệt.
 * Mọi hàm bọc ApiResponse → `res.data.data`.
 */
const base = (slug: string) => `/dept-entries/${slug}`;

export async function bulkCreate(slug: string, items: DeptPayload[]): Promise<DeptEntry[]> {
  return ((await api.post(`${base(slug)}/bulk`, items)).data?.data ?? []) as DeptEntry[];
}

/** Máy chủ tính các ô suy luận (Mô hình, Tỷ trọng, Tổng m3, Tổng tấn) cho các dòng đang nhập — chỉ có ở Sàng tuyển. */
export async function deriveRows(slug: string, items: DeriveRequestItem[]): Promise<DeriveResultItem[]> {
  const out: DeriveResultItem[] = [];
  for (const part of chunk(items, 500)) out.push(...(((await api.post(`${base(slug)}/derive`, part)).data?.data ?? []) as DeriveResultItem[]));
  return out;
}

/** Các bản ghi mới nhất (theo thứ tự mặc định của máy chủ) — dùng đổ lại danh sách máy của bảng ca gần nhất. */
export async function recentEntries(slug: string, filters?: Record<string, string[]>): Promise<DeptEntry[]> {
  const g = (await api.post(`${base(slug)}/grid`, { fromDate: "2000-01-01", toDate: "2100-12-31", page: 0, size: 500, ...(filters ? { filters } : {}) })).data?.data as GridPage<DeptEntry>;
  return g?.reports ?? [];
}

export async function getEntry(slug: string, id: number): Promise<DeptEntry> {
  return (await api.get(`${base(slug)}/${id}`)).data?.data as DeptEntry;
}

export async function updateEntry(slug: string, id: number, payload: DeptPayload): Promise<DeptEntry> {
  return (await api.put(`${base(slug)}/${id}`, payload)).data?.data as DeptEntry;
}

/** Xoá nhiều bản ghi (chia lô cho an toàn); trả số bản ghi đã gửi xoá. */
export async function deleteEntries(slug: string, ids: number[]): Promise<number> {
  for (const part of chunk(ids, 500)) await api.delete(`${base(slug)}/bulk`, { data: { ids: part } });
  return ids.length;
}

/** Id số của dòng bảng ("e_12" → 12). */
export const entryIdOfRow = (rowId: string): number => Number(String(rowId).replace(/^e_/, ""));

/** Cột đầu của file Excel: mã dòng nhập. Có mã = Tải lên CẬP NHẬT dòng đó; để trống = THÊM MỚI (như "Mã chuyến" của Khai thác). */
export const ID_HEADER = "Mã chuyến";

// ── Tải xuống Excel ───────────────────────────────────────────────────────────────────────────────────────────
export interface ExportResult {
  count: number;
  total: number;
  /** có nhiều dòng hơn giới hạn → file chỉ có phần đầu */
  truncated: boolean;
}

/**
 * Tải xuống Excel — LÀM NHƯ KHAI THÁC (2026-12-10, chủ dự án: "file Tải xuống Sàng tuyển tiêu thụ làm tương tự khai thác"): có dòng đang TICK
 * → file chỉ gồm các dòng đó (theo thứ tự bảng đang xem); KHÔNG tick gì → file TRỐNG chỉ có tiêu đề cột + ô chọn (mẫu để Tải lên).
 * Dòng tick nằm trong bộ lọc đang xem được lấy qua `/grid` (`req`: khoảng ngày, Ca, tìm kiếm, lọc cột, sắp xếp; 1.000 dòng/trang); dòng tick
 * nhưng không còn trong bộ lọc (đổi lọc sau khi tick) được tải riêng theo mã.
 */
export async function exportDeptExcel(baseConfig: EntryConfig, req: GridRequest, lookups: DeptLookups, fileName: string, selectedIds: number[] = [], all = false): Promise<ExportResult> {
  // lấy dòng trước, dựng cột sau: Cơ khí cầu đường thêm các cột giờ THÊM có trong các dòng xuất (withJobCols)
  const picked: { cells: Record<string, string> | undefined; data: Record<string, unknown> | undefined; id: number }[] = [];
  const toRow = (cells: Record<string, string> | undefined, data: Record<string, unknown> | undefined, id: number) => void picked.push({ cells, data, id });
  const want = new Set(selectedIds);
  if (all) {
    // "Tải xuống (Tất cả)": mọi dòng khớp bộ lọc của bảng (đúng thứ tự bảng), duyệt từng trang 1000 dòng, tối đa EXPORT_MAX_ROWS
    for (let page = 0; picked.length < EXPORT_MAX_ROWS; page++) {
      const g = (await api.post(`${base(baseConfig.slug)}/grid`, { ...req, page, size: EXPORT_PAGE_SIZE })).data?.data as GridPage<DeptEntry>;
      if (!g?.rows?.length) break;
      const reports = new Map((g.reports ?? []).map((r) => [r.id, r]));
      for (const row of g.rows) {
        const id = entryIdOfRow(row.id);
        if (!Number.isFinite(id) || id <= 0) continue;
        const rep = row.reportId != null ? reports.get(row.reportId) : undefined;
        toRow(row.cells, rep?.data ?? undefined, id);
      }
      if (g.rows.length < EXPORT_PAGE_SIZE || (page + 1) * EXPORT_PAGE_SIZE >= (g.total ?? 0)) break;
    }
  } else if (want.size > 0) {
    const found = new Set<number>();
    for (let page = 0; found.size < want.size && found.size < EXPORT_MAX_ROWS; page++) {
      const g = (await api.post(`${base(baseConfig.slug)}/grid`, { ...req, page, size: EXPORT_PAGE_SIZE })).data?.data as GridPage<DeptEntry>;
      if (!g?.rows?.length) break;
      const reports = new Map((g.reports ?? []).map((r) => [r.id, r]));
      for (const row of g.rows) {
        const id = entryIdOfRow(row.id);
        if (!want.has(id) || found.has(id)) continue;
        found.add(id);
        const rep = row.reportId != null ? reports.get(row.reportId) : undefined;
        toRow(row.cells, rep?.data ?? undefined, id);
      }
      if (g.rows.length < EXPORT_PAGE_SIZE || (page + 1) * EXPORT_PAGE_SIZE >= (g.total ?? 0)) break;
    }
    const missing = [...want].filter((id) => !found.has(id));
    for (let i = 0; i < missing.length; i += 20) {
      const part = await Promise.all(missing.slice(i, i + 20).map((id) => getEntry(baseConfig.slug, id)));
      for (const e of part) toRow(cellsOfEntry(e), e.data ?? undefined, e.id);
    }
  }
  const config = baseConfig.monthGrid ? withJobCols(baseConfig, jobColsOfEntries(picked.map((p) => p.data ?? p.cells))) : baseConfig;
  const cols = buildColumns(config);
  const rows: unknown[][] = picked.map((p) => [
    ...cols.map((c) => {
      const v = excelCellValue(c, p.cells, p.data);
      return c.kind === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? isoToExcelDate(v) : v;
    }),
    p.id,
  ]);
  const total = rows.length;
  // màn nhiều loại nhập (Sàng tuyển): mỗi loại một sheet tên đúng loại (2026-12-16, chủ dự án: "tạo luôn 2 sheet Nhập chuyển tải và
  // Nhập Than SX & SPNT"); dòng đang tick (của tab đang xem) nằm ở sheet của loại đó, sheet kia trống để nhập
  const parent = variantParentOf(config);
  if (parent) {
    const sheets = (parent.variants ?? []).map((v) => {
      const vc = variantConfigOf(parent, v.label);
      return { name: v.label, columns: dataColumns(vc, lookups), rows: v.label === config.variantLabel ? rows : [], spareRows: 200, report: true };
    });
    const guide = (parent.variants ?? []).flatMap((v, i) => [...(i ? [[], []] : []), ...guideRows(variantConfigOf(parent, v.label), `SHEET «${v.label.toUpperCase()}»`)]);
    await downloadWorkbook(fileName, sheets, [...guide, [], ["- File có một sheet cho mỗi loại nhập; Tải lên đọc cả các sheet, mỗi sheet lưu đúng loại nhập theo tên sheet (đừng đổi tên sheet)."]]);
    return { count: rows.length, total, truncated: false };
  }
  await downloadWorkbook(fileName, [{ name: "DuLieu", columns: dataColumns(config, lookups), rows, spareRows: 200, report: true }], guideRows(config, config.name.toUpperCase()));
  return { count: rows.length, total, truncated: false };
}

/** Màn gốc nhiều loại nhập của một cấu hình loại (variantConfigOf), vd "Nhập chuyển tải" → Sàng tuyển tiêu thụ. */
function variantParentOf(config: EntryConfig): EntryConfig | undefined {
  if (!config.variantLabel) return undefined;
  // màn có bảng ca riêng từng loại (Khoan) thì mỗi loại một file riêng — không gộp sheet
  const p = ENTRY_CONFIGS.find((c) => c.slug === config.slug && (c.variants?.length ?? 0) > 1 && !c.sheet);
  return p?.variants?.some((v) => v.label === config.variantLabel) ? p : undefined;
}

/** Cột của sheet dữ liệu (kiểu báo cáo như Khai thác) + cột ẩn Mã chuyến ở cuối. */
function dataColumns(config: EntryConfig, lookups: DeptLookups): XlsxColumn[] {
  const cols = buildColumns(config);
  return [...cols.map((c) => {
    const col: XlsxColumn = {
      header: c.label,
      width: Math.max(c.label.length + 4, Math.round(c.w / 7)),
      kind: c.kind === "num" || c.kind === "year" || c.kind === "month" || c.kind === "day" ? "number" : c.kind === "date" ? "date" : "text",
      required: !!c.req,
      // cột tự tính (Trọng tải TT, Tổng m3, Tổng tấn…): tô xám + khoá gõ như file Khai thác; Tải lên bỏ qua giá trị, máy chủ tính lại
      ...(c.derived ? { info: true, locked: true, lockedError: "Không sửa ô này — phần mềm tự tính khi lưu." } : {}),
    };
    if (c.kind === "shift") {
      col.list = lookups.ctx.shifts.map((o) => o.label);
      col.strict = false;
    } else if (c.kind === "combo") {
      const list = lookups.ctx.opts[c.key]?.map((o) => o.label);
      if (list?.length) {
        col.list = list;
        // mỗi danh mục một sheet riêng (Mã | Tên) như Khai thác; ô chọn theo MÃ
        col.catalog = (lookups.ctx.opts[c.key] ?? []).map((o) => ({ code: o.value, name: o.label.startsWith(`${o.value} - `) ? o.label.slice(o.value.length + 3) : o.label }));
        col.strict = false; // ô ghi MÃ, danh sách "mã - tên": gõ mã vẫn hợp lệ
        col.hint = "Chọn MÃ trong danh sách (xem sheet cùng tên cột) hoặc gõ MÃ.";
      }
    } else if (c.kind === "check") {
      col.list = ["Có", "Không"];
    } else if (c.kind === "date") col.hint = "Dạng dd/MM/yyyy.";
    return col;
  }), { header: ID_HEADER, width: 11, kind: "number", required: false, hidden: true, info: true, locked: true, hint: "Có mã = Tải lên cập nhật dòng này; để trống = thêm mới. Đừng sửa mã." }];
}

/** Các dòng sheet HuongDan cho một bộ cột. */
function guideRows(config: EntryConfig, title: string): string[][] {
  const cols = buildColumns(config);
  return [
    [`HƯỚNG DẪN NHẬP ${title}`],
    [],
    ["Cột", "Bắt buộc", "Ghi chú"],
    [ID_HEADER, "Không", "Cột ẨN: có mã = cập nhật dòng đã nhập; để trống = thêm dòng mới. Đừng sửa mã."],
    ...cols.map((c) => [
      c.label,
      c.req ? "Có" : "Không",
      c.kind === "combo" ? "Chọn trong danh sách (mã - tên) hoặc gõ MÃ" : c.kind === "shift" ? "Chọn ca (1, 2, 3…)" : c.kind === "num" ? "Nhập số" : c.kind === "date" ? "Ngày dạng dd/MM/yyyy" : c.kind === "check" ? "Có / Không" : c.kind === "year" || c.kind === "month" || c.kind === "day" ? "Nhập số" : "Nhập tự do",
    ]),
    [],
    ["Lưu ý:"],
    ["- Giữ nguyên dòng tiêu đề, không đổi tên cột. Tiêu đề màu cam là cột bắt buộc."],
    ["- Tải lên: dòng CÓ cột Mã chuyến thì CẬP NHẬT dòng đó, dòng để trống Mã chuyến thì THÊM MỚI. Dòng bị bỏ khỏi file không bị xoá."],
    ["- Có dòng lỗi thì hệ thống báo đúng số dòng và KHÔNG lưu dòng nào — sửa file rồi tải lên lại."],
  ];
}

// ── Công trường Khoan: file theo mẫu "mỗi ngày một sheet" ─────────────────────────────────────────────────────
const errMsg = (err: unknown) => (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ");

/** Các ngày (yyyy-MM-dd, mới nhất trước) có số liệu trong khoảng — máy chủ trả giá trị riêng của cột `date`, không tải bản ghi. */
export async function datesWithData(slug: string, fromDate: string, toDate: string, filters?: Record<string, string[]>): Promise<string[]> {
  const v = (await api.post(`${base(slug)}/grid/values`, { fromDate, toDate, column: "date", ...(filters ? { filters } : {}) })).data?.data as { values?: string[] } | undefined;
  return (v?.values ?? []).filter((s) => /^\d{4}-\d{2}-\d{2}$/.test(s)).sort((a, b) => (a < b ? 1 : -1));
}

/**
 * Người nhập của từng ngày có số liệu (2026-12-24, chủ dự án: "hiển thị người nhập cho tôi"): máy chủ trả các cặp "yyyy-MM-dd|người nhập" (cột
 * dateEnteredBy, grid/values) — không tải bản ghi. Quá giới hạn số giá trị của một lần hỏi thì hỏi lại theo từng tháng.
 */
export async function enteredByOfDays(slug: string, fromDate: string, toDate: string, filters?: Record<string, string[]>): Promise<Map<string, string[]>> {
  const ask = async (from: string, to: string) =>
    (await api.post(`${base(slug)}/grid/values`, { fromDate: from, toDate: to, column: "dateEnteredBy", ...(filters ? { filters } : {}) })).data?.data as
      | { values?: string[]; truncated?: boolean }
      | undefined;
  let pairs: string[] = [];
  const whole = await ask(fromDate, toDate);
  if (!whole?.truncated) pairs = whole?.values ?? [];
  else {
    const year = fromDate.slice(0, 4);
    for (let m = 1; m <= 12; m++) {
      const mm = String(m).padStart(2, "0");
      const last = new Date(Number(year), m, 0).getDate();
      pairs.push(...((await ask(`${year}-${mm}-01`, `${year}-${mm}-${last}`))?.values ?? []));
    }
  }
  return groupEnteredBy(pairs);
}

/** "yyyy-MM-dd|tên" → ngày → các tên (bỏ tên trống, không trùng, sắp theo vần). */
export function groupEnteredBy(pairs: string[]): Map<string, string[]> {
  const out = new Map<string, string[]>();
  for (const p of pairs) {
    const i = p.indexOf("|");
    if (i !== 10) continue;
    const day = p.slice(0, 10);
    const name = p.slice(11).trim();
    const list = out.get(day) ?? [];
    if (name && !list.includes(name)) list.push(name);
    out.set(day, list);
  }
  for (const list of out.values()) list.sort((a, b) => a.localeCompare(b, "vi"));
  return out;
}

/** Mọi bản ghi trong khoảng ngày (đọc từng trang 1.000 dòng). */
/** Mẫu bố cục dùng chung (máy chủ: KhoanLayoutController, 2026-12-17) — chỉ Khoan có; null = chưa lưu mẫu. */
export async function getSharedLayout(slug: string, name: string): Promise<string | null> {
  return ((await api.get(`${base(slug)}/layout/${name}`)).data?.data?.value as string | null) ?? null;
}
export async function putSharedLayout(slug: string, name: string, value: string | null): Promise<void> {
  await api.put(`${base(slug)}/layout/${name}`, { value });
}

export async function entriesBetween(slug: string, fromDate: string, toDate: string, filters?: Record<string, string[]>): Promise<DeptEntry[]> {
  const out = new Map<number, DeptEntry>();
  for (let page = 0; out.size < EXPORT_MAX_ROWS; page++) {
    const g = (await api.post(`${base(slug)}/grid`, { fromDate, toDate, page, size: EXPORT_PAGE_SIZE, ...(filters ? { filters } : {}) })).data?.data as GridPage<DeptEntry>;
    for (const e of g?.reports ?? []) out.set(e.id, e);
    // dừng theo SỐ DÒNG THỰC NHẬN (máy chủ có thể trả trang nhỏ hơn cỡ xin) — không tự suy theo cỡ trang đã xin
    const got = g?.rows?.length ?? 0;
    if (!got || got < EXPORT_PAGE_SIZE || (page + 1) * EXPORT_PAGE_SIZE >= (g.total ?? 0)) break;
  }
  return [...out.values()];
}

const machinesOf = (config: EntryConfig, lookups: DeptLookups): SheetMachine[] =>
  (lookups.ctx.opts[config.sheet!.machineField] ?? []).map((o) => ({ value: o.value, group: lookups.derive[config.sheet!.groupField]?.get(o.value.toLowerCase()) ?? "" }));

/** Tải xuống một tháng: mỗi ngày một sheet, đã điền số liệu đang có, kèm hai sheet cộng tháng. Trả số bản ghi đã đưa vào file. */
export async function exportKhoanMonth(config: EntryConfig, year: number, month: number, lookups: DeptLookups): Promise<number> {
  const mm = String(month).padStart(2, "0");
  const [ExcelJS, entries, recent] = await Promise.all([
    import("exceljs").then((m) => m.default),
    entriesBetween(config.slug, `${year}-${mm}-01`, `${year}-${mm}-${daysInMonth(year, month)}`, variantFilter(config)),
    recentEntries(config.slug, variantFilter(config)),
  ]);
  const wb = new ExcelJS.Workbook();
  fillKhoanWorkbook(wb, config, {
    year,
    month,
    shifts: lookups.ctx.shifts.map((o) => o.value),
    machines: machinesOf(config, lookups),
    latest: latestSheet(recent),
    entries,
    factors: lookups.ctx.factors ?? new Map(),
  });
  await saveWorkbook(wb, `${config.filePrefix}_T${mm}-${year}.xlsx`);
  return entries.length;
}

/** Tải lên file mỗi ngày một sheet: thêm / cập nhật đúng ngày, ca, máy. Có lỗi thì không lưu dòng nào. */
async function importKhoanBook(config: EntryConfig, read: BookRead, lookups: DeptLookups, onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  const fail = (rows: number, errors: string[]): ImportResult => ({ rows, created: 0, errors });
  const data = read.lines.filter(hasData);
  if (read.unknown.length) return fail(data.length, [...new Set(read.unknown.map((u) => `Máy không có trong danh mục: ${u.replace(/ \(sheet [^)]*\)$/, "")}`))]);
  if (!data.length) return fail(0, ["File không có dòng nào có số liệu."]);
  if (data.length > IMPORT_MAX_ROWS) return fail(data.length, [`File có ${data.length.toLocaleString("vi-VN")} dòng — mỗi lần tải lên tối đa ${IMPORT_MAX_ROWS.toLocaleString("vi-VN")} dòng.`]);
  const dates = read.lines.map((l) => l.date).sort();
  const existing = await entriesBetween(config.slug, dates[0], dates[dates.length - 1], variantFilter(config));
  const plan = planKhoanImport(config, read.lines, existing, lookups.ctx, (name) => shiftIdOf(lookups.rawShifts, name));
  if (plan.errors.length) return fail(data.length, plan.errors);

  const total = plan.creates.length + plan.updates.length;
  let created = 0;
  let updated = 0;
  try {
    for (const part of chunk(plan.creates, BULK_BATCH)) {
      await bulkCreate(config.slug, part);
      created += part.length;
      onProgress?.(created, total);
    }
  } catch (err) {
    return { rows: data.length, created, updated, errors: [`Lưu thất bại sau ${created}/${plan.creates.length} dòng mới: ${errMsg(err)}. Tải lại cùng file được, dòng đã lưu không bị thêm lần nữa.`] };
  }
  const errors: string[] = [];
  for (const part of chunk(plan.updates, 10)) {
    await Promise.all(
      part.map(async (u) => {
        try {
          await updateEntry(config.slug, u.id, u.payload);
          updated++;
        } catch (err) {
          errors.push(`${u.label}: không cập nhật được — ${errMsg(err)}`);
        }
      }),
    );
    onProgress?.(created + updated, total);
  }
  return { rows: data.length, created, updated, errors };
}

// ── Tải lên Excel ─────────────────────────────────────────────────────────────────────────────────────────────
/** Cơ khí cầu đường: tiêu đề cột của mẫu cũ (trước 2026-12-16 lần 2) → khoá, để file đã tải về trước đó vẫn đọc được. */
const CO_KHI_ALIASES: [string, string][] = [
  ["Khai thác 1", "kt1"],
  ["Khai thác 2", "kt2"],
  ["Khai thác 3", "kt3"],
  ["STTT số 1", "sttt"],
  ["Khoan", "khoan"],
  ["PV đơn vị #", "pvOther"],
];

/**
 * Cơ khí cầu đường — Tải lên: cột lạ trong file (không phải cột của màn, không phải tên cũ) là CỘT GIỜ THÊM: tiêu đề trùng mã một
 * đơn vị trong danh mục → cột đơn vị, còn lại → cột công việc (như bảng tháng). Cột thêm đã có ở bảng đang xem (cùng tên) dùng lại
 * khoá cũ — `config` đã gồm các cột đó (withJobCols ở trang).
 */
async function coKhiImportConfig(config: EntryConfig, headers: string[]): Promise<EntryConfig> {
  const lookup = headerLookup(config);
  const skip = new Set([ID_HEADER, "Mã dòng", ...CO_KHI_ALIASES.map(([a]) => a)].map(normHeader));
  const unknown = [...new Set(headers.map((h) => String(h ?? "").replace(/\s+/g, " ").trim()))].filter(
    (h) => h && !h.startsWith("__EMPTY") && !lookup.has(normHeader(h)) && !skip.has(normHeader(h)),
  );
  if (!unknown.length) return config;
  const units = new Set((await fetchDepartments()).map((d) => normHeader(d.code ?? "")).filter(Boolean));
  const taken = config.fields.map((f) => f.key);
  const jobs = unknown.map((label) => {
    const j = newJobCol(units.has(normHeader(label)) ? "unit" : "work", label, taken);
    taken.push(j.key);
    return j;
  });
  return withJobCols(config, jobs);
}

export interface ImportResult {
  /** số dòng có dữ liệu trong file */
  rows: number;
  /** số dòng đã lưu (thêm mới) */
  created: number;
  /** số dòng đã cập nhật (dòng có cột Mã chuyến) */
  updated?: number;
  /** lỗi từng dòng (không lưu gì) hoặc thông báo lỗi lô lưu */
  errors: string[];
}

/**
 * Tải lên Excel: đọc sheet "DuLieu" (không có thì sheet đầu) THEO TIÊU ĐỀ cột (không theo vị trí), kiểm từng dòng như biểu Tạo mới
 * (số, ngày, ô chọn theo danh mục…). Có dòng lỗi → báo "Dòng N: …" và KHÔNG lưu gì; không lỗi → gửi `/bulk` theo lô 200 dòng.
 * `onProgress(đã lưu, tổng)` gọi sau mỗi lô.
 */
export async function importDeptExcel(config: EntryConfig, file: File, lookups: DeptLookups, onProgress?: (done: number, total: number) => void): Promise<ImportResult> {
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  if (config.sheet?.monthBook) {
    // sheet ẩn bỏ qua; mỗi ô thành chữ để đọc các bảng ca
    const sheets = wb.SheetNames.filter((_, i) => !wb.Workbook?.Sheets?.[i]?.Hidden).map((name) => ({
      name,
      grid: XLSX.utils
        .sheet_to_json<unknown[]>(wb.Sheets[name], { header: 1, defval: "", raw: true, blankrows: true, range: 0 })
        .map((line) => Array.from(line, (v) => String(v ?? "").replace(/\s+/g, " ").trim())),
    }));
    const read = readKhoanSheets(config, sheets, machinesOf(config, lookups));
    if (read.found) return importKhoanBook(config, read, lookups, onProgress);
  }
  // màn nhiều loại nhập (Sàng tuyển): file Tải xuống có một sheet cho mỗi loại, tên sheet = tên loại → đọc mọi sheet đó, mỗi sheet lưu
  // theo bộ trường của loại; file cũ một sheet ("DuLieu") vẫn đọc như trước theo loại đang xem
  const parent = variantParentOf(config);
  const typed = parent ? (parent.variants ?? []).filter((v) => wb.SheetNames.includes(v.label)) : [];
  const parts: { sheet: string; cfg: EntryConfig; where: (line: number) => string }[] = typed.length
    ? typed.map((v) => ({ sheet: v.label, cfg: variantConfigOf(parent as EntryConfig, v.label), where: (line: number) => `Sheet «${v.label}» dòng ${line}` }))
    : [{ sheet: wb.SheetNames.includes("DuLieu") ? "DuLieu" : wb.SheetNames[0], cfg: config, where: (line: number) => `Dòng ${line}` }];
  const items: { line: string; id?: number; payload: DeptPayload; row: DeptRow; rowConfig: EntryConfig }[] = [];
  const errors: string[] = [];
  const seenIds = new Set<number>();
  for (const part of parts) {
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[part.sheet], { defval: "" });
  const cfg = part.cfg.monthGrid ? await coKhiImportConfig(part.cfg, raw.length ? Object.keys(raw[0]) : []) : part.cfg;
  const lookup = headerLookup(cfg);
  if (cfg.monthGrid) for (const [alias, key] of CO_KHI_ALIASES) if (!lookup.has(normHeader(alias))) lookup.set(normHeader(alias), key);
  const known = raw.length ? Object.keys(raw[0]).filter((h) => lookup.has(normHeader(h))) : [];
  if (raw.length > 0 && known.length === 0) {
    return { rows: 0, created: 0, errors: [`File không đúng mẫu${typed.length ? ` (sheet «${part.sheet}»)` : ""}: không thấy cột nào của màn này (cần: ${buildColumns(cfg).map((c) => c.label).join(", ")}). Dùng nút Tải xuống để lấy file mẫu.`] };
  }
  const idKey = raw.length ? Object.keys(raw[0]).find((h) => normHeader(h) === normHeader(ID_HEADER) || normHeader(h) === normHeader("Mã dòng") /* file tải xuống trước 2026-12-10 */) : undefined;
  raw.forEach((rec, i) => {
    const { row: raw0, any } = rowFromExcelRecord(cfg, rec, lookup, lookups.ctx);
    const row = applyFormulas(cfg, overrideDerived(cfg, lookups.derive, raw0), lookups.ctx.factors);
    if (!any) return;
    const line = part.where(i + 2); // dòng 1 là tiêu đề
    // màn nhiều loại nhập: cột "Loại nhập" quyết định bộ trường để kiểm và lưu của từng dòng
    let rowConfig = cfg;
    if (cfg.variants?.length) {
      const typedType = (row.entryType ?? "").trim().toLowerCase();
      const v = cfg.variants.find((x) => x.label.toLowerCase() === typedType);
      if (!v) {
        errors.push(`${line}: ${typedType ? `Loại nhập «${row.entryType}» không có (chọn: ${cfg.variants.map((x) => x.label).join(" / ")})` : "thiếu Loại nhập"}`);
        return;
      }
      rowConfig = variantConfigOf(cfg, v.label);
    }
    let id: number | undefined;
    const idText = idKey ? String(rec[idKey] ?? "").trim() : "";
    if (idText !== "") {
      id = Number(idText);
      if (!Number.isInteger(id) || id <= 0) {
        errors.push(`${line}: Mã chuyến «${idText}» không hợp lệ (để trống nếu là dòng mới)`);
        return;
      }
      if (seenIds.has(id)) {
        errors.push(`${line}: Mã chuyến ${id} bị lặp trong file`);
        return;
      }
      seenIds.add(id);
    }
    const problems = rowProblems(rowConfig, row, lookups.ctx);
    if (problems.length) {
      errors.push(`${line}: ${problems.map((p) => p.msg).join("; ")}`);
      return;
    }
    const payload = rowToPayload(rowConfig, row, lookups.ctx, shiftIdOf(lookups.rawShifts, row.shift));
    Object.assign(payload.data, jobLabelData(rowConfig, payload.data)); // Cơ khí: tên cột thêm / cột đã đổi tên lưu kèm dòng
    items.push({ line, id, row, rowConfig, payload });
  });
  }
  const filled = items.length + errors.length;
  if (filled > IMPORT_MAX_ROWS) return { rows: filled, created: 0, errors: [`File có ${filled.toLocaleString("vi-VN")} dòng — mỗi lần tải lên tối đa ${IMPORT_MAX_ROWS.toLocaleString("vi-VN")} dòng. Chia file rồi tải lên từng phần.`] };
  if (errors.length) return { rows: filled, created: 0, errors };
  if (!items.length) return { rows: 0, created: 0, errors: ["File không có dòng dữ liệu nào."] };

  // Ô máy chủ tính (Mô hình, Tỷ trọng, Tổng…): chỉ đọc nên GIÁ TRỊ TRONG FILE BỊ BỎ QUA, tính lại theo đúng danh mục như khi nhập tay
  const needCompute = items.filter((x) => hasComputed(x.rowConfig));
  if (needCompute.length) {
    try {
      const res = await deriveRows(config.slug, needCompute.map((x) => deriveRequestOf(x.row, x.rowConfig)));
      needCompute.forEach((x, i) => {
        x.payload = rowToPayload(x.rowConfig, applyComputed(x.rowConfig, x.row, res[i]), lookups.ctx, shiftIdOf(lookups.rawShifts, x.row.shift));
      });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ");
      return { rows: filled, created: 0, errors: [`Không tính được Mô hình / Tỷ trọng / Tổng cho file (chưa lưu dòng nào): ${msg}`] };
    }
  }

  const errMsg = (err: unknown) => (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ");
  const fresh = items.filter((x) => x.id === undefined);
  const existing = items.filter((x) => x.id !== undefined);
  let created = 0;
  let updated = 0;
  try {
    for (const part of chunk(fresh, BULK_BATCH)) {
      await bulkCreate(config.slug, part.map((x) => x.payload));
      created += part.length;
      onProgress?.(created + updated, items.length);
    }
  } catch (err) {
    return { rows: filled, created, updated, errors: [`Lưu thất bại sau ${created}/${fresh.length} dòng mới (các dòng từ ${fresh[created]?.line ?? "?"} chưa lưu — đừng tải lại cả file): ${errMsg(err)}`] };
  }
  // dòng có Mã chuyến → cập nhật từng dòng (song song 10 dòng một lượt); lỗi từng dòng được gom lại, các dòng khác vẫn lưu
  const updateErrors: string[] = [];
  for (const part of chunk(existing, 10)) {
    await Promise.all(
      part.map(async (x) => {
        try {
          await updateEntry(config.slug, x.id as number, x.payload);
          updated++;
        } catch (err) {
          updateErrors.push(`${x.line}: không cập nhật được Mã chuyến ${x.id} — ${errMsg(err)}`);
        }
      }),
    );
    onProgress?.(created + updated, items.length);
  }
  return { rows: filled, created, updated, errors: updateErrors };
}
