import { loadXlsx } from "@/lib/xlsx";
import api from "@/config/api.config";
import { downloadWorkbook, isoToExcelDate, type XlsxColumn } from "@/lib/excelBook";
import { createCatalogService } from "./catalogService";
import { buildRefLookup, toRefOptions } from "./design/refLookup";
import type { CatalogConfig, CatalogField } from "./types";

/**
 * Xuất/nhập Excel cho màn danh mục.
 *
 * Nguyên tắc (chủ dự án chốt 2026-11-26):
 *  - Tải xuống = DỮ LIỆU ĐÃ CÓ + đúng các cột của màn Thêm mới; cột tham chiếu danh mục/giá trị cố định là Ô CHỌN (danh sách thả
 *    xuống lấy từ danh mục), không phải gõ chữ. Chọn dòng thì tải các dòng đó; không chọn dòng nào thì tải TẤT CẢ.
 *  - Tải lên = đủ nội dung như Thêm mới. Cột tham chiếu hiện "mã - tên" (giống ô chọn ở màn Thêm mới) và khi đọc tra theo MÃ trước.
 *  - Cột "ID" (cuối, tô xám) là mã hệ thống của dòng đã có: dòng có ID → CẬP NHẬT dòng đó; không có ID → thêm mới (hoặc cập nhật nếu
 *    trùng MÃ của dòng đã có). Nhờ vậy tải xuống → sửa → tải lên lại không bị báo trùng/nhân đôi.
 */

/**
 * 2026-12-07 (chủ dự án: "nếu tôi tick dòng thì tải xuống file mới có dữ liệu, còn không để trống giúp tôi, để tiêu đề cột thôi"):
 * KHÔNG chọn dòng nào → file trống (tiêu đề + dòng trống đã gắn ô chọn danh mục), không còn tải toàn bộ dữ liệu.
 */
export const EMPTY_TEMPLATE_MSG = "Đã tải file trống (chỉ có tiêu đề cột, ô danh mục là ô chọn) — tick dòng nếu muốn tải kèm dữ liệu.";

/** Tiêu đề cột mã hệ thống ở cuối file. */
export const ID_HEADER = "ID";

type Rec = Record<string, unknown>;

/** Nhãn cột trong file Excel = nhãn hiển thị trên giao diện. */
const headerOf = (f: CatalogField) => f.label;

/**
 * Cột có trong file: CHỈ các ô NHẬP của màn Thêm mới, đúng thứ tự cột của bảng (kể cả cột định danh `formHidden`).
 * 2026-12-09 (chủ dự án: "xuất excel chỉ xuất cột cần nhập, chứ các cột do pm logic thì không cần xuất"): ô kéo theo `derived` /
 * chỉ đọc do phần mềm tự tính nên không ghi ra file.
 */
const excelFieldsOf = (config: CatalogConfig) => config.fields.filter((f) => !f.readOnly);

/** Cột được ĐỌC khi tải lên (bỏ cột chỉ đọc/kéo theo). */
const importFieldsOf = (config: CatalogConfig) => config.fields.filter((f) => !f.readOnly);

/** Cột MÃ duy nhất (để chặn trùng/khớp dòng đã có); `undefined` = danh mục không có mã. */
const codeFieldOf = (config: CatalogConfig): CatalogField | undefined => {
  const fields = importFieldsOf(config);
  if (config.uniqueCodeKey === null) return undefined;
  return config.uniqueCodeKey ? fields.find((f) => f.key === config.uniqueCodeKey) : fields[0];
};

/**
 * Đưa ô ngày về ISO `yyyy-MM-dd`, trả `null` nếu không đọc được.
 *
 * Ô ngày trong Excel về đây có thể ở ba dạng khác nhau tuỳ cách người dùng
 * gõ và tuỳ định dạng ô, nên phải nhận cả ba thay vì tin một dạng:
 * chuỗi `dd/MM/yyyy`, chuỗi ISO sẵn, hoặc số sê-ri của Excel.
 */
