import { useCallback, useEffect, useRef, useState } from "react";
import { useLocation, useNavigate } from "react-router-dom";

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
/** Thông tin một bản nháp để hiện ở nút "Bản nháp" góc phải và mở lại đúng màn đang làm (Thêm mới hay Chỉnh sửa đều như nhau). */
export interface DraftMeta {
  /** Tên hiện cho người dùng, vd "Chủng loại xe". */
  title: string;
  /** Đường dẫn trang chứa cửa sổ (tự lấy lúc lưu). */
  path?: string;
  /** Chỉnh sửa bản ghi nào (để mở lại đúng bản ghi); không có = Thêm mới. */
  recordId?: string | number;
  savedAt?: number;
}
const INDEX_KEY = PREFIX + "index";
const RESUME_KEY = PREFIX + "resume";
const CHANGED = "tk-draft-changed";
const RESUME_EVT = "tk-draft-resume";

function readIndex(): Record<string, DraftMeta> {
  try {
    const raw = localStorage.getItem(INDEX_KEY);
    return raw ? (JSON.parse(raw) as Record<string, DraftMeta>) : {};
  } catch {
    return {};
  }
}
function writeIndex(ix: Record<string, DraftMeta>) {
  try {
    localStorage.setItem(INDEX_KEY, JSON.stringify(ix));
  } catch {
    /* bỏ qua */
  }
  window.dispatchEvent(new Event(CHANGED));
}
function writeDraft<T>(key: string, data: T, meta?: DraftMeta) {
  try {
    const savedAt = Date.now();
    localStorage.setItem(PREFIX + key, JSON.stringify({ savedAt, data } satisfies Stored<T>));
    if (meta) writeIndex({ ...readIndex(), [key]: { ...meta, savedAt } });
  } catch {
    /* hết dung lượng / bị chặn lưu trữ → bỏ qua, không làm hỏng việc nhập liệu */
  }
}
function removeDraft(key: string) {
  try {
    localStorage.removeItem(PREFIX + key);
    const ix = readIndex();
    if (key in ix) {
      delete ix[key];
      writeIndex(ix);
    }
  } catch {
    /* bỏ qua */
  }
}
/** Yêu cầu mở lại màn của bản nháp `key` (do nút "Bản nháp" đặt); cửa sổ tương ứng đọc và tự khôi phục. */
const getResume = (): { key: string; recordId?: string | number } | null => {
  try {
    const raw = sessionStorage.getItem(RESUME_KEY);
    return raw ? (JSON.parse(raw) as { key: string; recordId?: string | number }) : null;
  } catch {
    return null;
  }
};
const clearResume = () => {
  try {
    sessionStorage.removeItem(RESUME_KEY);
  } catch {
    /* bỏ qua */
  }
};

/**
 * @param key      khoá nháp (vd "catalog:/vehicles"); null = không dùng nháp
 * @param value    dữ liệu đang nhập (vd mảng dòng)
 * @param enabled  chỉ bật ở chế độ Thêm mới (không dùng cho Sửa/Sao chép)
 * @param isEmpty  bảng chưa nhập gì → không lưu
 */
export function useDraft<T>(
  key: string | null,
  value: T,
  enabled: boolean,
  isEmpty: (v: T) => boolean,
  meta?: { title: string; recordId?: string | number },
  /** Cửa sổ được mở từ nút "Bản nháp": tự đổ nháp vào bảng (không cần bấm Khôi phục). */
  onResume?: (data: T) => void,
) {
  const active = enabled && !!key;
  const loc = useLocation();
  const metaRef = useRef<DraftMeta | undefined>(undefined);
  metaRef.current = meta ? { ...meta, path: loc.pathname + loc.search } : undefined;
  const onResumeRef = useRef(onResume);
  onResumeRef.current = onResume;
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
      else writeDraft(key!, value, metaRef.current);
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
      writeDraft(key!, v, metaRef.current);
    };
  }, [active, key]);

  // Mở từ nút "Bản nháp": có nháp đúng khoá này → đổ thẳng vào bảng
  useEffect(() => {
    if (!active || !pending) return;
    const r = getResume();
    if (!r || r.key !== key) return;
    clearResume();
    const d = pending.data;
    setPending(null);
    onResumeRef.current?.(d);
  }, [active, key, pending]);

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

