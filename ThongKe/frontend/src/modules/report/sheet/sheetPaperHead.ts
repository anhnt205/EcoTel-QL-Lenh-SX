/**
 * Đầu trang THEO CHUẨN BÁO CÁO ĐỘNG cho các tờ bảng tính ĐKSX (2026-12-22, chủ dự án: "lấy tiêu chuẩn bố trí của báo cáo động để làm tiêu chí cho
 * các báo cáo còn lại"): trái Công ty / Đơn vị, phải Quốc hiệu / Tiêu ngữ / "Cửa Ông, ngày …", giữa Tiêu đề / Nội dung / Đính kèm biên bản —
 * cùng ô nhập "1. Tiêu đề báo cáo" + "2. Đầu trang" như báo cáo động, lưu kèm từng bản (data.head). Các dòng đầu trang cũ của file mẫu (phía
 * trên khung bảng) được ẩn — không chèn / xoá dòng nên công thức, ô đã lưu, nguồn số vẫn đúng toạ độ.
 */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import { TEXT_KEYS, type TextKey } from "../conveyor/conveyorLogic";
import { tableRegion, type CellRec, type SheetModel } from "./sheetModel";

export type HeadTexts = Record<TextKey, string>;

/** Tiêu đề mặc định của từng tờ dùng đầu trang chuẩn */
export const PAPER_HEAD_TITLES: Record<string, string> = {
  "KSX-P-A": "THEO DÕI XÚC ĐẤT PA", // mẫu chủ dự án gửi lại 2026-12-22
  "KSX-BC-KHAI-THAC": "ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ", // bản chép của PA (2026-12-22)
  "KSX-VAN-CHUYEN-NOI-BO": "BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN NỘI BỘ THEO PHÂN XƯỞNG VẬN TẢI",
  "KSX-BUN-MOONG-CN": "THEO DÕI XÚC BÙN MOONG - CN",
};

export const usesPaperHead = (code: string) => code in PAPER_HEAD_TITLES;

export function defaultHeadTexts(code: string, year: number, month: number): HeadTexts {
  return {
    leftTop: "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV",
    leftOrg: "PHÒNG ĐKSX",
    rightTop: "CỘNG HOÀ XÃ HỘI CHỦ NGHĨA VIỆT NAM",
    motto: "Độc lập - Tự do - Hạnh phúc",
    placeDate: `Cửa Ông, ngày ...... tháng ...... năm ${year}`,
    title: PAPER_HEAD_TITLES[code] ?? "",
    subtitle: `THÁNG ${month} NĂM ${year}`,
    attach: "",
  };
}

/** Bản lưu (có thể thiếu ô / sai kiểu) → đủ 8 ô; ô thiếu lấy theo mặc định. */
export function cleanHeadTexts(raw: unknown, base: HeadTexts): HeadTexts {
  const o = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const out = { ...base };
  for (const k of TEXT_KEYS) if (typeof o[k] === "string") out[k] = o[k] as string;
  return out;
}

/** Mẫu với các dòng phía trên khung bảng ẩn đi (đầu trang cũ của file mẫu) — đầu trang chuẩn vẽ thay. */
export function hideOldHead(model: SheetModel): SheetModel {
  const top = tableRegion(model)?.top ?? 1;
  if (top <= 1) return model;
  const rows = Array.from({ length: top - 1 }, (_, i) => i + 1);
  return { ...model, hiddenRows: [...new Set([...model.hiddenRows, ...rows])].sort((a, b) => a - b) };
}

const lines = (t: string) => (t.trim() ? t.split("\n") : []);

/** Số dòng Excel mà {@link writeHeadExcel} ghi — bảng bắt đầu ngay sau. */
export function headRowCount(h: HeadTexts): number {
  const top = Math.max(lines(h.leftTop).length + lines(h.leftOrg).length, lines(h.rightTop).length + lines(h.motto).length + lines(h.placeDate).length);
  const mid = lines(h.title).length + lines(h.subtitle).length + lines(h.attach).length;
  return top + 1 + mid + 1;
}

