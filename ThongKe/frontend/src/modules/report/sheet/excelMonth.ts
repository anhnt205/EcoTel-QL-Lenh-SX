import data from "./excelMonth.json";
import type { CellRec, Overrides, SheetModel } from "./sheetModel";

/**
 * Tháng CÓ SỐ TỪ EXCEL (2026-12-28, chủ dự án: "bạn đọc sheet (chỉ đọc phần hiển thị), nạp số vào bảng cho tôi nhé — để dạng nhập text,
 * cho phép dán"): biểu hiện đúng bố cục sheet Excel của tháng đó (không tự sinh dòng theo máy, không lấy số tự động), mọi số là ô sửa được.
 * Tháng khác, hoặc tháng đã lưu bản theo cách cũ, vẫn chạy như trước.
 */
export interface ExcelMonth {
  /** số / chữ theo file Excel, khoá "hàng,cột" (sau khi đã chèn dòng) */
  cells: Overrides;
  /** hàng / cột file Excel đang ẩn mà mẫu còn hiện */
  hideRows: number[];
  hideCols: number[];
  /** dòng file Excel có thêm so với mẫu (chèn trước dòng này) */
  insertRow?: number;
}

/** Đổi số hàng trong công thức: hàng từ `at` trở xuống +1 (như Excel khi chèn dòng). */
const shiftFormula = (formula: string, at: number) =>
  formula.replace(/(\$?[A-Z]{1,3}\$?)(\d+)(?![\d(])/g, (_m, col: string, row: string) => `${col}${Number(row) >= at ? Number(row) + 1 : Number(row)}`);

/** Chèn một dòng trống (kẻ khung như dòng phía trên) trước dòng `at`. */
export function insertRow(model: SheetModel, at: number): SheetModel {
  const down = (r: number) => (r >= at ? r + 1 : r);
  const cells: CellRec[] = model.cells.map((c) => {
    const [r, col, st, kind, val] = c;
    if (kind === "f") return [down(r), col, st, kind, shiftFormula(String(val), at)];
    return kind === undefined ? [down(r), col, st] : [down(r), col, st, kind, val];
  });
  for (const [r, col, st] of model.cells) if (r === at - 1) cells.push([at, col, st]);
  const heights: Record<string, number> = {};
  for (const [k, h] of Object.entries(model.heights)) heights[String(down(Number(k)))] = h;
  const above = model.heights[String(at - 1)];
  if (above) heights[String(at)] = above;
  return {
    ...model,
    rows: model.rows + 1,
    cells,
    heights,
    merges: model.merges.map(([r1, c1, r2, c2]): [number, number, number, number] => [down(r1), c1, down(r2), c2]),
    hiddenRows: model.hiddenRows.map(down),
  };
}

/** Mẫu của tháng theo Excel: chèn dòng còn thiếu, ẩn đúng những hàng / cột Excel đang ẩn. */
export function excelModel(model: SheetModel, x: ExcelMonth): SheetModel {
  const base = x.insertRow ? insertRow(model, x.insertRow) : model;
  return {
    ...base,
    hiddenRows: [...new Set([...base.hiddenRows, ...x.hideRows])],
    hiddenCols: [...new Set([...base.hiddenCols, ...x.hideCols])],
  };
}

const DATA = data as unknown as Record<string, Record<string, ExcelMonth>>;

/** Số Excel của biểu trong tháng; không có → null. */
export const excelMonth = (code: string, period: string): ExcelMonth | null => DATA[code]?.[period] ?? null;
