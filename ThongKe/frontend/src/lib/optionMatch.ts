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

const normTextRaw = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim()
    .replace(/[.\s]+$/, "");

// 2026-12-08 (hiệu năng — "chọn 200 dòng ấn chỉnh sửa thì treo và giật"): chuẩn hoá (bỏ dấu) là phép tốn nhất khi so mã/tên và
// được gọi lại hàng trăm nghìn lần cho cùng một chữ (mỗi ô combo × mỗi lựa chọn × mỗi lần vẽ/kiểm lỗi) → nhớ kết quả.
const normCache = new Map<string, string>();
export const normText = (s: string): string => {
  let v = normCache.get(s);
  if (v === undefined) {
    if (normCache.size > 50_000) normCache.clear(); // chặn phình bộ nhớ
    v = normTextRaw(s);
    normCache.set(s, v);
  }
  return v;
};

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

/**
 * BẢNG TRA của một danh sách lựa chọn (2026-12-08, hiệu năng): dựng MỘT lần cho mỗi mảng (WeakMap theo tham chiếu mảng — các ô
 * combo dùng chung mảng lựa chọn đã ghi nhớ), sau đó mỗi lần khớp là O(1) thay vì quét cả danh sách tới 6 lượt (mỗi lượt bỏ dấu
 * từng mục). Mỗi khoá → danh sách giá trị (giữ thứ tự gốc) để vẫn nhận ra "trùng nhiều mã".
 */
interface OptIndex {
  exact: Map<string, string>;
  lower: Map<string, string[]>;
  code: Map<string, string[]>;
  ownCode: Map<string, string[]>;
  label: Map<string, string[]>;
  name: Map<string, string[]>;
}
const indexCache = new WeakMap<readonly MatchOpt[], OptIndex>();
const push = (m: Map<string, string[]>, k: string, v: string) => {
  const a = m.get(k);
  if (a) a.push(v);
  else m.set(k, [v]);
};
function indexOf(opts: readonly MatchOpt[]): OptIndex {
  let ix = indexCache.get(opts);
  if (ix) return ix;
  ix = { exact: new Map(), lower: new Map(), code: new Map(), ownCode: new Map(), label: new Map(), name: new Map() };
  for (const o of opts) {
    const v = valueOf(o);
    if (!ix.exact.has(v)) ix.exact.set(v, v);
    push(ix.lower, v.toLowerCase(), v);
    push(ix.code, normText(v), v);
    const own = ownCodeOf(o);
    if (own) push(ix.ownCode, normText(own), v);
    push(ix.label, normText(labelOf(o)), v);
    push(ix.name, normText(nameOf(o)), v);
  }
  indexCache.set(opts, ix);
  return ix;
}

export function matchOption(opts: readonly MatchOpt[], raw: string): OptionMatch {
  const t = (raw ?? "").trim();
  if (!t) return {};
  const ix = indexOf(opts);
  const exact = ix.exact.get(t);
  if (exact !== undefined) return { value: exact };
  const ci = ix.lower.get(t.toLowerCase()) ?? [];
  if (ci.length === 1) return { value: ci[0] };
  const k = normText(t);
  const byCode = ix.code.get(k) ?? [];
  if (byCode.length === 1) return { value: byCode[0] };
  const byOwnCode = ix.ownCode.get(k) ?? [];
  if (byOwnCode.length === 1) return { value: byOwnCode[0] };
  const byLabel = ix.label.get(k) ?? [];
  if (byLabel.length === 1) return { value: byLabel[0] };
  const byName = ix.name.get(k) ?? [];
  if (byName.length === 1) return { value: byName[0] };
  const many = byCode.length > 1 ? byCode : byLabel.length > 1 ? byLabel : byName;
  return many.length > 1 ? { ambiguous: [...many] } : {};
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