export function toIsoDate(value: string): string | null {
  const iso = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (iso) return value;

  const dmy = /^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/.exec(value);
  if (dmy) {
    const [, d, m, y] = dmy;
    return `${y}-${m.padStart(2, "0")}-${d.padStart(2, "0")}`;
  }

  // Số sê-ri Excel: mốc 0 là 1899-12-30 (chừa chỗ cho lỗi năm nhuận 1900
  // mà Excel cố tình giữ lại).
  if (/^\d+(\.\d+)?$/.test(value)) {
    const serial = Number(value);
    if (serial > 0 && serial < 100000) {
      const ms = Date.UTC(1899, 11, 30) + serial * 86400000;
      return new Date(ms).toISOString().slice(0, 10);
    }
  }

  const parsed = new Date(value);
  if (!Number.isNaN(parsed.getTime())) return parsed.toISOString().slice(0, 10);

  return null;
}

/**
 * Ô chọn danh mục không bắt buộc mà "để trống" mang nghĩa "tất cả" (vd Khu vực xúc của Tỷ trọng: placeholder "Tất cả khu vực"):
 * trả chữ đó để file hiện thành một lựa chọn rõ ràng thay vì ô trống khó hiểu; ngược lại trả undefined.
 */
const allLabelOf = (f: CatalogField): string | undefined =>
  f.optionsPath && !f.required && f.placeholder && /^tất cả/i.test(f.placeholder) ? f.placeholder : undefined;

/** Cột "Thời gian" dạng "MM/yyyy - MM/yyyy" (giống ô chọn tháng ở màn Thêm mới). */
const MONTH_RANGE_RE = /^\s*(\d{1,2})\s*\/\s*(\d{4})\s*[-–—]\s*(\d{1,2})\s*\/\s*(\d{4})\s*$/;

/** Nguồn cho ô nhiều giá trị (Chủng loại xe / Chủng loại hàng / Số xe) — đúng nguồn mà ô chọn ở màn Thêm mới dùng. */
async function loadMultiSource(src: NonNullable<CatalogField["multiSource"]>): Promise<string[]> {
  const listOf = (res: { data?: { data?: { content?: unknown[] } | unknown[] } }): Rec[] => {
    const d = res.data?.data;
    return ((Array.isArray(d) ? d : d?.content) ?? []) as Rec[];
  };
  let values: string[] = [];
  if (src === "months") return Array.from({ length: 12 }, (_, i) => String(i + 1)); // 12 tháng, giữ thứ tự 1 → 12
  if (src === "vehicleTypes") {
    // chỉ Chủng loại xe (NL) — cùng nguồn với ô chọn ở màn Thêm mới
    values = listOf(await api.get("/vehicle-fuel-classes", { params: { size: 500 } })).map((x) => String(x.code ?? ""));
  } else if (src === "vehicleKinds") {
    values = listOf(await api.get("/vehicle-types", { params: { size: 2000 } })).map((x) => String(x.code ?? ""));
  } else if (src === "vehicleRanks") {
    values = listOf(await api.get("/vehicle-ranks", { params: { size: 500 } })).map((x) => String(x.code ?? ""));
  } else if (src === "cargoTypes") {
    values = listOf(await api.get("/cargo-types", { params: { size: 1000 } })).map((x) => String(x.name ?? ""));
  } else if (src === "vehicles") {
    values = listOf(await api.get("/devices", { params: { categoryGroup: "XE", size: 1000 } })).map((x) => String(x.code ?? ""));
  }
  return Array.from(new Set(values.map((s) => s.trim()).filter(Boolean))).sort((a, b) => a.localeCompare(b));
}

