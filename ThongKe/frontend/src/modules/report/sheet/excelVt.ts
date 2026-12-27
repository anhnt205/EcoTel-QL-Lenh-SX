import data from "./excelVt.json";
import type { Overrides } from "./sheetModel";

/**
 * Số GÕ TAY trong file Excel của biên bản nghiệm thu nhiên liệu từng xe PXVT (2026-12-28): cột AH "nhiên liệu sử dụng" (34) và
 * AE "dầu giải trình" (31). File không có công thức cho hai cột này → nạp sẵn làm số nhập (sửa / dán được). Cột khác vẫn lấy từ phần mềm.
 * Khoá: mã đầu báo cáo → tháng → tên xe (theo Excel) → { cột: số }.
 */
const VT_EXCEL = data as unknown as Record<string, Record<string, Record<string, Record<string, number>>>>;

/** Cùng một xe nhưng ghi khác nhau: "Scan-0929" (Excel) / "S0929" / "Scan-929" (danh mục). */
export const vehicleKey = (name: string) => name.trim().toUpperCase().replace(/^(SCAN|S)[- ]?0*(?=\d)/, "S");

/** Ô nạp sẵn của tờ đang có các xe `names` (xe đầu ở dòng `bodyFrom`); tháng không có file Excel → null. */
export function vtExcelCells(code: string, period: string, names: string[], bodyFrom: number): Overrides | null {
  const month = VT_EXCEL[code]?.[period];
  if (!month) return null;
  const byKey = new Map(Object.entries(month).map(([name, cols]) => [vehicleKey(name), cols]));
  const out: Overrides = {};
  names.forEach((name, i) => {
    for (const [col, value] of Object.entries(byKey.get(vehicleKey(name)) ?? {})) out[`${bodyFrom + i},${col}`] = value;
  });
  return out;
}
