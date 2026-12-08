// Chạy bằng `npx vitest run --globals`; dùng describe/it/expect toàn cục nên `tsc` của frontend không cần thư viện vitest.

import { openWithAutoLogin, parseOrigins, waitForCredentials, wantsAutoLogin } from "./autoLogin";

/** hàm giả ghi lại các lần gọi */
const spy = (result?: unknown) => {
  const calls: unknown[][] = [];
  const fn = (...args: unknown[]) => (calls.push(args), result);
  return Object.assign(fn, { calls });
};

/** cửa sổ giả: đủ addEventListener/setTimeout/open để bắn thông điệp */
const fakeWindow = () => {
  const listeners = new Set<(e: any) => void>();
  const child = { postMessage: spy() };
  const win: any = {
    opener: null,
    addEventListener: (_: string, fn: any) => listeners.add(fn),
    removeEventListener: (_: string, fn: any) => listeners.delete(fn),
    setTimeout: () => 1,
    clearTimeout: () => {},
    open: spy(child),
  };
  const emit = (e: any) => [...listeners].forEach((fn) => fn(e));
  return { win, child, emit, listeners };
};
const TARGET = "http://14.225.71.145:6883";
const PROD = "https://dieuhanhquanlythietbitcs.vn";

describe("tự đăng nhập — bên gửi", () => {
  it("URL tab mới không chứa tài khoản/mật khẩu", () => {
    const { win } = fakeWindow();
    openWithAutoLogin(TARGET, "pxvt4_anh9244", win);
    expect(win.open.calls).toEqual([[`${TARGET}/?tudong=1`, "_blank"]]);
  });

  it("chỉ gửi cho đúng tab vừa mở, đúng địa chỉ đích, đúng một lần", () => {
    const { win, child, emit } = fakeWindow();
    openWithAutoLogin(TARGET, "9244", win);
    const ready = { type: "ecotel-autologin-ready" };
    emit({ origin: "http://ke-xau.test", source: child, data: ready });
    emit({ origin: TARGET, source: {}, data: ready });
    expect(child.postMessage.calls).toHaveLength(0);
    emit({ origin: TARGET, source: child, data: ready });
    emit({ origin: TARGET, source: child, data: ready });
    expect(child.postMessage.calls).toHaveLength(1);
    expect(child.postMessage.calls[0]).toEqual([{ type: "ecotel-autologin", username: "9244", password: "123456" }, TARGET]);
  });

  it("không có số thẻ / tên đăng nhập thì mở thường như cũ", () => {
    const { win, listeners } = fakeWindow();
    openWithAutoLogin(TARGET, "  ", win);
    expect(win.open.calls).toEqual([[TARGET, "_blank", "noopener,noreferrer"]]);
    expect(listeners.size).toBe(0);
  });
});

describe("tự đăng nhập — bên nhận", () => {
  it("chỉ nhận từ địa chỉ cho phép và đúng tab đã mở mình", async () => {
    const { win, emit } = fakeWindow();
    const opener = { postMessage: spy() };
    win.opener = opener;
    const got = waitForCredentials([PROD], win);
    expect(opener.postMessage.calls).toEqual([[{ type: "ecotel-autologin-ready" }, PROD]]);
    const data = { type: "ecotel-autologin", username: "a", password: "b" };
    emit({ origin: "http://ke-xau.test", source: opener, data: { ...data, username: "xau" } });
    emit({ origin: PROD, source: {}, data: { ...data, username: "xau" } });
    emit({ origin: PROD, source: opener, data });
    await expect(got).resolves.toEqual({ username: "a", password: "b" });
    expect(win.opener).toBeNull();
  });

  it("không có tab mở mình hoặc chưa cấu hình địa chỉ → không làm gì", async () => {
    const { win } = fakeWindow();
    await expect(waitForCredentials([PROD], win)).resolves.toBeNull();
    win.opener = { postMessage: spy() };
    await expect(waitForCredentials([], win)).resolves.toBeNull();
  });

  it("đọc cấu hình và cờ trên địa chỉ", () => {
    expect(parseOrigins(` ${PROD}/ , ${TARGET} ,`)).toEqual([PROD, TARGET]);
    expect(parseOrigins(undefined)).toEqual([]);
    expect(wantsAutoLogin("?tudong=1")).toBe(true);
    expect(wantsAutoLogin("?code=abc")).toBe(false);
  });
});