/** Dữ liệu danh mục tham chiếu cho một file Excel: bảng tra khi ĐỌC + danh sách thả xuống/nhãn khi GHI. */
export interface CatalogRefs {
  /** Khoá trường → (mã / "mã - tên" / tên duy nhất, chữ thường) → id. */
  lookups: Record<string, Map<string, number>>;
  /** Khoá trường → các lựa chọn của ô chọn (đúng nhãn ô chọn ở màn Thêm mới). */
  lists: Record<string, string[]>;
  /** Khoá trường → id → nhãn "mã - tên", để ghi đúng nhãn ra file. */
  labels: Record<string, Map<number, string>>;
}

/**
 * Nạp mọi danh mục tham chiếu mà màn này cần (một lần cho cả Tải xuống lẫn Tải lên).
 * Dùng đúng nguồn/tham số lọc như ô chọn ở màn Thêm mới (`optionsParams`), nên danh sách trong file khớp hệt trên giao diện.
 */
export async function loadCatalogRefs(config: CatalogConfig): Promise<CatalogRefs> {
  const refs: CatalogRefs = { lookups: {}, lists: {}, labels: {} };
  const service = createCatalogService(config.basePath);
  await Promise.all(
    importFieldsOf(config).map(async (f) => {
      try {
        if (f.optionsPath) {
          const res = await api.get(f.optionsPath, { params: { size: 500, ...(f.optionsParams ?? {}) } });
          const list = (res.data?.data?.content ?? res.data?.data ?? res.data?.result ?? []) as { id: number; code?: string; name: string }[];
          const opts = toRefOptions(list);
          refs.lookups[f.key] = buildRefLookup(list);
          refs.lists[f.key] = opts.map((o) => o.label);
          // 2026-12-07 (chủ dự án: "dữ liệu ở excel để dạng mã thôi"): ô dữ liệu ghi MÃ (không có mã thì tên); danh sách thả xuống
          // vẫn "mã - tên" ("còn ấn chọn thì dạng mã-tên")
          refs.labels[f.key] = new Map(opts.map((o) => [Number(o.value), o.code || o.label]));
        } else if (f.optionsFrom) {
          refs.lists[f.key] = await service.options(f.optionsFrom);
        } else if (f.multiSource) {
          refs.lists[f.key] = await loadMultiSource(f.multiSource);
        }
      } catch {
        refs.lists[f.key] = [];
      }
    }),
  );
  return refs;
}

/** Giá trị hiển thị của một ô khi xuất. */
const cellOf = (row: Rec, f: CatalogField, config: CatalogConfig, refs: CatalogRefs): unknown => {
  if (f.optionsPath) {
    const id = Number(row[f.key]);
    const label = Number.isFinite(id) && row[f.key] !== null && row[f.key] !== "" ? refs.labels[f.key]?.get(id) : undefined;
    return label ?? (row[f.key] === null || row[f.key] === undefined || row[f.key] === "" ? allLabelOf(f) ?? "" : String(row[f.key.replace(/Id$/, "Name")] ?? ""));
  }
  // Cột trống thì lấy cột dự phòng (vd Số xe trống → mã), giống cách bảng hiển thị
  let v = row[f.key];
  const fb = config.valueFallbacks?.[f.key];
  if ((v === undefined || v === null || v === "") && fb) v = row[fb];
  if (f.type === "checkbox") return v === (f.checkedValue ?? "true") ? "Có" : "Không";
  if (f.type === "date") return v ? isoToExcelDate(v) : "";
  if (f.type === "number") return v === undefined || v === null || v === "" ? "" : v;
  const s = String(v ?? "");
  // Ô chọn giá trị cố định (Trạng thái, Chất lượng...): xuất NHÃN cho dễ đọc; khi nhập nhận cả nhãn lẫn giá trị
  if (f.options && s) return f.options.find((o) => o.value === s)?.label ?? s;
  return s;
};

