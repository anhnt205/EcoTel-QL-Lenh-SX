/**
 * Ô chọn tham chiếu danh mục khác: HIỂN THỊ "mã - tên" nhưng khớp/tra cứu theo MÃ (chủ dự án chốt 2026-11-20: mã chính xác hơn tên —
 * tên có thể trùng, viết khác nhau giữa các file). Danh mục không có mã thì dùng tên. Tên vẫn được chấp nhận làm phương án dự phòng
 * nhưng CHỈ khi tên đó là duy nhất (trùng tên giữa nhiều bản ghi thì bỏ qua, tránh gán nhầm âm thầm).
 */
export interface RefItem {
  id: number;
  code?: string | null;
  name?: string | null;
}

export interface RefOption {
  /** id của bản ghi (giá trị gửi lên backend). */
  value: string;
  /** Chữ hiển thị: "mã - tên" (không có mã thì tên). */
  label: string;
  /** Mã — khoá khớp chính khi dán/nhập. */
  code?: string;
  /** Tên — chỉ dùng dự phòng khi dán/nhập tên thay vì mã. */
  alt?: string[];
  /** Toàn bộ bản ghi gốc của lựa chọn (để ô khác trong dòng lấy giá trị kéo theo, vd Gầu xúc theo Chủng loại máy xúc). */
  data?: Record<string, unknown>;
}

const clean = (v: unknown) => String(v ?? "").trim();

/** So khớp không phân biệt hoa/thường, dấu tiếng Việt và dấu cách thừa. */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/** Khớp một chữ dán/nhập với danh sách lựa chọn: MÃ trước, rồi nhãn "mã - tên"/id, cuối cùng mới tên (chỉ khi duy nhất). */
export function matchRefOption<T extends RefOption>(opts: T[], raw: string): T | undefined {
  const k = norm(raw);
  return (
    opts.find((o) => o.code && norm(o.code) === k) ??
    opts.find((o) => norm(o.label) === k || o.value === raw) ??
    (() => {
      const byName = opts.filter((o) => o.alt?.some((a) => norm(a) === k));
      return byName.length === 1 ? byName[0] : undefined;
    })() ??
    // 2026-12-05 (chủ dự án: "copy có dấu . (ví dụ P2.) mà trong danh mục chỉ có P2 thì nhận theo P2 còn trong danh mục có P2.
    // thì nhận theo P2."): không khớp đúng y thì so BỎ DẤU CHẤM CUỐI — chỉ nhận khi DUY NHẤT (mã trước, rồi tên)
    (() => {
      const d = noDot(k);
      if (!d) return undefined;
      const byCode = opts.filter((o) => o.code && noDot(norm(o.code)) === d);
      if (byCode.length) return byCode.length === 1 ? byCode[0] : undefined;
      const byName = opts.filter((o) => o.alt?.some((a) => noDot(norm(a)) === d));
      return byName.length === 1 ? byName[0] : undefined;
    })()
  );
}
const noDot = (s: string) => s.replace(/[.\s]+$/, "");

/** Nhãn hiển thị của MỌI ô chọn danh mục: "mã - tên" (chỉ có một trong hai thì hiện cái đó; mã trùng tên thì hiện một lần). */
export function refLabel(code?: string | null, name?: string | null): string {
  const c = clean(code);
  const n = clean(name);
  return c && n && c !== n ? `${c} - ${n}` : c || n;
}

/**
 * Props cho `<option>` của ô chọn gốc (`<select>`) trong màn danh mục (2026-12-05, chủ dự án: "tất cả các ô combo box hiện theo
 * dạng mã-tên để user chọn, còn sau khi chọn thì hiện mã trong ô cho gọn"): chữ của option = MÃ (ô đóng hiện mã), `data-label` =
 * "mã - tên" (danh sách tìm kiếm của lib/selectSearch và dán Excel của lib/gridKeyboard đọc nhãn này). Dùng:
 * `<option key={id} value={id} {...refOptionProps(code, name)} />`. CHỈ dùng trong vùng `.tkc` / `.tkc-modal-overlay` (nơi có
 * danh sách tìm kiếm) — ngoài vùng đó danh sách gốc của trình duyệt chỉ hiện mã.
 */
export function refOptionProps(code?: string | null, name?: string | null): { "data-label": string; children: string } {
  const c = clean(code);
  return { "data-label": refLabel(c, name), children: c || clean(name) };
}

/**
 * Hàm nhãn cho ô chọn NHIỀU giá trị là MÃ (bộ lọc Số xe / Máy xúc…): mã → "mã - tên" để hiện trong danh sách (thẻ đã chọn vẫn hiện
 * mã); giá trị không phải mã trong danh mục thì giữ nguyên.
 */
export function codeNameLabeler(list: readonly { code?: string | null; name?: string | null }[]): (v: string) => string {
  const m = new Map<string, string>();
  for (const it of list) {
    const c = clean(it.code);
    if (c && !m.has(c)) m.set(c, refLabel(c, it.name));
  }
  return (v: string) => m.get(v) ?? v;
}

/** Lựa chọn cho ô chọn: nhãn "mã - tên"; khớp theo mã trước. */
export function toRefOptions(list: RefItem[]): RefOption[] {
  return list.map((it) => {
    const code = clean(it.code);
    const name = clean(it.name);
    const label = refLabel(code, name);
    return { value: String(it.id), label, ...(code ? { code } : null), ...(name ? { alt: [name] } : null), data: it as unknown as Record<string, unknown> };
  });
}

/** Bảng tra (chữ thường) → id cho file Excel: mã trước, rồi "mã - tên", rồi tên duy nhất. */
export function buildRefLookup(list: RefItem[]): Map<string, number> {
  const map = new Map<string, number>();
  for (const it of list) {
    const code = clean(it.code).toLowerCase();
    if (code && !map.has(code)) map.set(code, it.id);
  }
  for (const o of toRefOptions(list)) {
    const key = o.label.toLowerCase();
    if (key && !map.has(key)) map.set(key, Number(o.value));
  }
  const nameCount = new Map<string, number>();
  for (const it of list) {
    const n = clean(it.name).toLowerCase();
    if (n) nameCount.set(n, (nameCount.get(n) ?? 0) + 1);
  }
  for (const it of list) {
    const n = clean(it.name).toLowerCase();
    if (n && nameCount.get(n) === 1 && !map.has(n)) map.set(n, it.id);
  }
  return map;
}
