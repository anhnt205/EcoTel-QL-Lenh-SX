/**
 * Đầu biểu chuẩn của mọi tờ báo cáo (2026-12-20, chủ dự án: "Rà soát các báo cáo đưa header, tiêu đề vào cho đủ" — mẫu giấy
 * Cao Sơn): bên trái Tập đoàn / Công ty (gạch chân) / Đơn vị; bên phải Quốc hiệu / Tiêu ngữ (gạch chân) / "Cửa Ông, ngày …";
 * giữa: tiêu đề + kỳ báo cáo. Hàm thuần (không React) để dùng chung cho màn hình và file Excel, có test.
 */
import type { Worksheet } from "exceljs";

export const ORG_LINES = ["TẬP ĐOÀN CÔNG NGHIỆP", "THAN - KHOÁNG SẢN VIỆT NAM", "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV"] as const;
export const NATION_LINES = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"] as const;

/** Năm ghi ở dòng "Cửa Ông, ngày … năm": lấy năm có trong kỳ báo cáo, không có thì năm hiện tại. */
export function headingYear(period: string | undefined, now = new Date()): number {
  const m = /(20\d{2})/.exec(period ?? "");
  return m ? Number(m[1]) : now.getFullYear();
}

export const placeLine = (year: number) => `Cửa Ông, ngày …… tháng …… năm ${year}`;

export interface HeadingInfo {
  /** Đơn vị lập (bỏ trống = không in dòng "ĐƠN VỊ") */
  unit?: string;
  /** số hiệu mẫu, in góc phải phía trên Quốc hiệu */
  formCode?: string;
  title: string;
  period?: string;
  /** dòng nghiêng dưới kỳ báo cáo (vd "Kèm theo biên bản …") */
  subtitle?: string;
}

/**
 * Ghi đầu biểu vào sheet Excel, chiếm `width` cột (nửa trái / nửa phải). Trả số dòng đã ghi — bảng số liệu bắt đầu ngay sau.
 */
export function writeExcelHeading(ws: Worksheet, width: number, h: HeadingInfo): number {
  const w = Math.max(width, 2);
  const leftEnd = Math.max(1, Math.floor(w / 2));
  const year = headingYear(h.period);
  const start = ws.rowCount;
  const left: [string, boolean, boolean][] = [
    [ORG_LINES[0], false, false],
    [ORG_LINES[1], false, false],
    [ORG_LINES[2], true, true],
    [h.unit ? `ĐƠN VỊ: ${h.unit}` : "", true, false],
  ];
  const right: [string, boolean, boolean, boolean][] = [
    [NATION_LINES[0], true, false, false],
    [NATION_LINES[1], true, true, false],
    [h.formCode ?? "", true, false, false],
    [placeLine(year), false, false, true],
  ];
  for (let i = 0; i < 4; i++) {
    const row = ws.addRow([]);
    const [lt, lb, lu] = left[i];
    const [rt, rb, ru, ri] = right[i];
    if (leftEnd > 1) ws.mergeCells(row.number, 1, row.number, leftEnd);
    if (w > leftEnd + 1) ws.mergeCells(row.number, leftEnd + 1, row.number, w);
    const lc = row.getCell(1);
    lc.value = lt || null;
    lc.font = { bold: lb, underline: lu, name: "Times New Roman", size: 11 };
    lc.alignment = { horizontal: "center" };
    const rc = row.getCell(leftEnd + 1);
    rc.value = rt || null;
    rc.font = { bold: rb, underline: ru, italic: ri, name: "Times New Roman", size: 11 };
    rc.alignment = { horizontal: "center" };
  }
  ws.addRow([]);
  const centered = (text: string, font: Partial<{ bold: boolean; italic: boolean; size: number }>) => {
    const r = ws.addRow([text]);
    ws.mergeCells(r.number, 1, r.number, w);
    r.getCell(1).font = { name: "Times New Roman", ...font };
    r.getCell(1).alignment = { horizontal: "center", wrapText: true };
  };
  centered(h.title.toUpperCase(), { bold: true, size: 14 });
  if (h.period) centered(h.period, { bold: true, size: 12 });
  if (h.subtitle) centered(h.subtitle, { italic: true, size: 11 });
  ws.addRow([]);
  return ws.rowCount - start;
}
