/**
 * Chế độ NHÚNG: giao diện Thống kê chạy trong 1 khung (iframe) của phần mềm
 * Điều phối cùng domain — Điều phối vẽ thanh menu, nên ở đây ẩn header + thanh
 * tab của chính Thống kê và nhận lệnh điều hướng qua postMessage.
 *
 * Nhận biết bằng `window.name === "tk-embed"` (Điều phối đặt name cho iframe)
 * chứ KHÔNG dùng "đang nằm trong iframe": Portal cũng nhúng Thống kê trong
 * iframe nhưng cần giữ nguyên header của Thống kê ở đó. `window.name` còn giữ
 * được qua F5/điều hướng trong khung, không rò sang tab khác. `?embed=1` là
 * lối dự phòng khi mở thủ công để thử.
 */
export const EMBED_FRAME_NAME = "tk-embed";

export const isEmbedded = (): boolean => {
  try {
    if (window.name === EMBED_FRAME_NAME) return true;
    return new URLSearchParams(window.location.search).get("embed") === "1";
  } catch {
    return false;
  }
};

/** Tiền tố đường dẫn của router (rỗng khi chạy ở gốc `/`). */
export const routerBasename = (): string => {
  const base = import.meta.env.BASE_URL || "/";
  return base === "/" ? "" : base.replace(/\/+$/, "");
};

/** Thông điệp giữa khung cha (Điều phối) và Thống kê. */
export const MSG_NAVIGATE = "tk:navigate"; // cha -> con: { type, path }
export const MSG_LOCATION = "tk:location"; // con -> cha: { type, path }
/** con -> cha: người dùng lăn chuột trong khung. { type, collapse } — collapse=true: lăn xuống => cha thu banner phần mềm. */
export const MSG_HEADER = "tk:header";
/** con -> cha: chiều cao nội dung trang ({ type, height }; height <= 0 = bỏ) — cha cho khung cao bằng nội dung để chỉ cuộn bằng thanh cuộn của cha. */
export const MSG_HEIGHT = "tk:height";

/** Xin/cấp token qua khung cha (Điều phối) — đăng nhập một lần ở Điều phối. */
export const MSG_REQUEST_TOKEN = "tk:request-token"; // con -> cha: { type }
export const MSG_TOKEN = "tk:token"; // cha -> con: { type, appToken }
export const MSG_TOKEN_ERROR = "tk:token-error"; // cha -> con: { type, message, transient? }

const TOKEN_TIMEOUT_MS = 10000;
let inFlightToken: Promise<string> | null = null;

/**
 * Lỗi xin phiên. `transient` = lỗi tạm thời (máy chủ Điều phối đang khởi động lại sau deploy, mất mạng, 502/503/504, hết giờ
 * chờ) — tự thử lại được; còn lại (403 chưa bật quyền / tài khoản Tạm dừng...) là lỗi thật, báo ngay.
 */
export class ParentTokenError extends Error {
  constructor(message: string, readonly transient: boolean) {
    super(message);
    this.name = "ParentTokenError";
  }
}

/**
 * 2026-12-23 (chủ dự án: "xử lý triệt để lỗi này" — màn "Xác thực thất bại / Không lấy được phiên Thống kê từ Điều phối"):
 * mỗi lần deploy, backend Điều phối mất ~35 giây mới nhận kết nối (nginx trả 502 "Connection refused"). Khung Thống kê nào
 * xin phiên đúng lúc đó trước đây dừng hẳn ở màn lỗi. Nay lỗi tạm thời được TỰ THỬ LẠI giãn dần tới tối đa ~2 phút.
 */
const RETRY_DELAYS_MS = [1000, 2000, 3000, 5000];
const RETRY_BUDGET_MS = 120_000;

type RetryListener = (retrying: boolean) => void;
const retryListeners = new Set<RetryListener>();
/** Theo dõi trạng thái "đang tự kết nối lại" (để màn chờ báo cho người dùng). Trả hàm huỷ theo dõi. */
export function onParentTokenRetry(fn: RetryListener): () => void {
  retryListeners.add(fn);
  return () => retryListeners.delete(fn);
}
const emitRetry = (retrying: boolean) => retryListeners.forEach((fn) => fn(retrying));

/** Thời gian chờ trước lần thử thứ `attempt` (0-based) — giãn dần rồi giữ ở mức cuối. */
export function retryDelay(attempt: number): number {
  return RETRY_DELAYS_MS[Math.min(attempt, RETRY_DELAYS_MS.length - 1)];
}

