// Cấu hình KHOÁ DỮ LIỆU đổi được từ giao diện (Hệ thống > Khóa dữ liệu), lưu ở AppSetting key "dataLock" = { enabled, hours }.
// Thứ tự ưu tiên: giá trị admin đặt trên giao diện > biến môi trường (ORDER_FREEZE_ENABLED, ORDER_EDIT_WINDOW_HOURS) > mặc định
// (khoá TẮT, 48 giờ). Bộ nhớ đệm trong tiến trình (backend chạy MỘT tiến trình); nạp từ DB lúc khởi động và cập nhật ngay khi admin lưu.
// Mô-đun này KHÔNG import model ở đầu file để dùng được trong test thuần.

const DEFAULT_HOURS = 48;
const KEY = "dataLock";
let cfg = { enabled: null, hours: null }; // null = chưa đặt trên giao diện (dùng env/mặc định)

const envEnabled = () => /^(1|true|yes|on)$/i.test(String(process.env.ORDER_FREEZE_ENABLED || "").trim());
const envHours = () => {
  const raw = process.env.ORDER_EDIT_WINDOW_HOURS;
  if (raw === undefined || raw === "") return DEFAULT_HOURS;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : DEFAULT_HOURS;
};

const effectiveEnabled = () => (cfg.enabled === null ? envEnabled() : cfg.enabled);
const effectiveHours = () => (cfg.hours === null ? envHours() : cfg.hours);
const enabledSource = () => (cfg.enabled === null ? "env" : "setting");
const hoursSource = () => (cfg.hours === null ? "env" : "setting");
const getConfig = () => ({ ...cfg });

/** Đặt cấu hình trong bộ nhớ (partial; undefined = giữ nguyên, null = về env/mặc định). */
const setConfig = (partial = {}) => {
  if (partial.enabled !== undefined) cfg.enabled = partial.enabled === null ? null : Boolean(partial.enabled);
  if (partial.hours !== undefined) cfg.hours = partial.hours === null ? null : Number(partial.hours);
};
const resetConfig = () => {
  cfg = { enabled: null, hours: null };
};

const loadFromDb = async () => {
  const AppSetting = require("../models/AppSetting");
  const doc = await AppSetting.findOne({ key: KEY }).lean();
  const v = (doc && doc.value) || {};
  resetConfig();
  setConfig({
    enabled: typeof v.enabled === "boolean" ? v.enabled : null,
    hours: Number.isFinite(v.hours) && v.hours >= 1 ? v.hours : null,
  });
  return getConfig();
};

const saveToDb = async (partial, userId) => {
  const AppSetting = require("../models/AppSetting");
  const next = { ...getConfig() };
  if (partial.enabled !== undefined) next.enabled = partial.enabled;
  if (partial.hours !== undefined) next.hours = partial.hours;
  await AppSetting.findOneAndUpdate(
    { key: KEY },
    { $set: { value: next, updatedBy: userId } },
    { upsert: true, new: true, setDefaultsOnInsert: true },
  );
  setConfig(partial);
  return getConfig();
};

module.exports = {
  DEFAULT_HOURS,
  KEY,
  effectiveEnabled,
  effectiveHours,
  enabledSource,
  hoursSource,
  getConfig,
  setConfig,
  resetConfig,
  loadFromDb,
  saveToDb,
};
