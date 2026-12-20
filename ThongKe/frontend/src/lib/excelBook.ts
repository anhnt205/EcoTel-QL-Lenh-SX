/**
 * Xuất file Excel (.xlsx) có Ô CHỌN (combobox) lấy từ danh mục — dùng chung cho mọi màn Tải xuống (Excel) của danh mục.
 *
 * Vì sao dùng ExcelJS mà không dùng `xlsx` (SheetJS bản miễn phí): bản `xlsx` KHÔNG ghi được data validation (danh sách thả xuống) nên
 * người dùng phải gõ tay tên danh mục — dễ sai chính tả, lệch mã. ExcelJS ghi được; đọc file lên vẫn dùng `xlsx` như cũ (nhẹ hơn).
 * ExcelJS khá nặng (~1MB) nên chỉ nạp (import động) khi người dùng bấm Tải xuống.
 *
 * Quy ước file:
 *  - Mỗi sheet dữ liệu: dòng 1 = tiêu đề (đúng tên cột ở màn Thêm mới), từ dòng 2 = dữ liệu đã có, sau đó là các dòng trống ĐÃ gắn sẵn
 *    ô chọn để nhập thêm (`spareRows`).
 *  - Mọi danh sách lựa chọn nằm ở sheet ẩn "DanhMuc" (mỗi danh sách một cột); ô chọn trỏ tới vùng đó nên không bị giới hạn 255 ký tự
 *    của danh sách gõ trực tiếp.
 *  - Sheet "HuongDan" ghi chú cách nhập.
 */

import { writeExcelHeading, type HeadingInfo } from "./paperHeading";
export type XlsxKind = "text" | "number" | "date";

export interface XlsxColumn {
  /** Tiêu đề cột — PHẢI trùng với tiêu đề mà phần Tải lên đọc. */
  header: string;
  width?: number;
  kind?: XlsxKind;
  required?: boolean;
  /** Danh sách lựa chọn → ô hiện mũi tên thả xuống. */
  list?: string[];
  /** true (mặc định khi có `list`): chỉ nhận giá trị trong danh sách; false: gợi ý nhưng vẫn cho gõ giá trị khác (vd ô nhiều giá trị "A, B"). */
  strict?: boolean;
  /** Cột chỉ để xem/đối chiếu (tô xám), phần Tải lên bỏ qua. */
  info?: boolean;
  /** Cột do phần mềm ghi (ID): không cho GÕ/sửa giá trị, chỉ được xoá ô. */
  locked?: boolean;
  /** Ghi chú hiện khi rê chuột vào tiêu đề. */
  hint?: string;
  /** Ẩn cột trong file (vẫn nằm trong file để Tải lên đọc được) — 2026-12-09, như cột Mã chuyến của file Khai thác/Vận tải. */
  hidden?: boolean;
  /** (chỉ sheet `report`) Danh mục Mã/Tên → sheet riêng nhìn thấy được + ô chọn theo Mã, như file Khai thác. */
  catalog?: { code: string; name: string }[];
  /** Thông báo khi gõ vào ô khoá (cột `locked`); mặc định nói về cột mã. */
  lockedError?: string;
}

export interface XlsxSheet {
  /**
   * Kiểu "báo cáo" như file Tải xuống của Khai thác/Vận tải (2026-12-10): font Times New Roman 11, viền mảnh quanh ô, tiêu đề xanh
   * (cột tự tính xám, không tô cam cột bắt buộc), không đóng băng cột. Mặc định tắt để các file danh mục giữ kiểu cũ.
   */
  report?: boolean;
  name: string;
  columns: XlsxColumn[];
  /** Mỗi dòng theo thứ tự `columns`. Số → ô số; Date → ô ngày; còn lại → chữ. */
  rows: unknown[][];
  /** Số dòng trống phía dưới đã gắn sẵn ô chọn/kiểm tra (mặc định 300). */
  spareRows?: number;
  /** Đóng băng: số cột bên trái giữ cố định (mặc định 0). Dòng tiêu đề luôn được đóng băng. */
  freezeCols?: number;
}

const MIME = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";

