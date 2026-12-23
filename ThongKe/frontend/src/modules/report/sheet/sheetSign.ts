/**
 * Khối "Người ký" + "Ký nháy cuối trang" cho các tờ bảng tính CHƯA có chỗ ký trong file mẫu (2026-12-22, chủ dự án: "tôi thấy nhiều biểu chưa có
 * phần thêm ký đâu") — cùng ô nhập như báo cáo động (Thêm đơn vị mình / Thêm đơn vị ngoài / Thêm dòng ký nháy), lưu kèm từng bản (data.sign),
 * vẽ dưới bảng trên màn hình và ghi sau dòng cuối của tờ khi ra Excel. Tờ nào file mẫu đã có khối ký (Người lập biểu, KT. GIÁM ĐỐC…) thì giữ
 * nguyên khối của mẫu, không thêm.
 */
import type * as ExcelJS from "exceljs";
import { PT } from "@/lib/paperHeading";
import { DEFAULT_DOC, type Reviewer, type SignerBlock } from "../conveyor/conveyorLogic";
import type { SheetModel } from "./sheetModel";

export interface SheetSign {
  signers: SignerBlock[];
  reviewers: Reviewer[];
}

const SIGN_TEXT = /người lập|lập biểu|giám đốc|trưởng phòng|kế toán trưởng/i;

/** File mẫu đã có khối ký riêng (chữ Người lập biểu / GIÁM ĐỐC / Trưởng phòng… ở bất kỳ ô nào) */
export const templateHasSigners = (model: SheetModel): boolean =>
  model.cells.some((c) => c[3] !== "f" && typeof c[4] === "string" && SIGN_TEXT.test(c[4]));

/** Như mẫu trắng của báo cáo động: một khối ký của Công ty, chưa có dòng ký nháy. */
export const defaultSign = (): SheetSign => ({ signers: DEFAULT_DOC.signers.slice(0, 1).map((s) => ({ ...s })), reviewers: [] });

/**
 * Biểu nghiệm thu nhiên liệu (NTNL-*): thành phần ký theo mẫu Excel cùng nhóm (NTNL-TONG-HOP-DNMM, NLTH-THNL-NGTHU) — Phòng KT (K/T Kế toán trưởng),
 * Phòng CV, Phòng Vật tư và K/T Giám đốc. Trước đây các tờ này chỉ có một khối "CÔNG TY CP THAN CAO SƠN – TKV / KT GIÁM ĐỐC – PHÓ GIÁM ĐỐC".
 */
const NTNL_SIGNERS: SignerBlock[] = [
  { org: "K/T KẾ TOÁN TRƯỞNG", title: "PHÓ PHÒNG KT", name: "" },
  { org: "Phòng CV", title: "Trưởng phòng", name: "" },
  { org: "Phòng Vật tư", title: "Trưởng phòng", name: "" },
  { org: "K/T GIÁM ĐỐC", title: "PHÓ GIÁM ĐỐC", name: "" },
];

/** Mặc định theo mã biểu: NTNL-* có đủ thành phần ký của nhóm; biểu khác giữ một khối ký Công ty. */
export const defaultSignFor = (code: string): SheetSign =>
  code.startsWith("NTNL-") ? { signers: NTNL_SIGNERS.map((s) => ({ ...s })), reviewers: [] } : defaultSign();

const str = (v: unknown) => (typeof v === "string" ? v : "");
const uid = (v: unknown) => (typeof v === "number" ? v : null);

/** Khối ký mặc định cũ (một khối Công ty, chưa ai nhập tên) — bản lưu còn giữ nguyên thế này coi như chưa chỉnh gì, được thay bằng mặc định mới. */
const isOldDefault = (signers: SignerBlock[]): boolean => {
  const d = defaultSign().signers;
  return signers.length === d.length && signers.every((s, i) => s.org === d[i].org && s.title === d[i].title && !s.name);
};

/** Bản lưu (có thể thiếu / sai kiểu) → khối ký đầy đủ; chưa từng lưu thì lấy mặc định. */
export function cleanSign(raw: unknown, base: SheetSign = defaultSign()): SheetSign {
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : null);
  const s = list(o.signers);
  const r = list(o.reviewers);
  const signers = s ? s.map((x) => ({ org: str(x.org), title: str(x.title), name: str(x.name), userId: uid(x.userId) })) : base.signers;
  return {
    signers: s && base.signers.length > 1 && isOldDefault(signers) ? base.signers : signers,
    reviewers: r ? r.map((x) => ({ title: str(x.title), name: str(x.name), userId: uid(x.userId) })) : base.reviewers,
  };
}

const THIN_ROWS = 4; // khoảng trống để ký giữa chức danh và tên

/**
 * Ghi khối ký vào sheet từ dòng `from`: từng cặp người ký chia nửa trái / nửa phải các cột đang hiện (Đơn vị đậm, Chức danh đậm, chừa chỗ ký,
 * Tên đậm), rồi các dòng ký nháy "Chức danh:......Tên". Trả về dòng cuối đã ghi.
 */
export function writeSignExcel(ws: ExcelJS.Worksheet, sign: SheetSign, from: number, visible: number[]): number {
  const first = visible[0] ?? 1;
  const last = visible[visible.length - 1] ?? first + 1;
  // đủ ≤ 4 người ký thì xếp một hàng ngang (chia đều các cột đang hiện); nhiều hơn thì từng cặp trái / phải như trước
  const perRow = sign.signers.length >= 3 && sign.signers.length <= 4 ? sign.signers.length : 2;
  const sides = Array.from({ length: perRow }, (_, k) => {
    const a = Math.floor((k * visible.length) / perRow);
    const b = Math.floor(((k + 1) * visible.length) / perRow) - 1;
    return [visible[a] ?? (k ? last : first), visible[Math.max(a, b)] ?? last];
  });
  const put = (r: number, c1: number, c2: number, text: string) => {
    if (c2 > c1) ws.mergeCells(r, c1, r, c2);
    const cell = ws.getCell(r, c1);
    cell.value = text;
    cell.font = { name: "Times New Roman", size: PT.other, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  };
  let r = from;
  let end = from - 1;
  for (let i = 0; i < sign.signers.length; i += perRow) {
    let height = 0;
    sign.signers.slice(i, i + perRow).forEach((p, side) => {
      const [c1, c2] = sides[side];
      const titles = p.title.split("\n");
      let y = r;
      put(y++, c1, c2, p.org);
      for (const t of titles) put(y++, c1, c2, t);
      y += THIN_ROWS;
      put(y, c1, c2, p.name);
      height = Math.max(height, y - r + 1);
    });
    end = r + height - 1;
    r += height + 1;
  }
  for (const p of sign.reviewers) {
    const cell = ws.getCell(r, first);
    cell.value = `${p.title}:......................${p.name}`;
    cell.font = { name: "Times New Roman", size: PT.other };
    cell.alignment = { horizontal: "left", vertical: "middle" };
    end = r++;
  }
  return end;
}