const columnOf = (f: CatalogField, refs: CatalogRefs): XlsxColumn => {
  const col: XlsxColumn = {
    header: headerOf(f),
    required: !!f.required,
    kind: f.type === "number" ? "number" : f.type === "date" ? "date" : "text",
    width: Math.max(headerOf(f).length + 4, 18),
  };
  if (f.derived) {
    col.info = true;
    col.hint = "Tự động lấy theo ô chọn khác — không nhập.";
    return col;
  }
  if (f.optionsPath) {
    col.list = refs.lists[f.key] ? [...(allLabelOf(f) ? [allLabelOf(f) as string] : []), ...refs.lists[f.key]] : undefined;
    // ô ghi MÃ, danh sách "mã - tên" → không chặn cứng (ô chỉ có mã vẫn hợp lệ); khi tải lên nhận cả mã lẫn "mã - tên"
    col.strict = false;
    col.hint = "Chọn trong danh sách (mã - tên) hoặc gõ MÃ.";
  }
  else if (f.options) col.list = f.options.map((o) => o.label);
  else if (f.type === "checkbox") col.list = ["Có", "Không"];
  else if (f.optionsFrom || f.multiSource) {
    col.list = refs.lists[f.key];
    col.strict = false;
    if (f.multiSource) col.hint = "Chọn một giá trị, hoặc gõ nhiều giá trị cách nhau bằng dấu phẩy (vd A, B).";
  }
  if (f.type === "monthRange") col.hint = "Dạng MM/yyyy - MM/yyyy, vd 01/2026 - 06/2026.";
  if (f.type === "date") col.hint = "Dạng dd/MM/yyyy.";
  if (f.enabledWhen) col.hint = `${col.hint ? `${col.hint} ` : ""}Chỉ nhập khi "${f.enabledWhen.key}" có chứa "${f.enabledWhen.labelIncludes}".`;
  return col;
};

/**
 * Tải file Excel: các dòng truyền vào (kèm dữ liệu) + dòng trống đã gắn sẵn ô chọn để nhập thêm.
 * Truyền toàn bộ dòng của màn nếu người dùng không chọn dòng nào.
 */
