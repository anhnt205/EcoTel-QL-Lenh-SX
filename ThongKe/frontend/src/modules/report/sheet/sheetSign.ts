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

// + "Quản đốc / Phòng KT / Phòng CV / Phòng Vật tư / Phó phòng": khối ký của 6 biểu nghiệm thu nhiên liệu (NTNL-*); thiếu các chữ này thì tờ bị chèn thêm
// một khối "KT GIÁM ĐỐC – PHÓ GIÁM ĐỐC" thừa bên cạnh khối ký của chính mẫu (2026-12-23, chủ dự án báo biểu Ctr KT-1 sai thành phần ký)
const SIGN_TEXT = /người lập|lập biểu|giám đốc|trưởng phòng|kế toán trưởng|quản đốc|phòng (kt|cv|vật tư)\b|phó phòng/i;

/** File mẫu đã có khối ký riêng (chữ Người lập biểu / GIÁM ĐỐC / Quản đốc / Phòng KT… ở bất kỳ ô nào) */
export const templateHasSigners = (model: SheetModel): boolean =>
  model.cells.some((c) => c[3] !== "f" && typeof c[4] === "string" && SIGN_TEXT.test(c[4]));

/** Như mẫu trắng của báo cáo động: một khối ký của Công ty, chưa có dòng ký nháy. */
export const defaultSign = (): SheetSign => ({ signers: DEFAULT_DOC.signers.slice(0, 1).map((s) => ({ ...s })), reviewers: [] });

const str = (v: unknown) => (typeof v === "string" ? v : "");
const uid = (v: unknown) => (typeof v === "number" ? v : null);

/** Bản lưu (có thể thiếu / sai kiểu) → khối ký đầy đủ; chưa từng lưu thì lấy mặc định. */
export function cleanSign(raw: unknown, base: SheetSign = defaultSign()): SheetSign {
  if (!raw || typeof raw !== "object") return base;
  const o = raw as Record<string, unknown>;
  const list = (v: unknown) => (Array.isArray(v) ? v.filter((x) => x && typeof x === "object") as Record<string, unknown>[] : null);
  const s = list(o.signers);
  const r = list(o.reviewers);
  return {
    signers: s ? s.map((x) => ({ org: str(x.org), title: str(x.title), name: str(x.name), userId: uid(x.userId) })) : base.signers,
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
  const half = Math.max(1, Math.floor(visible.length / 2));
  const sides = [
    [first, visible[half - 1] ?? first],
    [visible[half] ?? last, last],
  ];
  const put = (r: number, c1: number, c2: number, text: string) => {
    if (c2 > c1) ws.mergeCells(r, c1, r, c2);
    const cell = ws.getCell(r, c1);
    cell.value = text;
    cell.font = { name: "Times New Roman", size: PT.other, bold: true };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
  };
  let r = from;
  let end = from - 1;
  for (let i = 0; i < sign.signers.length; i += 2) {
    let height = 0;
    sign.signers.slice(i, i + 2).forEach((p, side) => {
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