/** Lưu một workbook ExcelJS đã dựng xong về máy người dùng. */
export async function saveWorkbook(wb: import("exceljs").Workbook, fileName: string): Promise<void> {
  const url = URL.createObjectURL(new Blob([await wb.xlsx.writeBuffer()], { type: MIME }));
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

const HEADER_FILL = "FF1F4E79"; // xanh đậm: cột thường
const REQUIRED_FILL = "FFC55A11"; // cam: cột bắt buộc
const INFO_FILL = "FF7F7F7F"; // xám: cột chỉ xem
const REPORT_HEADER_FILL = "FF2F75B5"; // xanh tiêu đề kiểu báo cáo (như Khai thác/Vận tải)
const REPORT_FONT = "Times New Roman";
const THIN = { style: "thin" as const };
const THIN_BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

/** Cột Excel (1 = A) → chữ cái, dùng dựng địa chỉ vùng danh sách. */
export function colLetter(n: number): string {
  let s = "";
  let x = n;
  while (x > 0) {
    const m = (x - 1) % 26;
    s = String.fromCharCode(65 + m) + s;
    x = Math.floor((x - 1) / 26);
  }
  return s;
}

/** "yyyy-MM-dd" → Date (UTC) để ô hiện đúng ngày, không lệch múi giờ. */
export function isoToExcelDate(iso: unknown): Date | string {
  const s = String(iso ?? "").trim();
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(s);
  if (!m) return s;
  return new Date(Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3])));
}

function sheetName(name: string): string {
  // Excel: tối đa 31 ký tự, không có \ / ? * [ ] :
  return name.replace(/[\\/?*[\]:]/g, " ").slice(0, 31) || "Sheet";
}

/** Sheet danh mục kiểu Khai thác (cột A = Mã, B = Tên; tiêu đề xanh, viền, Times New Roman). Trả vùng Mã để gắn ô chọn. */
function catalogSheet(wb: import("exceljs").Workbook, title: string, items: { code: string; name: string }[], used: Set<string>): string {
  let name = sheetName(title);
  for (let n = 2; used.has(name.toLowerCase()); n++) name = sheetName(`${title} ${n}`);
  used.add(name.toLowerCase());
  const seen = new Set<string>();
  const list = items.filter((i) => i.code.trim() && !seen.has(i.code.trim()) && seen.add(i.code.trim()));
  const ws = wb.addWorksheet(name, { views: [{ state: "frozen", xSplit: 0, ySplit: 1 }] });
  ws.columns = [{ width: 18 }, { width: 42 }];
  ["Mã", "Tên"].forEach((h, i) => {
    const cell = ws.getCell(1, i + 1);
    cell.value = h;
    cell.font = { name: REPORT_FONT, size: 11, bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: REPORT_HEADER_FILL } };
    cell.alignment = { vertical: "middle", horizontal: "center" };
    cell.border = THIN_BORDER;
  });
  list.forEach((it, i) => {
    const a = ws.getCell(i + 2, 1);
    a.value = it.code.trim();
    a.numFmt = "@";
    ws.getCell(i + 2, 2).value = it.name;
  });
  return `'${name.replace(/'/g, "''")}'!$A$2:$A$${Math.max(list.length + 1, 2)}`;
}

/**
 * Dựng workbook và tải về trình duyệt.
 * @param guide các dòng của sheet "HuongDan" (mỗi dòng là mảng ô).
 */
