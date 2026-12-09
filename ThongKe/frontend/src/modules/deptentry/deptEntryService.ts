import api from "@/config/api.config";
import { loadXlsx } from "@/lib/xlsx";
import { downloadWorkbook, isoToExcelDate, type XlsxColumn } from "@/lib/excelBook";
import type { GridPage, GridRequest } from "@/modules/dataentry/shared/serverGrid";
import { variantConfigOf, type EntryConfig } from "./entryConfigs";
import {
  BULK_BATCH,
  EXPORT_MAX_ROWS,
  EXPORT_PAGE_SIZE,
  IMPORT_MAX_ROWS,
  buildColumns,
  chunk,
  overrideDerived,
  hasComputed,
  applyComputed,
  deriveRequestOf,
  type DeriveRequestItem,
  type SummaryResult,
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

/** Sản lượng đã GOM tại máy chủ cho tab "Sản lượng" (khoảng ngày tối đa 93 ngày; ĐVQL máy / Số xe rỗng = tất cả). */
export async function fetchSummary(
  slug: string,
  body: { fromDate: string; toDate: string; excavatorDepts: string[]; vehicleNos: string[] },
): Promise<SummaryResult> {
  return ((await api.post(`${base(slug)}/summary`, body)).data?.data ?? { lines: [], excavatorDeptOptions: [], vehicleNoOptions: [] }) as SummaryResult;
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

// ── Tải xuống Excel ───────────────────────────────────────────────────────────────────────────────────────────
export interface ExportResult {
  count: number;
  total: number;
  /** có nhiều dòng hơn giới hạn → file chỉ có phần đầu */
  truncated: boolean;
}

/**
 * Tải xuống Excel theo ĐÚNG bộ lọc đang xem (`req` của bảng: khoảng ngày, Ca, tìm kiếm, lọc cột, sắp xếp): lấy lần lượt từng trang
 * `/grid` (1.000 dòng/trang, tối đa 50.000 dòng) rồi ghi file với tiêu đề cột đúng như bảng. Không có dòng nào → file trống chỉ có
 * tiêu đề + ô chọn (làm mẫu để Tải lên).
 */
export async function exportDeptExcel(config: EntryConfig, req: GridRequest, lookups: DeptLookups, fileName: string): Promise<ExportResult> {
  const cols = buildColumns(config);
  const rows: unknown[][] = [];
  let total = 0;
  for (let page = 0; rows.length < EXPORT_MAX_ROWS; page++) {
    const g = (await api.post(`${base(config.slug)}/grid`, { ...req, page, size: EXPORT_PAGE_SIZE })).data?.data as GridPage<DeptEntry>;
    total = g?.total ?? 0;
    if (!g?.rows?.length) break;
    const reports = new Map((g.reports ?? []).map((r) => [r.id, r]));
    for (const row of g.rows) {
      const rep = row.reportId != null ? reports.get(row.reportId) : undefined;
      rows.push(
        cols.map((c) => {
          const v = excelCellValue(c, row.cells, rep?.data ?? undefined);
          return c.kind === "date" && typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) ? isoToExcelDate(v) : v;
        }),
      );
    }
    if (rows.length >= total || g.rows.length < EXPORT_PAGE_SIZE) break;
  }
  if (rows.length > EXPORT_MAX_ROWS) rows.length = EXPORT_MAX_ROWS;

  const columns: XlsxColumn[] = cols.map((c) => {
    const col: XlsxColumn = {
      header: c.label,
      width: Math.max(c.label.length + 4, Math.round(c.w / 7)),
      kind: c.kind === "num" || c.kind === "year" || c.kind === "month" || c.kind === "day" ? "number" : c.kind === "date" ? "date" : "text",
      required: !!c.req,
    };
    if (c.kind === "shift") {
      col.list = lookups.ctx.shifts.map((o) => o.label);
      col.strict = false;
    } else if (c.kind === "combo") {
      const list = lookups.ctx.opts[c.key]?.map((o) => o.label);
      if (list?.length) {
        col.list = list;
        col.strict = false; // ô ghi MÃ, danh sách "mã - tên": gõ mã vẫn hợp lệ
        col.hint = "Chọn trong danh sách (mã - tên) hoặc gõ MÃ.";
      }
    } else if (c.kind === "check") {
      col.list = ["Có", "Không"];
    } else if (c.kind === "date") col.hint = "Dạng dd/MM/yyyy.";
    return col;
  });
  const guide: string[][] = [
    [`HƯỚNG DẪN NHẬP ${config.name.toUpperCase()}`],
    [],
    ["Cột", "Bắt buộc", "Ghi chú"],
    ...cols.map((c) => [
      c.label,
      c.req ? "Có" : "Không",
      c.kind === "combo" ? "Chọn trong danh sách (mã - tên) hoặc gõ MÃ" : c.kind === "shift" ? "Chọn ca (1, 2, 3…)" : c.kind === "num" ? "Nhập số" : c.kind === "date" ? "Ngày dạng dd/MM/yyyy" : c.kind === "check" ? "Có / Không" : c.kind === "year" || c.kind === "month" || c.kind === "day" ? "Nhập số" : "Nhập tự do",
    ]),
    [],
    ["Lưu ý:"],
    ["- Giữ nguyên dòng tiêu đề, không đổi tên cột. Tiêu đề màu cam là cột bắt buộc."],
    ["- Tải lên luôn THÊM MỚI các dòng trong file (không cập nhật dòng đã có) — muốn sửa dòng đã nhập thì dùng nút Chỉnh sửa trên màn hình."],
    ["- Có dòng lỗi thì hệ thống báo đúng số dòng và KHÔNG lưu dòng nào — sửa file rồi tải lên lại."],
  ];
  await downloadWorkbook(fileName, [{ name: "DuLieu", columns, rows, spareRows: 200, freezeCols: 4 }], guide);
  return { count: rows.length, total, truncated: total > EXPORT_MAX_ROWS };
}

// ── Tải lên Excel ─────────────────────────────────────────────────────────────────────────────────────────────
export interface ImportResult {
  /** số dòng có dữ liệu trong file */
  rows: number;
  /** số dòng đã lưu */
  created: number;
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
  const items: { line: number; payload: DeptPayload; row: DeptRow; rowConfig: EntryConfig }[] = [];
  const errors: string[] = [];
  raw.forEach((rec, i) => {
    const { row: raw0, any } = rowFromExcelRecord(config, rec, lookup, lookups.ctx);
    const row = overrideDerived(config, lookups.derive, raw0);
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
    const problems = rowProblems(rowConfig, row, lookups.ctx);
    if (problems.length) {
      errors.push(`Dòng ${line}: ${problems.map((p) => p.msg).join("; ")}`);
      return;
    }
    items.push({ line, row, rowConfig, payload: rowToPayload(rowConfig, row, lookups.ctx, shiftIdOf(lookups.rawShifts, row.shift)) });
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

  let created = 0;
  try {
    for (const part of chunk(items, BULK_BATCH)) {
      await bulkCreate(config.slug, part.map((x) => x.payload));
      created += part.length;
      onProgress?.(created, items.length);
    }
  } catch (err) {
    const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "Lỗi máy chủ");
    return { rows: filled, created, errors: [`Lưu thất bại sau ${created}/${items.length} dòng (các dòng sau dòng ${items[created]?.line ?? "?"} chưa lưu — đừng tải lại cả file): ${msg}`] };
  }
  return { rows: filled, created, errors: [] };
}
