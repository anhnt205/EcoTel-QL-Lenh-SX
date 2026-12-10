import api from "@/config/api.config";
import { loadXlsx } from "@/lib/xlsx";
import { downloadWorkbook, isoToExcelDate, type XlsxColumn } from "@/lib/excelBook";
import type { GridPage, GridRequest } from "@/modules/dataentry/shared/serverGrid";
import { variantConfigOf, type EntryConfig } from "./entryConfigs";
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
export async function recentEntries(slug: string): Promise<DeptEntry[]> {
  const g = (await api.post(`${base(slug)}/grid`, { fromDate: "2000-01-01", toDate: "2100-12-31", page: 0, size: 500 })).data?.data as GridPage<DeptEntry>;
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
export async function exportDeptExcel(config: EntryConfig, req: GridRequest, lookups: DeptLookups, fileName: string, selectedIds: number[] = []): Promise<ExportResult> {
  const cols = buildColumns(config);
  const rows: unknown[][] = [];
  const toRow = (cells: Record<string, string> | undefined, data: Record<string, unknown> | undefined) =>
    cols.map((c) => {
      const v = excelCellValue(c, cells, data);
      return c.kind === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? isoToExcelDate(v) : v;
    });
  const want = new Set(selectedIds);
  if (want.size > 0) {
    const found = new Set<number>();
    for (let page = 0; found.size < want.size && found.size < EXPORT_MAX_ROWS; page++) {
      const g = (await api.post(`${base(config.slug)}/grid`, { ...req, page, size: EXPORT_PAGE_SIZE })).data?.data as GridPage<DeptEntry>;
      if (!g?.rows?.length) break;
      const reports = new Map((g.reports ?? []).map((r) => [r.id, r]));
      for (const row of g.rows) {
        const id = entryIdOfRow(row.id);
        if (!want.has(id) || found.has(id)) continue;
        found.add(id);
        const rep = row.reportId != null ? reports.get(row.reportId) : undefined;
        rows.push([...toRow(row.cells, rep?.data ?? undefined), id]);
      }
      if (g.rows.length < EXPORT_PAGE_SIZE || (page + 1) * EXPORT_PAGE_SIZE >= (g.total ?? 0)) break;
    }
    const missing = [...want].filter((id) => !found.has(id));
    for (let i = 0; i < missing.length; i += 20) {
      const part = await Promise.all(missing.slice(i, i + 20).map((id) => getEntry(config.slug, id)));
      for (const e of part) rows.push([...toRow(cellsOfEntry(e), e.data ?? undefined), e.id]);
    }
  }
  const total = rows.length;

  const columns: XlsxColumn[] = [...cols.map((c) => {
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
  const guide: string[][] = [
    [`HƯỚNG DẪN NHẬP ${config.name.toUpperCase()}`],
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
  await downloadWorkbook(fileName, [{ name: "DuLieu", columns, rows, spareRows: 200, report: true }], guide);
  return { count: rows.length, total, truncated: false };
}

// ── Tải lên Excel ─────────────────────────────────────────────────────────────────────────────────────────────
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
  const sheet = wb.SheetNames.includes("DuLieu") ? "DuLieu" : wb.SheetNames[0];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(wb.Sheets[sheet], { defval: "" });
  const lookup = headerLookup(config);
  const known = raw.length ? Object.keys(raw[0]).filter((h) => lookup.has(normHeader(h))) : [];
  if (raw.length > 0 && known.length === 0) {
    return { rows: 0, created: 0, errors: [`File không đúng mẫu: không thấy cột nào của màn này (cần: ${buildColumns(config).map((c) => c.label).join(", ")}). Dùng nút Tải xuống để lấy file mẫu.`] };
  }
  const items: { line: number; id?: number; payload: DeptPayload; row: DeptRow; rowConfig: EntryConfig }[] = [];
  const errors: string[] = [];
  const idKey = raw.length ? Object.keys(raw[0]).find((h) => normHeader(h) === normHeader(ID_HEADER) || normHeader(h) === normHeader("Mã dòng") /* file tải xuống trước 2026-12-10 */) : undefined;
  const seenIds = new Set<number>();
  raw.forEach((rec, i) => {
    const { row: raw0, any } = rowFromExcelRecord(config, rec, lookup, lookups.ctx);
    const row = applyFormulas(config, overrideDerived(config, lookups.derive, raw0), lookups.ctx.factors);
    if (!any) return;
    const line = i + 2; // dòng 1 là tiêu đề
    // màn nhiều loại nhập: cột "Loại nhập" quyết định bộ trường để kiểm và lưu của từng dòng
    let rowConfig = config;
    if (config.variants?.length) {
      const typed = (row.entryType ?? "").trim().toLowerCase();
      const v = config.variants.find((x) => x.label.toLowerCase() === typed);
      if (!v) {
        errors.push(`Dòng ${line}: ${typed ? `Loại nhập «${row.entryType}» không có (chọn: ${config.variants.map((x) => x.label).join(" / ")})` : "thiếu Loại nhập"}`);
        return;
      }
      rowConfig = variantConfigOf(config, v.label);
    }
    let id: number | undefined;
    const idText = idKey ? String(rec[idKey] ?? "").trim() : "";
    if (idText !== "") {
      id = Number(idText);
      if (!Number.isInteger(id) || id <= 0) {
        errors.push(`Dòng ${line}: Mã chuyến «${idText}» không hợp lệ (để trống nếu là dòng mới)`);
        return;
      }
      if (seenIds.has(id)) {
        errors.push(`Dòng ${line}: Mã chuyến ${id} bị lặp trong file`);
        return;
      }
      seenIds.add(id);
    }
    const problems = rowProblems(rowConfig, row, lookups.ctx);
    if (problems.length) {
      errors.push(`Dòng ${line}: ${problems.map((p) => p.msg).join("; ")}`);
      return;
    }
    items.push({ line, id, row, rowConfig, payload: rowToPayload(rowConfig, row, lookups.ctx, shiftIdOf(lookups.rawShifts, row.shift)) });
  });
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
    return { rows: filled, created, updated, errors: [`Lưu thất bại sau ${created}/${fresh.length} dòng mới (các dòng sau dòng ${fresh[created]?.line ?? "?"} chưa lưu — đừng tải lại cả file): ${errMsg(err)}`] };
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
          updateErrors.push(`Dòng ${x.line}: không cập nhật được Mã chuyến ${x.id} — ${errMsg(err)}`);
        }
      }),
    );
    onProgress?.(created + updated, items.length);
  }
  return { rows: filled, created, updated, errors: updateErrors };
}
