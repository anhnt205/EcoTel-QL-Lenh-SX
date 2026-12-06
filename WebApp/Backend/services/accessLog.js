// Nhật ký truy cập: MỖI yêu cầu /api ghi đúng 1 dòng "[REQ]" khi trả lời xong — ai (tài khoản, vai trò), từ đâu (app
// điện thoại / web), làm gì (phương thức, đường dẫn, tóm tắt dữ liệu gửi lên với yêu cầu ghi), kết quả (mã trạng thái,
// thời gian xử lý). Dòng đi ra stdout -> promtail -> Loki (giữ 2 ngày), để tra lại mọi sự cố sau này.
// KHÔNG ghi mật khẩu / token / khoá: mọi trường có tên giống bí mật thay bằng "***".
const SENSITIVE_KEY = /pass|token|secret|authorization|otp|apikey|api_key|credential|fcm/i;
const MAX_STRING = 200;
const MAX_ARRAY = 20;
const MAX_DEPTH = 4;
const MAX_BODY = 2000;

function redact(value, depth = 0) {
  if (value === null || value === undefined) return value;
  if (typeof value === "string") return value.length > MAX_STRING ? `${value.slice(0, MAX_STRING)}…(${value.length})` : value;
  if (typeof value !== "object") return value;
  if (depth >= MAX_DEPTH) return "[…]";
  if (Array.isArray(value)) {
    const head = value.slice(0, MAX_ARRAY).map((v) => redact(v, depth + 1));
    if (value.length > MAX_ARRAY) head.push(`…+${value.length - MAX_ARRAY}`);
    return head;
  }
  if (typeof value.toHexString === "function") return value.toHexString(); // ObjectId
  if (value instanceof Date) return value.toISOString();
  const out = {};
  for (const [k, v] of Object.entries(value)) out[k] = SENSITIVE_KEY.test(k) ? "***" : redact(v, depth + 1);
  return out;
}

function bodySummary(body) {
  if (body === undefined || body === null) return undefined;
  if (typeof body === "object" && !Array.isArray(body) && Object.keys(body).length === 0) return undefined;
  let s;
  try {
    s = JSON.stringify(redact(body));
  } catch (e) {
    return "[không đọc được]";
  }
  return s.length > MAX_BODY ? `${s.slice(0, MAX_BODY)}…(${s.length})` : s;
}

/** "app" = ứng dụng điện thoại (Flutter: User-Agent "Dart/x.y"), còn lại "web". */
function clientOf(ua) {
  return /\bDart\//.test(ua || "") ? "app" : "web";
}

const WRITE_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function accessLog(logger) {
  return (req, res, next) => {
    const url = req.originalUrl || req.url || "";
    if (!url.startsWith("/api")) return next();
    const t0 = process.hrtime.bigint();
    let done = false;
    const write = (aborted) => {
      if (done) return;
      done = true;
      const ms = Math.round(Number(process.hrtime.bigint() - t0) / 1e6);
      const u = req.user || {};
      const status = aborted ? 499 : res.statusCode;
      const path = url.length > 300 ? `${url.slice(0, 300)}…` : url;
      const meta = {
        kind: "access",
        method: req.method,
        path,
        status,
        ms,
        user: u.username || undefined,
        uid: u._id ? String(u._id) : undefined,
        role: u.role || undefined,
        client: clientOf(req.headers["user-agent"]),
        ip: req.ip,
      };
      if (WRITE_METHODS.has(req.method)) meta.body = bodySummary(req.body);
      const level = status >= 500 ? "error" : status >= 400 ? "warn" : "info";
      // logger.log (không dùng logger.error — hàm đó bị ghi đè chữ ký (message, error))
      logger.log(level, `[REQ] ${req.method} ${path} ${status} ${ms}ms ${meta.user || "-"} ${meta.client}${aborted ? " (client huỷ)" : ""}`, meta);
    };
    res.on("finish", () => write(false));
    res.on("close", () => write(!res.writableFinished));
    next();
  };
}

module.exports = { accessLog, redact, bodySummary, clientOf };
