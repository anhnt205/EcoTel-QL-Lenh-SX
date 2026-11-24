import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Lưu NHÁP bản nhập dở của các cửa sổ "Thêm mới" (nhiều dòng) vào localStorage của trình duyệt này.
 *
 *  - Tự lưu sau khi ngừng gõ ~0,5 giây; đóng cửa sổ / tải lại trang / mất mạng đều không mất dữ liệu đã nhập.
 *  - Mở lại cửa sổ: nếu có nháp thì hiện thanh "Có bản nháp chưa lưu" → [Khôi phục] / [Bỏ nháp] (KHÔNG tự đổ vào bảng,
 *    để người dùng chủ động quyết định). Trong lúc chưa chọn, nháp cũ được giữ nguyên, không bị ghi đè bởi bảng trống.
 *  - Lưu thành công → `clear()` xoá nháp. Bấm Huỷ / đóng cửa sổ → nháp GIỮ LẠI (đó chính là mục đích).
 *  - Nháp quá 14 ngày tự bỏ. Bảng trống hoàn toàn thì không lưu (và xoá nháp đang có nếu người dùng đã xoá hết).
 * Chỉ lưu giá trị nhập (chuỗi/số), không lưu mật khẩu hay token; dữ liệu chỉ nằm trong trình duyệt của người dùng.
 */
const PREFIX = "tk-draft:v1:";
const MAX_AGE_MS = 14 * 24 * 3600 * 1000;
const DEBOUNCE_MS = 500;

interface Stored<T> {
  savedAt: number;
  data: T;
}
export interface PendingDraft<T> {
  savedAt: number;
  data: T;
}

function readDraft<T>(key: string): Stored<T> | null {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return null;
    const v = JSON.parse(raw) as Stored<T>;
    if (!v || typeof v.savedAt !== "number" || Date.now() - v.savedAt > MAX_AGE_MS) {
      localStorage.removeItem(PREFIX + key);
      return null;
    }
    return v;
  } catch {
    return null;
  }
}
function writeDraft<T>(key: string, data: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt: Date.now(), data } satisfies Stored<T>));
  } catch {
    /* hết dung lượng / bị chặn lưu trữ → bỏ qua, không làm hỏng việc nhập liệu */
  }
}
function removeDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
  } catch {
    /* bỏ qua */
  }
}

/**
 * @param key      khoá nháp (vd "catalog:/vehicles"); null = không dùng nháp
 * @param value    dữ liệu đang nhập (vd mảng dòng)
 * @param enabled  chỉ bật ở chế độ Thêm mới (không dùng cho Sửa/Sao chép)
 * @param isEmpty  bảng chưa nhập gì → không lưu
 */
export function useDraft<T>(key: string | null, value: T, enabled: boolean, isEmpty: (v: T) => boolean) {
  const active = enabled && !!key;
  const [pending, setPending] = useState<PendingDraft<T> | null>(null);
  const pendingRef = useRef<PendingDraft<T> | null>(null);
  pendingRef.current = pending;
  const valueRef = useRef(value);
  valueRef.current = value;
  const isEmptyRef = useRef(isEmpty);
  isEmptyRef.current = isEmpty;
  const suppress = useRef(false); // đã lưu/bỏ nháp chủ động → không flush lại khi đóng

  // Mở cửa sổ: đọc nháp có sẵn
  useEffect(() => {
    suppress.current = false;
    if (!active) {
      setPending(null);
      return;
    }
    const d = readDraft<T>(key!);
    setPending(d && !isEmptyRef.current(d.data) ? d : null);
  }, [active, key]);

  // Tự lưu sau khi ngừng gõ (tạm ngưng khi còn nháp cũ chưa được chọn khôi phục/bỏ)
  useEffect(() => {
    if (!active || pending) return;
    const t = setTimeout(() => {
      if (isEmptyRef.current(value)) removeDraft(key!);
      else writeDraft(key!, value);
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [active, key, value, pending]);

  // Đóng cửa sổ giữa lúc đang gõ (<0,5s) → ghi ngay lần cuối
  useEffect(() => {
    if (!active) return;
    return () => {
      if (suppress.current || pendingRef.current) return;
      const v = valueRef.current;
      if (isEmptyRef.current(v)) return;
      writeDraft(key!, v);
    };
  }, [active, key]);

  /** Lấy dữ liệu nháp để đổ vào bảng và ẩn thanh thông báo. */
  const restore = useCallback((): T | null => {
    const d = pendingRef.current;
    setPending(null);
    return d ? d.data : null;
  }, []);
  /** Bỏ nháp cũ (người dùng chọn "Bỏ nháp"). */
  const discard = useCallback(() => {
    if (key) removeDraft(key);
    setPending(null);
  }, [key]);
  /** Gọi SAU KHI lưu thành công. */
  const clear = useCallback(() => {
    suppress.current = true;
    if (key) removeDraft(key);
    setPending(null);
  }, [key]);

  return { pending, restore, discard, clear };
}

/** true khi mọi ô của mọi dòng (trừ khoá nội bộ bắt đầu bằng "__") đều trống. */
export function rowsAllBlank(rows: Record<string, string>[], ignoreKeys: string[] = []): boolean {
  return rows.every((r) =>
    Object.entries(r).every(([k, v]) => k.startsWith("__") || ignoreKeys.includes(k) || !String(v ?? "").trim()),
  );
}

const fmt = (ts: number) => {
  const d = new Date(ts);
  const p = (n: number) => String(n).padStart(2, "0");
  return `${p(d.getHours())}:${p(d.getMinutes())} ${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()}`;
};

/** Thanh thông báo có nháp — đặt ngay đầu thân cửa sổ. `summary`: mô tả ngắn nội dung nháp (vd "5 dòng"). */
export function DraftBanner({
  savedAt,
  summary,
  onRestore,
  onDiscard,
}: {
  savedAt: number;
  summary?: string;
  onRestore: () => void;
  onDiscard: () => void;
}) {
  return (
    <div
      role="status"
      className="mb-3 flex flex-wrap items-center gap-x-3 gap-y-1 rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:border-amber-700 dark:bg-amber-950/40 dark:text-amber-200"
    >
      <span className="min-w-0 flex-1">
        Có <b>bản nháp chưa lưu</b>
        {summary ? ` (${summary})` : ""} — lần cuối {fmt(savedAt)}.
      </span>
      <button
        type="button"
        onClick={onRestore}
        className="rounded-md bg-amber-600 px-3 py-1 text-xs font-semibold text-white hover:bg-amber-700"
      >
        Khôi phục
      </button>
      <button
        type="button"
        onClick={onDiscard}
        className="rounded-md border border-amber-400 px-3 py-1 text-xs font-semibold hover:bg-amber-100 dark:hover:bg-amber-900/40"
      >
        Bỏ nháp
      </button>
    </div>
  );
}
