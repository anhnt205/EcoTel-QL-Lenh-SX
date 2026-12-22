/**
 * Đầu biểu chuẩn của mọi tờ báo cáo (2026-12-20, chủ dự án: "Rà soát các báo cáo đưa header, tiêu đề vào cho đủ" — mẫu giấy
 * Cao Sơn): bên trái Tập đoàn / Công ty (gạch chân) / Đơn vị; bên phải Quốc hiệu / Tiêu ngữ (gạch chân) / "Cửa Ông, ngày …";
 * giữa: tiêu đề + kỳ báo cáo. Hàm thuần (không React) để dùng chung cho màn hình và file Excel, có test.
 */
import type { Worksheet } from "exceljs";

export const ORG_LINES = ["TẬP ĐOÀN CÔNG NGHIỆP", "THAN - KHOÁNG SẢN VIỆT NAM", "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV"] as const;
export const NATION_LINES = ["CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM", "Độc lập - Tự do - Hạnh phúc"] as const;

/**
 * Cỡ chữ (pt) CHUNG của mọi báo cáo (2026-12-22, chủ dự án: "đồng bộ phần này vào tất cả các báo cáo — Tiêu đề size 16, Nội dung báo cáo 14,
 * Đính kèm BB 12, Công ty 14, Đơn vị 12, Quốc hiệu 16, tiêu ngữ 14, còn lại 12, tiêu đề bảng cột 14"). Màn hình dùng đúng đơn vị pt như giấy in.
 */
export const PT = { title: 16, subtitle: 14, attach: 12, company: 16, unit: 14, nation: 16, motto: 14, other: 12, colHead: 14, body: 12 } as const;
/** Lề trang mọi file Excel báo cáo = "Moderate" của Word (chủ dự án 2026-12-23: "căn lề hết các báo cáo theo template moderate như word"): trên/dưới 1", trái/phải 0,75" */
export const MODERATE_MARGINS = { left: 0.75, right: 0.75, top: 1, bottom: 1, header: 0.5, footer: 0.5 };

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
  const left: [string, boolean, boolean, number][] = [
    [ORG_LINES[0], false, false, PT.other],
    [ORG_LINES[1], false, false, PT.other],
    [ORG_LINES[2], true, true, PT.company],
    [h.unit ? `ĐƠN VỊ: ${h.unit}` : "", true, false, PT.unit],
  ];
  const right: [string, boolean, boolean, boolean, number][] = [
    [NATION_LINES[0], true, false, false, PT.nation],
    [NATION_LINES[1], true, true, false, PT.motto],
    [h.formCode ?? "", true, false, false, PT.other],
    [placeLine(year), false, false, true, PT.other],
  ];
  for (let i = 0; i < 4; i++) {
    const row = ws.addRow([]);
    const [lt, lb, lu, ls] = left[i];
    const [rt, rb, ru, ri, rs] = right[i];
    if (leftEnd > 1) ws.mergeCells(row.number, 1, row.number, leftEnd);
    if (w > leftEnd + 1) ws.mergeCells(row.number, leftEnd + 1, row.number, w);
    const lc = row.getCell(1);
    lc.value = lt || null;
    lc.font = { bold: lb, underline: lu, name: "Times New Roman", size: ls };
    lc.alignment = { horizontal: "center" };
    const rc = row.getCell(leftEnd + 1);
    rc.value = rt || null;
    rc.font = { bold: rb, underline: ru, italic: ri, name: "Times New Roman", size: rs };
    row.height = Math.max(ls, rs) * 1.4;
    rc.alignment = { horizontal: "center" };
  }
  ws.addRow([]);
  const centered = (text: string, font: Partial<{ bold: boolean; italic: boolean; size: number }>) => {
    const r = ws.addRow([text]);
    ws.mergeCells(r.number, 1, r.number, w);
    r.getCell(1).font = { name: "Times New Roman", ...font };
    r.getCell(1).alignment = { horizontal: "center", wrapText: true };
  };
  centered(h.title.toUpperCase(), { bold: true, size: PT.title });
  if (h.period) centered(h.period, { bold: true, size: PT.subtitle });
  if (h.subtitle) centered(h.subtitle, { italic: true, size: PT.attach });
  ws.addRow([]);
  return ws.rowCount - start;
}

/**
 * Cỡ chữ phần thân sheet Excel (sau đầu biểu): mọi ô từ dòng `from` trở đi dùng Times New Roman cỡ PT.body (12), các dòng tiêu đề cột cỡ
 * PT.colHead (14); giữ nguyên đậm / nghiêng đã đặt. Gọi sau khi dựng xong sheet.
 */
export function applyBodyFonts(ws: Worksheet, from: number, headRows: Iterable<number>): void {
  const heads = new Set(headRows);
  ws.eachRow((row, r) => {
    if (r < from) return;
    row.eachCell({ includeEmpty: true }, (c) => {
      c.font = { ...(c.font ?? {}), name: "Times New Roman", size: heads.has(r) ? PT.colHead : PT.body };
    });
  });
}
