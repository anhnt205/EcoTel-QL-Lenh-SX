// Bấm tab "Thống kê sản lượng" / "Quản lý thiết bị" là vào thẳng phần mềm bên kia (chủ dự án 2026-12-09: dùng tài khoản +
// mật khẩu mặc định 123456 — đã được báo rủi ro và chọn cách này thay vì vé đăng nhập một lần).
//
// Tài khoản KHÔNG đi qua URL (không nằm trong lịch sử trình duyệt / log máy chủ): tab mới chỉ mang cờ `?tudong=1`,
// khi tải xong nó nhắn "sẵn sàng" cho tab đã mở nó, tab này trả tài khoản bằng postMessage tới đúng địa chỉ đích.
// Phía nhận chỉ nhận từ địa chỉ nằm trong VITE_AUTOLOGIN_FROM; không đặt biến này thì tính năng nhận TẮT.

export const AUTO_PARAM = "tudong";
export const DEFAULT_PASSWORD = "123456";
const MSG_READY = "ecotel-autologin-ready";
const MSG_LOGIN = "ecotel-autologin";

export interface AutoCredentials {
  username: string;
  password: string;
}

/** Bên GỬI: mở phần mềm đích ở tab mới, kèm tự đăng nhập. Không có tên đăng nhập thì mở thường như trước. */
export function openWithAutoLogin(baseUrl: string, username: unknown, win: Window = window): void {
  const name = String(username ?? "").trim();
  if (!name) {
    win.open(baseUrl, "_blank", "noopener,noreferrer");
    return;
  }
  const url = new URL(baseUrl);
  url.searchParams.set(AUTO_PARAM, "1");

  let child: Window | null = null;
  let timer = 0;
  const cleanup = () => {
    win.removeEventListener("message", onMessage);
    win.clearTimeout(timer);
  };
  const onMessage = (e: MessageEvent) => {
    if (e.origin !== url.origin || e.source !== child || e.data?.type !== MSG_READY) return;
    cleanup(); // chỉ gửi đúng một lần
    child?.postMessage({ type: MSG_LOGIN, username: name, password: DEFAULT_PASSWORD }, url.origin);
  };

  win.addEventListener("message", onMessage);
  child = win.open(url.toString(), "_blank");
  if (!child) {
    cleanup();
    return;
  }
  timer = win.setTimeout(cleanup, 120000);
}

export const parseOrigins = (raw: unknown): string[] =>
  String(raw ?? "")
    .split(",")
    .map((s) => s.trim().replace(/\/+$/, ""))
    .filter(Boolean);

export const wantsAutoLogin = (search: string): boolean => new URLSearchParams(search).has(AUTO_PARAM);

/** Bên NHẬN: báo "sẵn sàng" cho tab đã mở mình rồi chờ tài khoản. null = không có ai gửi (mở bình thường). */
export function waitForCredentials(allowed: string[], win: Window = window, timeoutMs = 6000): Promise<AutoCredentials | null> {
  const opener = win.opener as Window | null;
  if (!opener || allowed.length === 0) return Promise.resolve(null);
  return new Promise((resolve) => {
    let timer = 0;
    const finish = (value: AutoCredentials | null) => {
      win.removeEventListener("message", onMessage);
      win.clearTimeout(timer);
      try {
        win.opener = null; // nhận xong thì cắt liên hệ với tab đã mở
      } catch {
        /* bỏ qua */
      }
      resolve(value);
    };
    const onMessage = (e: MessageEvent) => {
      if (!allowed.includes(e.origin) || e.source !== opener || e.data?.type !== MSG_LOGIN) return;
      const { username, password } = e.data;
      if (typeof username !== "string" || typeof password !== "string" || !username || !password) return;
      finish({ username, password });
    };
    win.addEventListener("message", onMessage);
    timer = win.setTimeout(() => finish(null), timeoutMs);
    // Chỉ tab nằm đúng một trong các địa chỉ cho phép mới nhận được lời nhắn này.
    allowed.forEach((origin) => opener.postMessage({ type: MSG_READY }, origin));
  });
}
