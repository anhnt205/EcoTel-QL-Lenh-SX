/**
 * Ghép CỘT cho cửa sổ "Nhập liệu thông minh (Ảnh/Excel)": đọc TÊN CỘT trong dòng tiêu đề của dữ liệu dán/tải vào để biết cột nào
 * của Excel đi vào ô nào của bảng nhập; không có dòng tiêu đề thì ghép theo thứ tự và người dùng chọn lại từng cột.
 *
 * Bản sao giống hệt ở `WebApp/Frontend/src/lib/importMapping.ts` (hai ứng dụng không dùng chung mã nguồn) — sửa thì sửa cả hai.
 */

/** So khớp không phân biệt hoa/thường, dấu tiếng Việt, dấu cách thừa; bỏ dấu * bắt buộc và phần chú thích trong ngoặc. */
export const normLabel = (s: string): string =>
  String(s ?? "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\*/g, "")
    .replace(/\s+/g, " ")
    .trim();

/** Bỏ phần "(…)" cuối nhãn — "Gầu xúc (m³)" ↔ "Gầu xúc". */
const bare = (s: string) => normLabel(s).replace(/\s*\([^)]*\)\s*$/, "").trim();

export interface MapTarget {
  key: string;
  label: string;
}

/** Điểm khớp giữa một ô tiêu đề và một nhãn trường: 3 = đúng nhãn / khoá, 2 = đúng khi bỏ "(…)", 0 = không khớp. */
function score(cell: string, t: MapTarget): number {
  const c = normLabel(cell);
  if (!c) return 0;
  if (c === normLabel(t.label) || c === normLabel(t.key)) return 3;
  if (bare(cell) === bare(t.label) && bare(cell) !== "") return 2;
  return 0;
}

/**
 * Dòng `row` có phải DÒNG TIÊU ĐỀ không? Trả về ghép cột (chỉ số cột nguồn → chỉ số trường, -1 = bỏ qua) nếu khớp đủ nhiều nhãn,
 * ngược lại trả về null. Mỗi trường chỉ nhận một cột (cột khớp tốt nhất, cột đứng trước thắng khi bằng điểm).
 */
export function detectHeader(row: string[], targets: MapTarget[]): number[] | null {
  const best: { col: number; sc: number }[] = targets.map(() => ({ col: -1, sc: 0 }));
  row.forEach((cell, j) => {
    targets.forEach((t, fi) => {
      const sc = score(cell, t);
      if (sc > best[fi].sc) best[fi] = { col: j, sc };
    });
  });
  const mapping = row.map(() => -1);
  let hits = 0;
  best.forEach((b, fi) => {
    if (b.col >= 0 && mapping[b.col] === -1) {
      mapping[b.col] = fi;
      hits++;
    }
  });
  const nonEmpty = row.filter((c) => String(c ?? "").trim() !== "").length;
  // đủ nhiều ô khớp nhãn thì mới coi là tiêu đề (tránh nhận nhầm dòng dữ liệu tình cờ trùng một nhãn)
  return hits >= Math.max(1, Math.floor(Math.min(nonEmpty, targets.length) / 2)) ? mapping : null;
}

/** Dòng này có giống một dòng tiêu đề không (dùng để bỏ dòng tiêu đề lặp lại khi dán thêm). */
export const looksLikeHeader = (row: string[], targets: MapTarget[]): boolean => detectHeader(row, targets) !== null;