/** Chờ `ms`, nhưng dậy sớm khi mạng có lại hoặc trang hiện lại (điện thoại mở lại tab). */
function waitForRetry(ms: number): Promise<void> {
  return new Promise((resolve) => {
    const wake = () => {
      if (document.visibilityState === "hidden") return;
      cleanup();
      resolve();
    };
    const cleanup = () => {
      window.clearTimeout(timer);
      window.removeEventListener("online", wake);
      document.removeEventListener("visibilitychange", wake);
    };
    const timer = window.setTimeout(() => {
      cleanup();
      resolve();
    }, ms);
    window.addEventListener("online", wake);
    document.addEventListener("visibilitychange", wake);
  });
}

/** Một lần xin token từ khung cha. Chỉ nhận trả lời từ CHÍNH khung cha và cùng origin. */
function requestParentTokenOnce(): Promise<string> {
  return new Promise<string>((resolve, reject) => {
    if (window.parent === window) {
      reject(new ParentTokenError("Không có khung cha để xin phiên đăng nhập", false));
      return;
    }
    const done = () => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || e.origin !== window.location.origin) return;
      if (e.data?.type === MSG_TOKEN && typeof e.data.appToken === "string") {
        done();
        resolve(e.data.appToken);
      } else if (e.data?.type === MSG_TOKEN_ERROR) {
        done();
        reject(
          new ParentTokenError(
            String(e.data.message || "Điều phối không cấp được phiên Thống kê"),
            e.data.transient === true,
          ),
        );
      }
    };
    const timer = window.setTimeout(() => {
      done();
      reject(new ParentTokenError("Hết thời gian chờ Điều phối cấp phiên đăng nhập", true));
    }, TOKEN_TIMEOUT_MS);
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: MSG_REQUEST_TOKEN }, window.location.origin);
  });
}

/**
 * Xin token mới từ khung cha (Điều phối đã đăng nhập). Chỉ chạy ở chế độ nhúng.
 * Gộp các lời gọi đồng thời thành 1 (nhiều request 401 cùng lúc chỉ xin 1 lần).
 * Lỗi tạm thời thì tự thử lại (xem RETRY_BUDGET_MS); lỗi thật thì báo ngay.
 */
export function requestParentToken(): Promise<string> {
  if (inFlightToken) return inFlightToken;
  inFlightToken = (async () => {
    const started = Date.now();
    try {
      for (let attempt = 0; ; attempt++) {
        try {
          return await requestParentTokenOnce();
        } catch (e) {
          const transient = e instanceof ParentTokenError && e.transient;
          const wait = retryDelay(attempt);
          if (!transient || Date.now() - started + wait > RETRY_BUDGET_MS) throw e;
          emitRetry(true);
          await waitForRetry(wait);
        }
      }
    } finally {
      emitRetry(false);
      inFlightToken = null;
    }
  })();
  return inFlightToken;
}

/** Xin khung cha (Điều phối) số giờ hoạt động lũy kế theo mã thiết bị — số liệu này chỉ có bên Điều phối (báo cáo ca). */
export const MSG_REQUEST_DEVICE_HOURS = "tk:request-device-hours"; // con -> cha: { type }
export const MSG_DEVICE_HOURS = "tk:device-hours"; // cha -> con: { type, hours: { [maThietBi]: soGio } }

const DEVICE_HOURS_TIMEOUT_MS = 15000;

/**
 * Giờ hoạt động lũy kế của thiết bị theo MÃ (biển số), lấy từ khung cha. Ngoài chế độ nhúng, hết giờ chờ hoặc lỗi thì trả `{}`
 * (cột để trống) — không bao giờ làm hỏng trang.
 */
export function requestDeviceHours(): Promise<Record<string, number>> {
  return new Promise((resolve) => {
    if (window.parent === window) {
      resolve({});
      return;
    }
    const done = (value: Record<string, number>) => {
      window.removeEventListener("message", onMessage);
      window.clearTimeout(timer);
      resolve(value);
    };
    const onMessage = (e: MessageEvent) => {
      if (e.source !== window.parent || e.origin !== window.location.origin) return;
      if (e.data?.type === MSG_DEVICE_HOURS) {
        done(e.data.hours && typeof e.data.hours === "object" ? (e.data.hours as Record<string, number>) : {});
      }
    };
    const timer = window.setTimeout(() => done({}), DEVICE_HOURS_TIMEOUT_MS);
    window.addEventListener("message", onMessage);
    window.parent.postMessage({ type: MSG_REQUEST_DEVICE_HOURS }, window.location.origin);
  });
}
