import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Lưu NHÁP bản nhập dở của các cửa sổ "Thêm mới" (nhiều dòng) vào localStorage của trình duyệt này — cùng cách làm với Thống kê
 * (`ThongKe/frontend/src/lib/useDraft.tsx`).
 *
 *  - Tự lưu sau khi ngừng gõ ~0,5 giây; đóng cửa sổ / tải lại trang / mất mạng đều không mất dữ liệu đã nhập.
 *  - Mở lại cửa sổ: nếu có nháp thì hiện thanh "Có bản nháp chưa lưu" → [Khôi phục] / [Bỏ nháp] (không tự đổ vào bảng).
 *  - Lưu thành công → `clear()` xoá nháp. Bấm Hủy / đóng cửa sổ → nháp GIỮ LẠI.
 *  - Nháp quá 14 ngày tự bỏ. Bảng trống hoàn toàn thì không lưu.
 * Không lưu mật khẩu: nơi gọi phải bỏ các cột bí mật khỏi `value` trước khi truyền vào.
 */
const PREFIX = "dp-draft:v1:";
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
    /* hết dung lượng / bị chặn lưu trữ → bỏ qua */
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
 * @param key      khoá nháp (vd "positions"); null = không dùng nháp
 * @param value    dữ liệu đang nhập (mảng dòng)
 * @param enabled  chỉ bật ở chế độ Thêm mới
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
  const suppress = useRef(false);

  useEffect(() => {
    suppress.current = false;
    if (!active) {
      setPending(null);
      return;
    }
    const d = readDraft<T>(key!);
    setPending(d && !isEmptyRef.current(d.data) ? d : null);
  }, [active, key]);

  useEffect(() => {
    if (!active || pending) return;
    const t = setTimeout(() => {
      if (isEmptyRef.current(value)) removeDraft(key!);
      else writeDraft(key!, value);
    }, DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [active, key, value, pending]);

  useEffect(() => {
    if (!active) return;
    return () => {
      if (suppress.current || pendingRef.current) return;
      const v = valueRef.current;
      if (isEmptyRef.current(v)) return;
      writeDraft(key!, v);
    };
  }, [active, key]);

  const restore = useCallback((): T | null => {
    const d = pendingRef.current;
    setPending(null);
    return d ? d.data : null;
  }, []);
  const discard = useCallback(() => {
    if (key) removeDraft(key);
    setPending(null);
  }, [key]);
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

/** Thanh thông báo có nháp — đặt ngay đầu thân cửa sổ. */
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
  const btn: React.CSSProperties = { borderRadius: 6, padding: "4px 12px", fontSize: 12, fontWeight: 600, cursor: "pointer" };
  return (
    <div
      role="status"
      style={{
        display: "flex",
        flexWrap: "wrap",
        alignItems: "center",
        gap: "4px 12px",
        marginBottom: 12,
        padding: "8px 12px",
        borderRadius: 8,
        border: "1px solid #fcd34d",
        background: "#fffbeb",
        color: "#78350f",
        fontSize: 14,
      }}
    >
      <span style={{ flex: 1, minWidth: 0 }}>
        Có <b>bản nháp chưa lưu</b>
        {summary ? ` (${summary})` : ""} — lần cuối {fmt(savedAt)}.
      </span>
      <button type="button" onClick={onRestore} style={{ ...btn, background: "#d97706", color: "#fff", border: "1px solid #d97706" }}>
        Khôi phục
      </button>
      <button type="button" onClick={onDiscard} style={{ ...btn, background: "transparent", color: "#78350f", border: "1px solid #fbbf24" }}>
        Bỏ nháp
      </button>
    </div>
  );
}