/**
 * Ghi đầu trang chuẩn vào các dòng 1…headRowCount của sheet: nửa trái (Công ty 14, Đơn vị 12 đậm gạch chân), nửa phải (Quốc hiệu 16 đậm, Tiêu ngữ 14
 * đậm gạch chân, nơi ngày 12 nghiêng), một dòng trống, rồi giữa tờ Tiêu đề 16 / Nội dung 14 / Đính kèm 12 nghiêng, một dòng trống.
 * `visible`: các cột đang hiện của bảng (trái → phải).
 */
export function writeHeadExcel(ws: ExcelJS.Worksheet, h: HeadTexts, visible: number[]): void {
  const first = visible[0] ?? 1;
  const last = visible[visible.length - 1] ?? first + 1;
  const half = Math.max(1, Math.floor(visible.length / 2));
  const L = [first, visible[half - 1] ?? first];
  const R = [visible[half] ?? last, last];
  type Ln = { text: string; size: number; bold?: boolean; underline?: boolean; italic?: boolean };
  const left: Ln[] = [...lines(h.leftTop).map((text) => ({ text, size: PT.company })), ...lines(h.leftOrg).map((text) => ({ text, size: PT.unit, bold: true, underline: true }))];
  const right: Ln[] = [
    ...lines(h.rightTop).map((text) => ({ text, size: PT.nation, bold: true })),
    ...lines(h.motto).map((text) => ({ text, size: PT.motto, bold: true, underline: true })),
    ...lines(h.placeDate).map((text) => ({ text, size: PT.other, italic: true })),
  ];
  const put = (r: number, c1: number, c2: number, l: Ln) => {
    if (c2 > c1) ws.mergeCells(r, c1, r, c2);
    const cell = ws.getCell(r, c1);
    cell.value = l.text;
    cell.font = { name: "Times New Roman", size: l.size, bold: !!l.bold, underline: !!l.underline, italic: !!l.italic };
    cell.alignment = { horizontal: "center", vertical: "middle" };
    ws.getRow(r).height = Math.max(ws.getRow(r).height ?? 0, l.size * 1.45);
  };
  const top = Math.max(left.length, right.length);
  for (let i = 0; i < top; i++) {
    if (left[i]) put(i + 1, L[0], L[1], left[i]);
    if (right[i]) put(i + 1, R[0], R[1], right[i]);
  }
  let r = top + 2;
  const mid: Ln[] = [
    ...lines(h.title).map((text) => ({ text, size: PT.title, bold: true })),
    ...lines(h.subtitle).map((text) => ({ text, size: PT.subtitle, bold: true })),
    ...lines(h.attach).map((text) => ({ text, size: PT.attach, italic: true })),
  ];
  for (const l of mid) put(r++, first, last, l);
  // tiêu đề và nội dung cách nhau ra chút (chủ dự án 2026-12-22)
  const sub = top + 2 + lines(h.title).length;
  if (lines(h.subtitle).length) ws.getRow(sub).height = PT.subtitle * 2;
}

/**
 * Cỡ chữ chung trong khung bảng (chủ dự án 2026-12-23: "tôi bảo báo cáo bạn làm chung size chữ như tôi đã nhắn mà"): hàng tiêu đề cột
 * (trên dataStart) = PT.colHead, thân bảng = PT.body — như báo cáo động; file mẫu từng để 20–24pt. Dòng thân bảng cao quá thì thu về vừa chữ.
 */
export function standardFonts(model: SheetModel): SheetModel {
  const region = tableRegion(model);
  if (!region) return model;
  const styles = [...model.styles];
  const made = new Map<string, number>();
  const cells = model.cells.map((x) => {
    const [r, , st] = x;
    const cur = st ? model.styles[st - 1] : undefined;
    if (r < region.top || r > region.bottom || !cur) return x;
    const sz = r < model.dataStart ? PT.colHead : PT.body;
    if (cur.sz === sz) return x;
    const key = `${st}:${sz}`;
    let idx = made.get(key);
    if (idx === undefined) {
      styles.push({ ...cur, sz });
      idx = styles.length;
      made.set(key, idx);
    }
    const y = [...x] as CellRec;
    y[2] = idx;
    return y;
  });
  const heights = { ...model.heights };
  const bodyMax = Math.round(PT.body * 1.7);
  for (let r = Math.max(region.top, model.dataStart); r <= region.bottom; r++) {
    const h = heights[String(r)];
    if (h && h > bodyMax) heights[String(r)] = bodyMax;
  }
  return { ...model, styles, cells, heights };
}
