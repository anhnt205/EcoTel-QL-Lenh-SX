/**
 * Chỗ ký CÓ SẴN trong tờ mẫu (2026-12-27, chủ dự án đồng ý: chữ ký vào đúng ô ký của mẫu) — khối cuối trang kiểu
 * "Quản đốc / Phòng KT + Phó Phòng / KT. GIÁM ĐỐC" rồi chừa vài dòng trống và tới tên người. Chỉ đọc các ô đang HIỆN dưới thân bảng.
 */
export interface FootCell {
  /** khoá ô (hàng * 4096 + cột gốc) để đánh dấu lại trên bảng */
  id: number;
  row: number;
  /** vị trí cột đang hiện (0, 1, 2…) và số cột ô chiếm */
  col: number;
  span: number;
  text: string;
}

export interface SheetSlot {
  /** chức danh, mỗi dòng một chữ trong mẫu */
  title: string;
  /** ô tên người ký trong mẫu; không có thì ô trống ở (hàng `nameRow`, cột `col`) */
  nameId: number | null;
  nameRow: number;
  col: number;
  name: string;
  /** hàng cuối của khối chức danh — khoảng từ đây tới hàng tên là chỗ đóng chữ ký */
  titleEnd: number;
}

const squash = (s: string) => s.replace(/\s+/g, " ").trim();
const TITLE = /^(người lập( biểu)?|lập biểu|((kt\.?|k\/t\.?) ?)?(giám đốc|kế toán trưởng)|quản đốc|trưởng phòng|phó phòng|phó giám đốc|phòng (kt|cv|ktvt|vật tư|kế toán|tc|tclđ|đksx|kỹ thuật|tổ chức))(?![\p{L}])/iu;
const NAME = /^\p{Lu}\p{Ll}*( \p{Lu}\p{Ll}*){1,4}$/u;
/** dòng trống tối thiểu / tối đa giữa chức danh và tên */
const NAME_FROM = 2;
const NAME_TO = 12;
const NAME_DEFAULT = 5;
/** lệch tâm tối đa (số cột) giữa chức danh và tên */
const MAX_OFFSET = 6;

export const isSignTitle = (text: string): boolean => {
  const t = squash(text);
  return t.length > 0 && t.length <= 40 && TITLE.test(t);
};

const center = (c: { col: number; span: number }) => c.col + (c.span - 1) / 2;

export function findSignSlots(cells: FootCell[]): SheetSlot[] {
  const titles = cells.filter((c) => isSignTitle(c.text)).sort((a, b) => a.row - b.row || a.col - b.col);
  // chức danh nhiều dòng ("KT. GIÁM ĐỐC" / "PHÓ GIÁM ĐỐC", "Phòng KT" / "Phó Phòng"): các ô sát dòng, gần cột là một khối
  const blocks: { parts: FootCell[]; col: number; span: number; last: number }[] = [];
  for (const t of titles) {
    // nhiều khối đủ gần thì vào khối thẳng cột nhất ("Phó Phòng" thuộc "Phòng KT" đứng ngay trên, không thuộc "Quản đốc" bên cạnh)
    const block = blocks
      .filter((b) => t.row > b.last && t.row - b.last <= 2 && Math.abs(center(t) - center(b)) <= 2)
      .sort((a, b) => Math.abs(center(t) - center(a)) - Math.abs(center(t) - center(b)))[0];
    if (block) {
      block.parts.push(t);
      block.last = t.row;
    } else blocks.push({ parts: [t], col: t.col, span: t.span, last: t.row });
  }
  const names = cells.filter((c) => !isSignTitle(c.text) && NAME.test(squash(c.text)));
  // ghép tên gần nhất trước, mỗi tên một chỗ ký
  const pairs = blocks
    .flatMap((block) => names.map((name) => ({ block, name, gap: name.row - block.last, off: Math.abs(center(name) - center(block)) })))
    .filter((p) => p.gap >= NAME_FROM && p.gap <= NAME_TO && p.off <= MAX_OFFSET)
    .sort((a, b) => a.off - b.off || a.gap - b.gap);
  const nameOf = new Map<(typeof blocks)[number], FootCell>();
  const used = new Set<number>();
  for (const p of pairs) {
    if (nameOf.has(p.block) || used.has(p.name.id)) continue;
    nameOf.set(p.block, p.name);
    used.add(p.name.id);
  }
  const usual = [...nameOf.values()].map((n) => n.row).sort((a, b) => a - b)[0];
  return blocks
    .map((block) => {
      const name = nameOf.get(block);
      return {
        title: block.parts.map((p) => squash(p.text)).join("\n"),
        nameId: name?.id ?? null,
        nameRow: name?.row ?? (usual && usual > block.last ? usual : block.last + NAME_DEFAULT),
        col: name?.col ?? block.col,
        name: name ? squash(name.text) : "",
        titleEnd: block.last,
      };
    })
    .sort((a, b) => a.col - b.col);
}
