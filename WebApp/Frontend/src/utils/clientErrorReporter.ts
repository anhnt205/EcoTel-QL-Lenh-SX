// Gửi lỗi JavaScript của trình duyệt web về máy chủ (POST /api/client-logs -> log "[WEB-ERR]", giữ 2 ngày trong Loki)
// để khi người dùng báo "web bị lỗi" có thể tra lại: lỗi gì, ở trang nào, tài khoản nào, trình duyệt nào.
// An toàn: gom lỗi trùng trong 60 giây, tối đa 30 lỗi mỗi lần mở trang, gửi bằng sendBeacon/fetch keepalive,
// mọi lỗi khi gửi đều bị nuốt (không bao giờ làm hỏng trang). Không gửi token / dữ liệu biểu mẫu.
const API_URL = import.meta.env.VITE_BASE_API || "http://localhost:8080/api";
const ENDPOINT = `${API_URL.replace(/\/$/, "")}/client-logs`;
const DEDUPE_MS = 60_000;
const MAX_PER_PAGE = 30;

type ClientError = { message: string; stack?: string; source?: string; page: string; user?: string; count: number; build?: string };

const seen = new Map<string, { at: number; count: number }>();
let sent = 0;

const currentUser = (): string => {
  try {
    return String(JSON.parse(localStorage.getItem("user") || "null")?.username || "");
  } catch {
    return "";
  }
};

function send(err: ClientError) {
  try {
    const body = JSON.stringify({ errors: [err] });
    const blob = new Blob([body], { type: "application/json" });
    if (navigator.sendBeacon && navigator.sendBeacon(ENDPOINT, blob)) return;
    void fetch(ENDPOINT, { method: "POST", body, headers: { "Content-Type": "application/json" }, keepalive: true }).catch(() => {});
  } catch {
    /* bỏ qua */
  }
}

export function reportClientError(message: unknown, stack?: string, source?: string) {
  try {
    const msg = String(message ?? "").slice(0, 300) || "(không có nội dung)";
    // lỗi vô hại thường gặp của trình duyệt, không phải lỗi ứng dụng
    if (/ResizeObserver loop/i.test(msg)) return;
    const now = Date.now();
    const key = `${msg}|${source ?? ""}`;
    const prev = seen.get(key);
    if (prev && now - prev.at < DEDUPE_MS) {
      prev.count += 1;
      return;
    }
    if (sent >= MAX_PER_PAGE) return;
    sent += 1;
    seen.set(key, { at: now, count: 1 });
    send({
      message: msg,
      stack: stack ? String(stack).slice(0, 1500) : undefined,
      source,
      page: window.location.pathname + window.location.search,
      user: currentUser(),
      count: (prev?.count ?? 0) + 1,
      build: import.meta.env.MODE,
    });
  } catch {
    /* bỏ qua */
  }
}

let installed = false;
export function installClientErrorReporter() {
  if (installed || typeof window === "undefined") return;
  installed = true;
  window.addEventListener("error", (e: ErrorEvent) => {
    reportClientError(e.message, e.error?.stack, e.filename ? `${e.filename}:${e.lineno}:${e.colno}` : undefined);
  });
  window.addEventListener("unhandledrejection", (e: PromiseRejectionEvent) => {
    const r = e.reason;
    // lỗi gọi API (axios) đã có ở log máy chủ (dòng [REQ]) — không gửi trùng
    if (r && typeof r === "object" && "isAxiosError" in r) return;
    reportClientError(r instanceof Error ? r.message : r, r instanceof Error ? r.stack : undefined, "unhandledrejection");
  });
}
