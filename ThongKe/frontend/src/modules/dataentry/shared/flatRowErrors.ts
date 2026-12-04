/**
 * LỖI THEO DÒNG của bảng nhập liệu nhiều dòng (Vận tải / Khai thác) — 2026-12-04, chủ dự án: "hiện lỗi ghi rõ dòng nào,
 * thiếu trường gì ra" (trước: "Bản ghi #25, chuyến #1: Nhóm hàng không được để trống" — số của PHIẾU đã gom, không khớp số
 * dòng trên bảng, và chỉ báo lỗi đầu tiên).
 *
 * Mỗi lỗi gắn với SỐ DÒNG thật (STT) và (nếu biết) các CỘT liên quan để tô đỏ đúng ô.
 */
export interface RowProblem {
  /** khoá cột của bảng (để tô đỏ ô); trống = lỗi chung của dòng */
  keys?: string[];
  msg: string;
  /** ô bắt buộc để TRỐNG (chỉ báo khi bấm Xác nhận — 2026-12-05). Không đặt thì suy từ chữ "thiếu …" ở đầu thông báo. */
  missing?: boolean;
}

export interface RowErrors {
  id: string;
  /** số dòng (STT) */
  n: number;
  /** mô tả ngắn dòng, vd "xe 12C, 3/12 ca 1" */
  where: string;
  problems: RowProblem[];
  /** nhãn thay cho "Dòng N" trong danh sách lỗi (vd "Cột 2" ở bảng ma trận, "Họ tên" ở biểu một bản ghi) — 2026-12-05 */
  label?: string;
}

/** "X không được để trống" → "thiếu «nhãn cột»"; còn lại → "«nhãn cột»: thông báo". */
export function problemOf(label: string, message: string, keys?: string[]): RowProblem {
  return { keys, msg: /không được để trống/i.test(message) ? `thiếu ${label}` : `${label}: ${message}` };
}

/** Bỏ tiền tố vị trí cũ ("Dòng 3: ", "Chuyến #1: ", "Bản ghi #2, chuyến #1: ") — vị trí giờ ghi theo số dòng. */
export function stripLocation(message: string): string {
  return message.replace(/^(Dòng \d+|Chuyến #\d+|Bản ghi #\d+(, (dòng )?chuyến #\d+)?)\s*:\s*/i, "").trim();
}

/** Gỡ trùng thông báo trong một dòng (giữ thứ tự). */
export function uniqProblems(list: RowProblem[]): RowProblem[] {
  const seen = new Set<string>();
  return list.filter((p) => (seen.has(p.msg) ? false : (seen.add(p.msg), true)));
}

/** Chữ của từng dòng lỗi ("Dòng 25 (xe 12C): thiếu Nhóm hàng; …"), tối đa `max` dòng + dòng "… và N dòng khác". */
export function errorLines(errs: RowErrors[], max = 12): string[] {
  // 2026-12-05 (chủ dự án: "ghi dòng số: lỗi nhé (không cần 3/1 hay CS)", "cả 2 bảng"): chỉ "Dòng N: …", bỏ phần (xe, ngày, ca)
  const lines = errs.slice(0, max).map((e) => `${e.label ?? `Dòng ${e.n}`}: ${e.problems.map((p) => p.msg).join("; ")}`);
  if (errs.length > max) lines.push(`… và ${errs.length - max} dòng lỗi khác`);
  return lines;
}