export async function downloadWorkbook(fileName: string, sheets: XlsxSheet[], guide?: string[][]): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Thống kê Cao Sơn";

  // Sheet ẩn chứa các danh sách lựa chọn (tạo SAU các sheet dữ liệu để dữ liệu nằm trước, nhưng cần biết vùng trước khi gắn validation
  // → gom danh sách trước, ghi ra sau).
  const lists: string[][] = [];
  const listHeaders: string[] = [];
  const listRef = (header: string, values: string[]): string => {
    const clean = Array.from(new Set(values.map((v) => String(v ?? "").trim()).filter(Boolean)));
    const idx = lists.length;
    lists.push(clean);
    listHeaders.push(header);
    // dòng 1 của sheet DanhMuc là tên danh sách; giá trị từ dòng 2
    return `DanhMuc!$${colLetter(idx + 1)}$2:$${colLetter(idx + 1)}$${Math.max(clean.length + 1, 2)}`;
  };

  const usedNames = new Set<string>(sheets.map((s) => sheetName(s.name).toLowerCase()).concat(["huongdan", "danhmuc"]));
  // tạo TRƯỚC mọi sheet dữ liệu để chúng đứng đầu file (sheet danh mục theo sau); danh mục giống hệt nhau giữa các sheet dữ liệu
  // (vd Máy xúc ở cả 2 sheet loại nhập của Sàng tuyển) chỉ tạo MỘT sheet và dùng chung
  const dataSheets = sheets.map((s) => wb.addWorksheet(sheetName(s.name), { views: [{ state: "frozen", xSplit: s.freezeCols ?? 0, ySplit: 1 }] }));
  const catalogRefs = new Map<string, string>();
  const catalogOnce = (title: string, items: { code: string; name: string }[]) => {
    const key = `${title}\u0000${items.map((i) => `${i.code}\u0001${i.name}`).join("\u0002")}`;
    let ref = catalogRefs.get(key);
    if (!ref) catalogRefs.set(key, (ref = catalogSheet(wb, title, items, usedNames)));
    return ref;
  };
  for (const [si, s] of sheets.entries()) {
    const ws = dataSheets[si];
    ws.columns = s.columns.map((c) => ({ width: c.width ?? Math.max(c.header.length + 4, 16) }));
    s.columns.forEach((c, i) => {
      if (c.hidden) ws.getColumn(i + 1).hidden = true;
    });

    // Tiêu đề
    const head = ws.getRow(1);
    s.columns.forEach((c, i) => {
      const cell = head.getCell(i + 1);
      cell.value = c.header;
      cell.font = s.report ? { name: REPORT_FONT, size: 11, bold: true, color: { argb: "FFFFFFFF" } } : { bold: true, color: { argb: "FFFFFFFF" } };
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: c.info ? INFO_FILL : s.report ? REPORT_HEADER_FILL : c.required ? REQUIRED_FILL : HEADER_FILL } };
      cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      if (s.report) cell.border = THIN_BORDER;
      const tip = [c.required ? "Bắt buộc." : "", c.info ? "Chỉ để xem — không nhập." : "", c.hint ?? ""].filter(Boolean).join(" ");
      if (tip) cell.note = tip;
    });
    head.height = s.report ? 32 : 30;

    // Dữ liệu đã có
    s.rows.forEach((r, ri) => {
      const row = ws.getRow(ri + 2);
      s.columns.forEach((c, ci) => {
        const v = r[ci];
        if (v === undefined || v === null || v === "") return;
        const cell = row.getCell(ci + 1);
        if (c.kind === "number" && typeof v !== "number") {
          const n = Number(String(v).replace(",", "."));
          cell.value = Number.isNaN(n) ? String(v) : n;
        } else {
          cell.value = v as never;
        }
      });
    });

    // Định dạng + ô chọn/kiểm tra cho cả dòng dữ liệu lẫn dòng trống phía dưới
    const total = s.rows.length + (s.spareRows ?? 300);
    s.columns.forEach((c, ci) => {
      const col = ci + 1;
      // Danh mục có Mã + Tên (kiểu Khai thác): một sheet RIÊNG nhìn thấy được, ô chọn trỏ vào cột Mã
      const catRef = s.report && !c.info && c.catalog && c.catalog.length > 0 ? catalogOnce(c.header, c.catalog) : null;
      const ref = catRef ?? (c.list && c.list.length > 0 ? listRef(c.header, c.list) : null);
      const strict = c.strict ?? true;
      for (let r = 2; r <= total + 1; r++) {
        const cell = ws.getCell(r, col);
        if (catRef) cell.numFmt = "@"; // mã dạng chữ: gõ 106 vẫn là chữ "106", khớp danh sách
        if (s.report) {
          cell.font = { name: REPORT_FONT, size: 11 };
          if (r - 2 < s.rows.length) {
            cell.border = THIN_BORDER;
            cell.alignment = { vertical: "middle", horizontal: c.kind === "number" ? "right" : "left", indent: 1 };
          }
        }
        if (c.info) {
          cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFF2F2F2" } };
          if (c.locked) {
            // ô kiểm tra luôn sai: gõ vào bị chặn, xoá thì vẫn được
            cell.dataValidation = {
              type: "custom",
              allowBlank: true,
              formulae: ["FALSE"],
              showErrorMessage: true,
              errorStyle: "stop",
              errorTitle: "Cột do phần mềm ghi",
              error: c.lockedError ?? "Không được sửa ô này — chỉ được xoá. Để trống ô = thêm dòng mới.",
            };
          }
          continue;
        }
        if (c.kind === "date") cell.numFmt = "dd/mm/yyyy";
        if (ref) {
          cell.dataValidation = {
            type: "list",
            allowBlank: true,
            formulae: [ref],
            showErrorMessage: true,
            errorStyle: strict ? "stop" : "information",
            errorTitle: "Giá trị chưa có trong danh mục",
            error: strict ? "Hãy chọn một giá trị trong danh sách thả xuống." : "Giá trị này chưa có trong danh sách gợi ý — vẫn dùng được nếu đúng.",
          };
        } else if (c.kind === "number") {
          cell.dataValidation = {
            type: "decimal",
            operator: "between",
            allowBlank: true,
            formulae: [-1e15, 1e15],
            showErrorMessage: true,
            errorStyle: "stop",
            errorTitle: "Không phải số",
            error: "Ô này chỉ nhận số.",
          };
        } else if (c.kind === "date") {
          cell.dataValidation = {
            type: "date",
            operator: "greaterThan",
            allowBlank: true,
            formulae: [new Date(Date.UTC(1900, 0, 1))],
            showErrorMessage: true,
            errorStyle: "stop",
            errorTitle: "Không phải ngày",
            error: "Nhập ngày dạng dd/MM/yyyy.",
          };
        }
      }
    });

    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: Math.max(s.columns.length, 1) } };
  }

  if (guide?.length) {
    const g = wb.addWorksheet("HuongDan");
    g.columns = [{ width: 30 }, { width: 14 }, { width: 80 }];
    guide.forEach((line, i) => {
      const row = g.addRow(line);
      if (i === 0) row.font = { bold: true, size: 13 };
    });
  }

  if (lists.length > 0) {
    const dm = wb.addWorksheet("DanhMuc", { state: "hidden" });
    lists.forEach((vals, i) => {
      dm.getCell(1, i + 1).value = listHeaders[i];
      vals.forEach((v, r) => {
        dm.getCell(r + 2, i + 1).value = v;
      });
      dm.getColumn(i + 1).width = 28;
    });
  }

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

