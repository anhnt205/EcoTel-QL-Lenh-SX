// Kiểm tra dữ liệu gửi lên của màn Hệ thống > Khóa dữ liệu (hàm thuần, có test: tests/dataLock.test.js).

const MIN_HOURS = 1;
const MAX_HOURS = 720; // 30 ngày
const MAX_UNLOCK_HOURS = 168; // mở khoá một lệnh tối đa 7 ngày mỗi lần
const DEFAULT_UNLOCK_HOURS = 24;
const MAX_REASON = 300;

/** body: { enabled?: boolean|null, hours?: integer|null } -> { errors, changes } (undefined = giữ nguyên, null = về mặc định) */
function sanitizeConfig(body) {
  const errors = [];
  const changes = {};
  const src = body && typeof body === "object" ? body : {};
  if (src.enabled !== undefined) {
    if (src.enabled === null || typeof src.enabled === "boolean") changes.enabled = src.enabled;
    else errors.push("Trạng thái bật/tắt không hợp lệ");
  }
  if (src.hours !== undefined) {
    if (src.hours === null) changes.hours = null;
    else if (Number.isInteger(src.hours) && src.hours >= MIN_HOURS && src.hours <= MAX_HOURS) changes.hours = src.hours;
    else errors.push(`Thời hạn sửa phải là số giờ nguyên từ ${MIN_HOURS} đến ${MAX_HOURS}`);
  }
  return { errors, changes };
}

/** body: { hours?: integer, reason?: string } -> { errors, hours, reason } */
function sanitizeUnlock(body) {
  const errors = [];
  const src = body && typeof body === "object" ? body : {};
  let hours = DEFAULT_UNLOCK_HOURS;
  if (src.hours !== undefined && src.hours !== null) {
    if (Number.isInteger(src.hours) && src.hours >= 1 && src.hours <= MAX_UNLOCK_HOURS) hours = src.hours;
    else errors.push(`Thời gian mở khoá phải là số giờ nguyên từ 1 đến ${MAX_UNLOCK_HOURS}`);
  }
  let reason = "";
  if (src.reason !== undefined && src.reason !== null) {
    if (typeof src.reason !== "string") errors.push("Lý do không hợp lệ");
    else if (src.reason.trim().length > MAX_REASON) errors.push(`Lý do tối đa ${MAX_REASON} ký tự`);
    else reason = src.reason.trim();
  }
  return { errors, hours, reason };
}

module.exports = { sanitizeConfig, sanitizeUnlock, MIN_HOURS, MAX_HOURS, MAX_UNLOCK_HOURS, DEFAULT_UNLOCK_HOURS, MAX_REASON };