/**
 * Trang chứa cửa sổ nhập: khi người dùng bấm một bản nháp ở nút "Bản nháp" thì trang này (vừa được mở) nhận yêu cầu và MỞ LẠI đúng cửa sổ.
 * `matches(key)` cho biết khoá nháp có thuộc trang này không; `open(recordId)` mở cửa sổ (recordId có = Chỉnh sửa bản ghi đó, không có = Thêm mới).
 * Cửa sổ khi mở lên sẽ tự đổ nháp vào bảng (xem `onResume` của `useDraft`).
 */
export function useDraftResume(matches: (key: string) => boolean, open: (recordId?: string | number) => void) {
  const matchesRef = useRef(matches);
  matchesRef.current = matches;
  const openRef = useRef(open);
  openRef.current = open;
  useEffect(() => {
    const check = () => {
      const r = getResume();
      if (r && matchesRef.current(r.key)) openRef.current(r.recordId);
    };
    check();
    window.addEventListener(RESUME_EVT, check);
    return () => window.removeEventListener(RESUME_EVT, check);
  }, []);
}

/**
 * Nút "Bản nháp (n)" đặt NGAY TRÊN THANH CÔNG CỤ của từng danh mục (2026-12-01, chủ dự án: "thêm phần bản nháp ở mỗi danh mục
 * cho tôi, bỏ nhắc lưu nháp chung đi") — thay nút nổi chung {@link DraftIndicator}. Chỉ liệt kê nháp của chính trang đang mở;
 * bấm một nháp → mở lại cửa sổ và đổ nháp vào (qua `useDraftResume` của trang); có nút Xoá từng nháp.
 */