export async function downloadCatalogExcel(config: CatalogConfig, rows: Rec[], refs: CatalogRefs): Promise<{ count: number }> {
  const fields = excelFieldsOf(config);
  const columns = [
    ...fields.map((f) => columnOf(f, refs)),
    { header: ID_HEADER, info: true, locked: true, hidden: true, width: 10, hint: "Mã hệ thống của dòng đã có — KHÔNG sửa. Để trống = thêm dòng mới; có ID = cập nhật đúng dòng đó." } as XlsxColumn,
  ];
  const body = rows.map((r) => [...fields.map((f) => cellOf(r, f, config, refs)), r.id ?? ""]);

  const guide: string[][] = [
    [`HƯỚNG DẪN NHẬP ${config.title.toUpperCase()}`],
    [],
    ["Cột", "Bắt buộc", "Ghi chú"],
    ...fields.map((f) => [
      headerOf(f),
      f.required ? "Có" : "Không",
      f.derived
        ? "Tự động theo ô chọn khác — chỉ để xem, không nhập"
        : f.optionsPath
          ? "Dữ liệu ghi MÃ; chọn trong danh sách thả xuống (hiện \"mã - tên\") hoặc gõ MÃ"
          : f.options || f.type === "checkbox"
            ? "Chọn trong danh sách thả xuống"
            : f.optionsFrom || f.multiSource
              ? "Chọn trong danh sách thả xuống hoặc gõ giá trị khác (nhiều giá trị cách nhau bằng dấu phẩy)"
              : f.type === "date"
                ? "Ngày dạng dd/MM/yyyy"
                : f.type === "monthRange"
                  ? "Dạng MM/yyyy - MM/yyyy"
                  : f.type === "number"
                    ? "Nhập số"
                    : "Nhập tự do",
    ]),
    [ID_HEADER, "Không", "Cột ẨN — mã hệ thống của dòng đã có, không sửa. Để trống = thêm mới"],
    [],
    ["Lưu ý:"],
    ["- Giữ nguyên dòng tiêu đề, không đổi tên cột. Tiêu đề màu cam là cột bắt buộc, màu xám chỉ để xem."],
    ["- File đã chứa dữ liệu hiện có: sửa ngay trên dòng đó rồi Tải lên để CẬP NHẬT; thêm dòng mới ở các dòng trống phía dưới."],
    ["- Dòng có ID → cập nhật đúng dòng đó. Dòng không có ID → thêm mới" + (codeFieldOf(config) ? " (nếu trùng MÃ với dòng đã có thì cập nhật dòng đó)." : ".")],
    ...(config.uniqueCodeKey === null ? [] : [["- Cột đầu tiên là MÃ, không được trùng nhau trong file."]]),
    ["- Xoá dòng trong file KHÔNG xoá dữ liệu trong hệ thống."],
    ...(config.guideNotes ?? []).map((n) => [n]),
  ];

  const slug = config.basePath.replace(/^\//, "");
  await downloadWorkbook(`${slug}.xlsx`, [{ name: "DuLieu", columns, rows: body, freezeCols: 1 }], guide);
  return { count: rows.length };
}

export interface ParsedImportRow {
  /** Payload sẵn sàng gửi backend (đã đổi tên -> id với trường tham chiếu). */
  payload: Rec;
  /** ID hệ thống của dòng (cột "ID"); null = dòng mới. */
  id: number | null;
}

export interface ParsedImport {
  /** Payload sẵn sàng gửi backend (đã đổi tên -> id với trường tham chiếu). */
  payloads: Rec[];
  /** Như `payloads` nhưng kèm ID hệ thống của dòng (cùng thứ tự). */
  items: ParsedImportRow[];
  /** Lỗi theo từng dòng, để báo đúng chỗ thay vì báo chung chung. */
  errors: string[];
  /** Nhãn các cột CÓ trong dòng tiêu đề của file — để chế độ "cập nhật" bỏ qua cột người dùng không đưa vào file thay vì xoá trắng. */
  headers: string[];
}

/**
 * Đọc file Excel thành payload.
 *
 * @param lookups map: key trường -> (tên -> id) cho các trường tham chiếu
 *                danh mục khác.
 */
export async function parseCatalogExcel(
  config: CatalogConfig,
  file: File,
  lookups: Record<string, Map<string, number>>,
): Promise<ParsedImport> {
  const XLSX = await loadXlsx();
  const wb = XLSX.read(await file.arrayBuffer(), { type: "array" });
  // Ưu tiên sheet tên "DuLieu"; không có thì lấy sheet đầu.
  const sheetName = wb.SheetNames.includes("DuLieu")
    ? "DuLieu"
    : wb.SheetNames[0];
  const raw = XLSX.utils.sheet_to_json<Record<string, unknown>>(
    wb.Sheets[sheetName],
  );

  const items: ParsedImportRow[] = [];
  const errors: string[] = [];
  // Cột chỉ đọc không có trong file nên cũng không được đọc ra payload.
  const fields = importFieldsOf(config);
  const seenCodes = new Set<string>();
  const seenIds = new Set<number>();
  // `uniqueCodeKey === null` nghĩa là danh mục KHÔNG có mã duy nhất — bỏ hẳn
  // bước chặn trùng thay vì mặc định lấy cột đầu.
  const codeField = codeFieldOf(config);

  raw.forEach((r, i) => {
    const lineNo = i + 2; // +1 vì 0-based, +1 vì dòng tiêu đề
    const payload: Rec = {};
    let rowHasError = false;

    // ID hệ thống (cột cuối): có → cập nhật đúng dòng đó
    const idRaw = String(r[ID_HEADER] ?? "").trim();
    let rowId: number | null = null;
    if (idRaw) {
      const n = Number(idRaw);
      if (!Number.isInteger(n) || n <= 0) {
        errors.push(`Dòng ${lineNo}: ID "${idRaw}" không hợp lệ (để trống nếu là dòng mới).`);
        rowHasError = true;
      } else if (seenIds.has(n)) {
        errors.push(`Dòng ${lineNo}: ID ${n} bị trùng trong file.`);
        rowHasError = true;
      } else {
        rowId = n;
        seenIds.add(n);
      }
    }

    for (const f of fields) {
      const value = String(r[headerOf(f)] ?? "").trim();

      if (f.required && !value) {
        errors.push(`Dòng ${lineNo}: thiếu "${f.label}".`);
        rowHasError = true;
        continue;
      }

      if (f.optionsPath) {
        if (!value || (allLabelOf(f) && value.toLowerCase() === (allLabelOf(f) as string).toLowerCase())) {
          payload[f.key] = null;
          continue;
        }
        const id = lookups[f.key]?.get(value.toLowerCase());
        if (id === undefined) {
          errors.push(
            `Dòng ${lineNo}: "${f.label}" = "${value}" không có trong danh mục.`,
          );
          rowHasError = true;
          continue;
        }
        payload[f.key] = id;
      } else if (f.type === "number") {
        if (!value) {
          payload[f.key] = null;
        } else {
          // Excel tiếng Việt hay dùng dấu phẩy thập phân; gửi thẳng chuỗi
          // "2,25" lên backend sẽ hỏng khi parse BigDecimal.
          const num = Number(value.replace(",", "."));
          if (Number.isNaN(num)) {
            errors.push(`Dòng ${lineNo}: "${f.label}" = "${value}" không phải số.`);
            rowHasError = true;
            continue;
          }
          payload[f.key] = num;
        }
      } else if (f.type === "checkbox") {
        // Ô tick: có chữ (x, có, 1, true hoặc đúng giá trị tick) = tick; trống/không = bỏ tick (null)
        const on = f.checkedValue ?? "true";
        payload[f.key] = value && !/^(0|không|khong|no|false|n)$/i.test(value) ? on : null;
      } else if (f.type === "select" && f.options) {
        // Ô chọn giá trị cố định: nhận NHÃN hoặc GIÁ TRỊ; để trống → null (chuỗi rỗng làm backend không đọc được JSON)
        if (!value) {
          payload[f.key] = null;
        } else {
          const opt = f.options.find((o) => o.value.toLowerCase() === value.toLowerCase() || o.label.toLowerCase() === value.toLowerCase());
          if (!opt) {
            errors.push(`Dòng ${lineNo}: "${f.label}" = "${value}" không hợp lệ (chọn: ${f.options.map((o) => o.label).join(", ")}).`);
            rowHasError = true;
            continue;
          }
          payload[f.key] = opt.value;
        }
      } else if (f.type === "date") {
        payload[f.key] = value ? toIsoDate(value) : null;
        if (value && payload[f.key] === null) {
          errors.push(
            `Dòng ${lineNo}: "${f.label}" = "${value}" không phải ngày hợp lệ (dùng dd/MM/yyyy hoặc yyyy-MM-dd).`,
          );
          rowHasError = true;
        }
      } else if (f.type === "monthRange") {
        // Giống màn Thêm mới: đã nhập thì phải đủ cả tháng/năm bắt đầu lẫn kết thúc
        if (value && !MONTH_RANGE_RE.test(value)) {
          errors.push(`Dòng ${lineNo}: "${f.label}" = "${value}" cần đủ dạng MM/yyyy - MM/yyyy.`);
          rowHasError = true;
          continue;
        }
        payload[f.key] = value;
      } else {
        payload[f.key] = value;
      }
    }

    // Trùng mã ngay trong file — DB không bắt được khi insert cùng một lô.
    if (codeField) {
      const code = String(r[headerOf(codeField)] ?? "").trim();
      if (code) {
        const lower = code.toLowerCase();
        if (seenCodes.has(lower)) {
          errors.push(`Dòng ${lineNo}: mã "${code}" bị trùng trong file.`);
          rowHasError = true;
        }
        seenCodes.add(lower);
      }
    }

    if (!rowHasError) items.push({ payload: { ...payload, ...(config.fixedValues ?? {}) }, id: rowId });
  });

  if (raw.length === 0) {
    errors.push(
      `File không có dòng dữ liệu nào (sheet "${sheetName}"). Kiểm tra lại dòng tiêu đề.`,
    );
  }

  const headerRow = (XLSX.utils.sheet_to_json<unknown[]>(wb.Sheets[sheetName], { header: 1 })[0] ?? []) as unknown[];
  return { payloads: items.map((x) => x.payload), items, errors, headers: headerRow.map((h) => String(h ?? "").trim()) };
}

/**
 * Ghi các dòng đã đọc từ file: dòng có ID (hoặc trùng MÃ với dòng đã có) → CẬP NHẬT; còn lại → THÊM MỚI.
 *
 * Backend ghi ĐÈ toàn bộ trường khi sửa, nên cột KHÔNG có trong file phải mang lại giá trị hiện có, kẻo bị xoá trắng.
 * @param existing các dòng hiện có của màn (để tìm theo ID/MÃ).
 */
export async function importCatalogRows(
  config: CatalogConfig,
  service: { update: (id: number, body: never) => Promise<unknown>; bulkCreate: (payloads: never[]) => Promise<unknown> },
  parsed: ParsedImport,
  existing: Rec[],
): Promise<{ updated: number; created: number }> {
  const codeKey = codeFieldOf(config)?.key;
  const fallback = codeKey ? config.valueFallbacks?.[codeKey] : undefined;
  const codeOf = (r: Rec) => String(r[codeKey as string] || (fallback ? r[fallback] : "") || "").trim().toLowerCase();

  const byId = new Map<number, Rec>();
  const byCode = new Map<string, Rec>();
  existing.forEach((r) => {
    byId.set(Number(r.id), r);
    if (codeKey) {
      const k = codeOf(r);
      if (k) byCode.set(k, r);
    }
  });

  const inFile = new Set(parsed.headers);
  const editable = importFieldsOf(config);
  const updates: { id: number; body: Rec }[] = [];
  const creates: Rec[] = [];
  const touched = new Set<number>();

  for (const { payload, id } of parsed.items) {
    let cur: Rec | undefined;
    if (id !== null) {
      cur = byId.get(id);
      if (!cur) throw new Error(`ID ${id} không có trong danh sách hiện tại (đã bị xoá hoặc thuộc màn khác) — xoá ô ID để thêm như dòng mới.`);
    } else if (codeKey) {
      cur = byCode.get(String(payload[codeKey] ?? "").trim().toLowerCase());
    }
    if (!cur) {
      creates.push(payload);
      continue;
    }
    const curId = Number(cur.id);
    if (touched.has(curId)) continue; // cùng một dòng đã có xuất hiện hai lần trong file: lấy dòng đầu
    touched.add(curId);
    const body: Rec = { ...payload };
    for (const f of editable) {
      if (inFile.has(f.label)) continue;
      const fb = config.valueFallbacks?.[f.key];
      body[f.key] = cur[f.key] ?? (fb ? cur[fb] : null) ?? null;
    }
    updates.push({ id: curId, body });
  }

  for (let i = 0; i < updates.length; i += 10) {
    await Promise.all(updates.slice(i, i + 10).map((u) => service.update(u.id, u.body as never)));
  }
  if (creates.length) await service.bulkCreate(creates as never[]);
  return { updated: updates.length, created: creates.length };
}

/** Câu thông báo kết quả nhập file. */
export const importSummary = (config: CatalogConfig, r: { updated: number; created: number }) =>
  `Đã nhập file ${config.nounPhrase}: ${r.created ? `thêm mới ${r.created}` : ""}${r.created && r.updated ? ", " : ""}${r.updated ? `cập nhật ${r.updated}` : ""}${!r.created && !r.updated ? "không có dòng nào thay đổi" : ""}.`;
