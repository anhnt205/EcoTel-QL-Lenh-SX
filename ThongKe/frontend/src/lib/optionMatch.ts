/**
 * Khớp chữ gõ/dán với lựa chọn của ô combo theo MÃ hoặc TÊN (2026-12-05, chủ dự án: "tất cả các cột combo box check theo mã hoặc
 * tên nhé, hiển thị theo mã nhưng khi ấn vào thì hiển thị dạng mã-tên"). Lựa chọn dạng { value: mã, label: "mã - tên" }.
 *
 * Thứ tự: đúng mã → mã không phân biệt hoa thường → mã / nhãn / tên sau chuẩn hoá (bỏ dấu tiếng Việt, hoa thường, khoảng trắng,
 * dấu chấm cuối). Tên trùng nhiều mã → `ambiguous` (không tự chọn bừa — người dùng chọn theo mã).
 */
/**
 * `code` (tuỳ chọn, 2026-12-05): MÃ riêng của lựa chọn có GIÁ TRỊ là TÊN (vd ô Đối chiếu lưu tên nơi nhận tải) — gõ/dán mã vẫn
 * khớp đúng lựa chọn, ô combo hiện mã sau khi chọn. Lựa chọn có giá trị = mã thì không cần trường này.
 */
export type MatchOpt = string | { value: string; label: string; code?: string };

export const normText = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "");

const valueOf = (o: MatchOpt) => (typeof o === "string" ? o : o.value);
const labelOf = (o: MatchOpt) => (typeof o === "string" ? o : o.label);
const ownCodeOf = (o: MatchOpt) => (typeof o === "string" ? "" : (o.code ?? "").trim());
/** Phần tên của nhãn "mã - tên" (nhãn không có mã thì chính là nhãn). */
const nameOf = (o: MatchOpt) => {
  const l = labelOf(o);
  for (const p of [valueOf(o), ownCodeOf(o)]) if (p && l.startsWith(`${p} - `)) return l.slice(p.length + 3);
  return l;
};

export interface OptionMatch {
  /** mã khớp (undefined = không khớp / trùng tên) */
  value?: string;
  /** các mã trùng tên khi tên khớp nhiều lựa chọn */
  ambiguous?: string[];
}

export function matchOption(opts: readonly MatchOpt[], raw: string): OptionMatch {
  const t = (raw ?? "").trim();
  if (!t) return {};
  const exact = opts.find((o) => valueOf(o) === t);
  if (exact) return { value: valueOf(exact) };
  const ci = opts.filter((o) => valueOf(o).toLowerCase() === t.toLowerCase());
  if (ci.length === 1) return { value: valueOf(ci[0]) };
  const k = normText(t);
  const byCode = opts.filter((o) => normText(valueOf(o)) === k);
  if (byCode.length === 1) return { value: valueOf(byCode[0]) };
  const byOwnCode = opts.filter((o) => ownCodeOf(o) && normText(ownCodeOf(o)) === k);
  if (byOwnCode.length === 1) return { value: valueOf(byOwnCode[0]) };
  const byLabel = opts.filter((o) => normText(labelOf(o)) === k);
  if (byLabel.length === 1) return { value: valueOf(byLabel[0]) };
  const byName = opts.filter((o) => normText(nameOf(o)) === k);
  if (byName.length === 1) return { value: valueOf(byName[0]) };
  const many = byCode.length > 1 ? byCode : byLabel.length > 1 ? byLabel : byName;
  return many.length > 1 ? { ambiguous: many.map(valueOf) } : {};
}

/** Mã khớp, không khớp (hoặc trùng tên) thì giữ nguyên chữ để ô báo lỗi. */
export const canonicalOption = (opts: readonly MatchOpt[], raw: string): string => matchOption(opts, raw).value ?? (raw ?? "").trim();

/** Lọc danh sách xổ xuống khi gõ: chứa chữ gõ trong mã hoặc nhãn "mã - tên" (bỏ dấu, không phân biệt hoa thường). */
export const optionContains = (o: MatchOpt, term: string) => {
  const k = normText(term);
  return !k || normText(valueOf(o)).includes(k) || normText(labelOf(o)).includes(k);
};

/** Lỗi của một ô combo (null = hợp lệ / trống). */
export function comboProblem(label: string, opts: readonly MatchOpt[], raw: string): string | null {
  const v = (raw ?? "").trim();
  if (!v || opts.length === 0) return null;
  const m = matchOption(opts, v);
  if (m.value) return null;
  if (m.ambiguous) return `${label}: «${v}» trùng tên nhiều mã (${m.ambiguous.slice(0, 4).join(", ")}${m.ambiguous.length > 4 ? "…" : ""}) — chọn theo mã`;
  return `${label}: «${v}» không có trong danh mục`;
}