export function DraftButton({ className }: { className?: string }) {
  const loc = useLocation();
  const [allItems, setItems] = useState<[string, DraftMeta][]>([]);
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const items = allItems.filter(([, m]) => (m.path ?? "").split("?")[0] === loc.pathname);
  useEffect(() => {
    const load = () => {
      const ix = readIndex();
      const alive = Object.entries(ix).filter(([k]) => readDraft(k) != null);
      setItems(alive.sort((a, b) => (b[1].savedAt ?? 0) - (a[1].savedAt ?? 0)));
    };
    load();
    window.addEventListener(CHANGED, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(CHANGED, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const resume = (key: string, m: DraftMeta) => {
    try {
      sessionStorage.setItem(RESUME_KEY, JSON.stringify({ key, recordId: m.recordId }));
    } catch {
      /* bỏ qua */
    }
    setOpen(false);
    window.dispatchEvent(new Event(RESUME_EVT));
  };
  return (
    <div ref={wrapRef} className="relative inline-block">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title={items.length ? "Bản nhập dở chưa lưu của danh mục này" : "Chưa có bản nháp nào"}
        className={
          className ??
          `inline-flex h-9 items-center gap-1.5 rounded-lg border px-3 text-xs font-semibold ${
            items.length
              ? "border-amber-400 bg-amber-50 text-amber-800 hover:bg-amber-100 dark:bg-amber-950/40 dark:text-amber-200"
              : "border-gray-300 bg-white text-gray-500 hover:bg-gray-50 dark:bg-slate-900 dark:text-gray-400"
          }`
        }
      >
        Bản nháp ({items.length})
      </button>
      {open && (
        <div className="absolute right-0 top-full z-[300] mt-1 w-80 max-w-[90vw] rounded-lg border border-amber-300 bg-white p-2 text-sm shadow-xl dark:bg-slate-900">
          {items.length === 0 ? (
            <div className="px-2 py-2 text-xs text-gray-500">
              Chưa có bản nháp nào. Khi đang nhập ở cửa sổ Thêm mới / Chỉnh sửa mà đóng lại chưa lưu, bản nhập dở sẽ nằm ở đây.
            </div>
          ) : (
            <>
              <div className="px-2 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">Bản nháp chưa lưu — bấm để mở lại</div>
              <div className="max-h-72 overflow-y-auto">
                {items.map(([k, m]) => (
                  <div key={k} className="flex items-center gap-1 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/40">
                    <button type="button" className="min-w-0 flex-1 px-2 py-1.5 text-left" onClick={() => resume(k, m)}>
                      <div className="truncate font-medium">
                        {m.recordId != null ? "Chỉnh sửa" : "Thêm mới"} — {m.title}
                      </div>
                      <div className="text-xs text-muted-foreground">{fmt(m.savedAt ?? 0)}</div>
                    </button>
                    <button
                      type="button"
                      title="Xoá bản nháp này"
                      className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                      onClick={() => removeDraft(k)}
                    >
                      Xoá
                    </button>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      )}
    </div>
  );
}

/** (Không còn dùng từ 2026-12-01 — thay bằng {@link DraftButton} trên từng danh mục.) Nút nổi chung góc phải. */
export function DraftIndicator() {
  const nav = useNavigate();
  const loc = useLocation();
  const [allItems, setItems] = useState<[string, DraftMeta][]>([]);
  const [open, setOpen] = useState(false);
  // Chỉ hiện nháp của CHÍNH trang đang mở (chủ dự án chốt 2026-11-26: nháp hiện ở UI từng danh mục đang nhập dở, không hiện chung ở mọi trang)
  const items = allItems.filter(([, m]) => (m.path ?? "").split("?")[0] === loc.pathname);
  useEffect(() => {
    const load = () => {
      const ix = readIndex();
      const alive = Object.entries(ix).filter(([k]) => readDraft(k) != null);
      if (alive.length !== Object.keys(ix).length) writeIndex(Object.fromEntries(alive));
      setItems(alive.sort((a, b) => (b[1].savedAt ?? 0) - (a[1].savedAt ?? 0)));
    };
    load();
    window.addEventListener(CHANGED, load);
    window.addEventListener("storage", load);
    return () => {
      window.removeEventListener(CHANGED, load);
      window.removeEventListener("storage", load);
    };
  }, []);
  if (items.length === 0) return null;
  const resume = (key: string, m: DraftMeta) => {
    try {
      sessionStorage.setItem(RESUME_KEY, JSON.stringify({ key, recordId: m.recordId }));
    } catch {
      /* bỏ qua */
    }
    setOpen(false);
    nav(m.path || "/");
    window.dispatchEvent(new Event(RESUME_EVT));
  };
  return (
    <div className="fixed right-4 bottom-4 z-[300] flex flex-col items-end gap-2">
      {open && (
        <div className="w-80 max-w-[90vw] rounded-lg border border-amber-300 bg-white p-2 text-sm shadow-xl dark:bg-slate-900">
          <div className="px-2 py-1 text-xs font-semibold text-amber-800 dark:text-amber-200">Bản nháp chưa lưu — bấm để mở lại</div>
          <div className="max-h-72 overflow-y-auto">
            {items.map(([k, m]) => (
              <div key={k} className="flex items-center gap-1 rounded-md hover:bg-amber-50 dark:hover:bg-amber-950/40">
                <button type="button" className="min-w-0 flex-1 px-2 py-1.5 text-left" onClick={() => resume(k, m)}>
                  <div className="truncate font-medium">{m.title}</div>
                  <div className="text-xs text-muted-foreground">{fmt(m.savedAt ?? 0)}</div>
                </button>
                <button
                  type="button"
                  title="Xoá bản nháp này"
                  className="rounded px-2 py-1 text-xs text-red-600 hover:bg-red-50"
                  onClick={() => removeDraft(k)}
                >
                  Xoá
                </button>
              </div>
            ))}
          </div>
        </div>
      )}
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="rounded-full border border-amber-400 bg-amber-500 px-4 py-2 text-sm font-semibold text-white shadow-lg hover:bg-amber-600"
      >
        Đang có {items.length} bản lưu nháp
      </button>
    </div>
  );
}
