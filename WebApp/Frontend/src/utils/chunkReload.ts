// Sau MỖI lần triển khai, tên file giao diện (assets/*-<hash>.js) đổi. Người dùng đang mở tab cũ, bấm sang trang tải chậm
// (React.lazy) → trình duyệt xin file của bản cũ, file đó đã không còn → "Failed to fetch dynamically imported module",
// trang trắng/lỗi cho tới khi người dùng tự tải lại (2026-12-06 11:07, bản thật, sau triển khai 4ee5a19).
// Cách xử lý (theo hướng dẫn của Vite): bắt lỗi đó và TỰ TẢI LẠI TRANG MỘT LẦN để lấy bản mới.
// Chống lặp: chỉ tải lại nếu lần tự tải lại trước đã cách > 30 giây (ghi vào sessionStorage); nếu vẫn lỗi thì để lỗi hiện như cũ.

const KEY = "chunk-reload-at";
const MIN_GAP_MS = 30_000;

/** Lỗi do không tải được file giao diện tách nhỏ (chunk) — thông điệp khác nhau theo trình duyệt. */
export function isChunkLoadError(message: unknown): boolean {
  const m = String((message as any)?.message ?? message ?? "");
  return /Failed to fetch dynamically imported module|error loading dynamically imported module|Importing a module script failed|Unable to preload CSS|ChunkLoadError|Loading chunk [\w-]+ failed/i.test(
    m,
  );
}

/** Có nên tự tải lại không (chưa tự tải lại trong 30 giây gần nhất). Ghi mốc thời gian khi trả về true. */
export function shouldReloadNow(storage: Pick<Storage, "getItem" | "setItem"> | undefined, now = Date.now()): boolean {
  try {
    const last = Number(storage?.getItem(KEY) || 0);
    if (last && now - last < MIN_GAP_MS) return false;
    storage?.setItem(KEY, String(now));
    return true;
  } catch {
    return false; // không đọc/ghi được sessionStorage → không tự tải lại (tránh mọi nguy cơ lặp)
  }
}

/** Đang mở hộp thoại (vd. "Nhập nhanh" tải thư viện Excel theo kiểu chậm) → KHÔNG tự tải lại, để không mất dữ liệu đang
 *  nhập/dán; hộp thoại tự báo lỗi như trước. Chủ dự án 2026-12-06: cập nhật không được làm ảnh hưởng việc mọi người đang làm. */
export function hasOpenDialog(doc: Pick<Document, "querySelector"> | undefined): boolean {
  try {
    return !!doc?.querySelector('[role="dialog"], [role="alertdialog"]');
  } catch {
    return true; // không chắc → coi như đang mở, không tự tải lại
  }
}

let installed = false;
export function installChunkReload() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  const tryReload = (reason: unknown, ev?: Event) => {
    if (!isChunkLoadError(reason)) return;
    if (hasOpenDialog(document)) return;
    let storage: Storage | undefined;
    try {
      storage = window.sessionStorage;
    } catch {
      storage = undefined;
    }
    if (!shouldReloadNow(storage)) return;
    // KHÔNG preventDefault: nếu chặn, Vite trả module `undefined` cho React.lazy → log ghi lỗi khó hiểu
    // "Cannot read properties of undefined (reading 'default')" (bản thật 2026-12-06 13:51) thay vì đúng lỗi tải chunk.
    void ev;
    window.location.reload();
  };
  // Vite phát sự kiện này khi import động / preload thất bại
  window.addEventListener("vite:preloadError", (e: Event) => tryReload((e as any).payload ?? "Unable to preload CSS", e));
  window.addEventListener("error", (e: ErrorEvent) => tryReload(e.error ?? e.message));
  window.addEventListener("unhandledrejection", (e: PromiseRejectionEvent) => tryReload(e.reason));
}
