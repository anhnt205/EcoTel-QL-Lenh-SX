// Khoá BÁO CHUYẾN (Report) và BÁO CÁO CA / BÁO CÔNG (ShiftReport) theo LỆNH (2026-12-05, chủ dự án: "Khoá cả báo chuyến, báo công").
//
// Cùng quy tắc với khoá lệnh (services/orderSnapshot.js): khi lệnh đã `completed` và đã QUÁ hạn sửa (mặc định 48 giờ kể
// từ `endTime`, env ORDER_EDIT_WINDOW_HOURS; thiếu `endTime` coi như đã quá hạn) thì KHÔNG thêm / sửa / xoá được chuyến và
// báo cáo ca của lệnh đó (HTTP 409, reason "expired"). Chỉ admin gửi `forceEditFrozen: true` (body hoặc query `?forceEditFrozen=true`)
// mới được ép. Lệnh chưa hoàn thành, hoặc hoàn thành chưa quá hạn: như cũ.
// Công tắc ORDER_FREEZE_ENABLED TẮT (mặc định): không kiểm tra gì (hành vi như bản `main`).

const Order = require("../models/Order");
const Report = require("../models/Report");
const ShiftReport = require("../models/ShiftReport");
const { isFreezeEnabled } = require("./freezeConfig");
const { isEditWindowOpen, STATUS_COMPLETED } = require("./orderSnapshot");

const LOCK_MESSAGE =
  "Lệnh đã hoàn thành quá thời hạn sửa nên báo chuyến / báo công của lệnh đã bị khoá, không thể thêm, sửa hoặc xoá.";

/**
 * Quyết định thuần (có test).
 * @returns {{ blocked: boolean, locked: boolean }} locked = lệnh đang khoá; blocked = request bị chặn (locked mà không phải admin ép)
 */
const reportLockDecision = (order, { adminForce = false, now = Date.now(), hours } = {}) => {
  const locked = Boolean(order) && order.status === STATUS_COMPLETED && !isEditWindowOpen(order, now, hours);
  return { locked, blocked: locked && !adminForce };
};

/** Chỉ admin được yêu cầu mở khoá (máy chủ kiểm lại vai trò, không tin cờ do client tự khai). */
const wantsUnlock = (req) =>
  Boolean(req && req.user && req.user.role === "admin") &&
  ((req.body && req.body.forceEditFrozen === true) ||
    (req.query && (req.query.forceEditFrozen === "true" || req.query.forceEditFrozen === true)));

/**
 * Gọi ở đầu mọi thao tác ghi báo chuyến / báo cáo ca. Trả TRUE (và đã trả 409) nếu lệnh bị khoá — route phải `return`.
 * Không tìm thấy lệnh / id không hợp lệ: trả false để route tự xử lý như trước (404/lỗi cũ).
 */
const rejectIfOrderLocked = async (req, res, orderId) => {
  if (!isFreezeEnabled() || !orderId) return false;
  let order;
  try {
    order = await Order.findById(orderId).select("status endTime").lean();
  } catch (_) {
    return false;
  }
  const d = reportLockDecision(order, { adminForce: wantsUnlock(req) });
  if (d.locked && !d.blocked) {
    req.logger?.warn(`⚠️ admin ${req.user?.username} mở khoá sửa báo chuyến/báo công của lệnh ${orderId} (quá 48 giờ)`);
  }
  if (!d.blocked) return false;
  req.logger?.warn(`⚠️ ${req.user?.username} sửa báo chuyến/báo công của lệnh đã khoá ${orderId} bị từ chối`);
  res.status(409).send({ status: "error", message: LOCK_MESSAGE, reason: "expired", fields: ["report"] });
  return true;
};

/** Như trên nhưng từ id chuyến / id báo cáo ca (tra lệnh của nó). */
const rejectIfReportLocked = async (req, res, reportId) => {
  if (!isFreezeEnabled() || !reportId) return false;
  let r;
  try {
    r = await Report.findById(reportId).select("orderId").lean();
  } catch (_) {
    return false;
  }
  return r ? rejectIfOrderLocked(req, res, r.orderId) : false;
};
const rejectIfShiftReportLocked = async (req, res, shiftReportId) => {
  if (!isFreezeEnabled() || !shiftReportId) return false;
  let r;
  try {
    r = await ShiftReport.findById(shiftReportId).select("orderId").lean();
  } catch (_) {
    return false;
  }
  return r ? rejectIfOrderLocked(req, res, r.orderId) : false;
};

module.exports = {
  LOCK_MESSAGE,
  reportLockDecision,
  wantsUnlock,
  rejectIfOrderLocked,
  rejectIfReportLocked,
  rejectIfShiftReportLocked,
};