/** Một sheet bảng đơn giản: dòng 1 = tiêu đề TÔ MÀU (xanh đậm, chữ trắng đậm), các dòng sau là dữ liệu. */
export interface PlainSheet {
  name: string;
  headers: string[];
  rows: (string | number | null | undefined)[][];
  /** Độ rộng từng cột (ký tự); thiếu thì tự theo độ dài tiêu đề. */
  widths?: number[];
  /** Số cột bên trái đóng băng (mặc định 0). */
  freezeCols?: number;
  /** Đầu biểu chuẩn (Tập đoàn / Công ty / Quốc hiệu / tiêu đề / kỳ) phía trên bảng — báo cáo in ra giấy (2026-12-20). */
  heading?: HeadingInfo;
}

/** Sheet ghi chú (không có dòng tiêu đề màu): mỗi dòng là mảng ô; dòng đầu in đậm. */
export interface NoteSheet {
  name: string;
  lines: (string | number | null | undefined)[][];
  widths?: number[];
}

/**
 * Tải về file Excel gồm các sheet bảng/ghi chú — dùng cho báo cáo xuất từ màn hình (không có ô chọn danh mục).
 * 2026-12-09 (chủ dự án: "tiêu đề ở excel để màu cho tôi"): thay `xlsx` (SheetJS bản miễn phí không tô được màu ô) bằng ExcelJS.
 * Số giữ là SỐ THẬT (người nhận còn cộng/lọc được).
 */
export async function downloadPlainWorkbook(fileName: string, sheets: (PlainSheet | NoteSheet)[]): Promise<void> {
  const ExcelJS = (await import("exceljs")).default;
  const wb = new ExcelJS.Workbook();
  wb.creator = "Thống kê Cao Sơn";
  for (const s of sheets) {
    if ("headers" in s) {
      const ws = wb.addWorksheet(sheetName(s.name));
      ws.columns = s.headers.map((h, i) => ({ width: s.widths?.[i] ?? Math.max(h.length + 4, 12) }));
      const top = s.heading ? writeExcelHeading(ws, s.headers.length, s.heading) : 0;
      ws.views = [{ state: "frozen", xSplit: s.freezeCols ?? 0, ySplit: top + 1 }];
      const head = ws.getRow(top + 1);
      s.headers.forEach((h, i) => {
        const cell = head.getCell(i + 1);
        cell.value = h;
        cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
        cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: HEADER_FILL } };
        cell.alignment = { vertical: "middle", horizontal: "center", wrapText: true };
      });
      head.height = 30;
      s.rows.forEach((r, ri) => {
        const row = ws.getRow(ri + top + 2);
        r.forEach((v, ci) => {
          if (v === undefined || v === null || v === "") return;
          row.getCell(ci + 1).value = v;
        });
      });
    } else {
      const ws = wb.addWorksheet(sheetName(s.name));
      ws.columns = (s.widths ?? [24, 46]).map((width) => ({ width }));
      s.lines.forEach((r, ri) => {
        const row = ws.getRow(ri + 1);
        r.forEach((v, ci) => {
          if (v === undefined || v === null || v === "") return;
          row.getCell(ci + 1).value = v;
        });
        if (ri === 0) row.font = { bold: true, size: 13 };
      });
    }
  }
  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: MIME });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}
