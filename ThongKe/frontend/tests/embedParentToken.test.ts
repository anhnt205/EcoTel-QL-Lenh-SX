import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

/**
 * Hồi quy 2026-12-23: khung Thống kê nhúng trong Điều phối xin phiên đúng lúc backend Điều phối đang khởi động lại sau deploy
 * (nginx 502 "Connection refused" ~35 giây) → trước đây dừng hẳn ở màn "Xác thực thất bại". Nay lỗi tạm thời tự thử lại,
 * lỗi thật (403 chưa bật quyền) vẫn báo ngay.
 *
 * Chạy trong môi trường node: dựng tạm `window`/`document` tối thiểu — khung cha là một đối tượng giả trả lời theo kịch bản.
 */
type Reply = { type: string; appToken?: string; message?: string; transient?: boolean } | null;

let replies: Reply[];
let requests: number;

function setupFrame() {
  const win = new EventTarget() as any;
  const parent = {
    postMessage: (msg: any) => {
      if (msg?.type !== "tk:request-token") return;
      requests++;
      const reply = replies.shift() ?? null;
      if (!reply) return; // khung cha im lặng → con hết giờ chờ
      queueMicrotask(() => {
        const ev = new Event("message") as any;
        ev.data = reply;
        ev.source = parent;
        ev.origin = "http://x";
        win.dispatchEvent(ev);
      });
    },
  };
  win.parent = parent;
  win.location = { origin: "http://x", search: "", pathname: "/" };
  win.setTimeout = (fn: () => void, ms: number) => setTimeout(fn, ms);
  win.clearTimeout = (id: any) => clearTimeout(id);
  const doc = new EventTarget() as any;
  doc.visibilityState = "visible";
  vi.stubGlobal("window", win);
  vi.stubGlobal("document", doc);
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.resetModules();
  replies = [];
  requests = 0;
  setupFrame();
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const transientErr = { type: "tk:token-error", transient: true, message: "Máy chủ Điều phối đang khởi động lại" };

describe("xin phiên Thống kê từ khung Điều phối", () => {
  it("lỗi tạm thời (máy chủ đang khởi động lại) → tự thử lại tới khi được cấp token", async () => {
    replies = [transientErr, transientErr, transientErr, { type: "tk:token", appToken: "T" }];
    const { requestParentToken } = await import("../src/lib/embed");
    const p = requestParentToken();
    await vi.advanceTimersByTimeAsync(20_000);
    await expect(p).resolves.toBe("T");
    expect(requests).toBe(4);
  });

  it("khung cha im lặng (hết giờ chờ) cũng là lỗi tạm thời — thử lại", async () => {
    replies = [null, { type: "tk:token", appToken: "T2" }];
    const { requestParentToken } = await import("../src/lib/embed");
    const p = requestParentToken();
    await vi.advanceTimersByTimeAsync(15_000);
    await expect(p).resolves.toBe("T2");
    expect(requests).toBe(2);
  });

  it("lỗi thật (403 chưa bật quyền) → báo ngay, không thử lại", async () => {
    replies = [{ type: "tk:token-error", message: "Tài khoản chưa được bật quyền dùng phần mềm Thống kê." }];
    const { requestParentToken } = await import("../src/lib/embed");
    const p = requestParentToken();
    const assertion = expect(p).rejects.toThrow("chưa được bật quyền");
    await vi.advanceTimersByTimeAsync(10_000);
    await assertion;
    expect(requests).toBe(1);
  });

  it("máy chủ hỏng lâu quá ~2 phút → thôi thử, báo lỗi", async () => {
    replies = Array.from({ length: 200 }, () => transientErr);
    const { requestParentToken } = await import("../src/lib/embed");
    const p = requestParentToken();
    const assertion = expect(p).rejects.toThrow("khởi động lại");
    await vi.advanceTimersByTimeAsync(130_000);
    await assertion;
    expect(requests).toBeGreaterThan(20);
    expect(requests).toBeLessThan(30);
  });

  it("nhiều lời xin cùng lúc gộp thành một", async () => {
    replies = [{ type: "tk:token", appToken: "T3" }];
    const { requestParentToken } = await import("../src/lib/embed");
    const [a, b] = [requestParentToken(), requestParentToken()];
    await vi.advanceTimersByTimeAsync(10);
    await expect(a).resolves.toBe("T3");
    await expect(b).resolves.toBe("T3");
    expect(requests).toBe(1);
  });
});
