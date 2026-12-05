// Trạng thái xe/máy theo lệnh sản xuất (quy tắc chủ dự án 2026-12-06):
//   - Nhận lệnh (lệnh "Đã nhận lệnh" = in_progress)  -> xe/máy của lệnh: Đang hoạt động (in_use)
//   - Lệnh kết thúc / huỷ / lỗi / bị xoá / đổi sang xe khác -> xe/máy chỉ về Chờ (available) khi KHÔNG còn lệnh nào
//     khác đang nhận giữ nó. Trước đây kết thúc 1 lệnh là trả xe về Chờ ngay dù xe vẫn đang chạy lệnh khác (vd lệnh
//     ca trước kết thúc muộn sau khi ca sau đã nhận) -> dashboard hiện "Chờ" trong khi bảng lệnh hiện "Đã nhận lệnh".
// "Xe/máy của lệnh" = phần tử CUỐI của order.device (như code cũ); chỉ tính lệnh thuộc loại công việc vận hành/sửa chữa
// (cùng danh sách code cũ dùng khi nhận lệnh). Mọi hàm ở đây KHÔNG ném lỗi ra ngoài: lỗi chỉ ghi log, không được làm
// hỏng việc nhận lệnh / kết thúc lệnh / báo công của điện thoại và web.
const Order = require("../models/Order");
const Device = require("../models/Device");
const { STATUS_ORDER, STATUS_DEVICE, JOB_TYPE } = require("../config/config");

const OPERATING_JOB_TYPES = [
  JOB_TYPE.VAN_HANH_XE,
  JOB_TYPE.VAN_HANH_XUC,
  JOB_TYPE.VAN_HANH_XE_PHUC_VU,
  JOB_TYPE.VAN_HANH_KHOAN,
  JOB_TYPE.VAN_HANH_GAT,
  JOB_TYPE.VAN_HANH_BOM,
  JOB_TYPE.VAN_HANH_SANG,
  JOB_TYPE.SUA_CHUA_BAO_DUONG,
].map((t) => t.toLowerCase());

const isOperatingJobType = (type) => !!type && OPERATING_JOB_TYPES.includes(String(type).toLowerCase());

// Lệnh "Đã nhận lệnh" CŨ bị bỏ quên (không ai kết thúc, có lệnh từ 09/2025) KHÔNG giữ xe: chỉ lệnh có ngày làm việc từ
// HÔM QUA (giờ Việt Nam) trở đi mới tính là đang chạy (chủ dự án chọn 2026-12-06). Hôm qua = còn bao ca 3 qua nửa đêm.
const OPEN_ORDER_LOOKBACK_DAYS = 1;
const VN_OFFSET_MS = 7 * 60 * 60 * 1000;
/** Mốc ngày làm việc nhỏ nhất của lệnh còn được tính (workingDate lưu dạng 00:00Z của ngày làm việc). */
function openOrderCutoff(now = new Date()) {
  const vnToday = new Date(now.getTime() + VN_OFFSET_MS).toISOString().slice(0, 10);
  const d = new Date(`${vnToday}T00:00:00.000Z`);
  d.setUTCDate(d.getUTCDate() - OPEN_ORDER_LOOKBACK_DAYS);
  return d;
}

const idOf = (x) => (x && x._id ? x._id : x) || null;
const sameId = (a, b) => !!a && !!b && String(idOf(a)) === String(idOf(b));
const lastDevice = (devices) => (Array.isArray(devices) && devices.length ? idOf(devices[devices.length - 1]) : null);

/**
 * (Thuần) Trong `orders`, còn lệnh ĐANG NHẬN nào (khác các lệnh `excludeOrderIds`) mà xe/máy cuối của lệnh là `deviceId`
 * và loại công việc là vận hành/sửa chữa không.
 */
function hasOtherOpenOrder(orders, deviceId, excludeOrderIds = [], cutoff = null) {
  const exclude = new Set(excludeOrderIds.filter(Boolean).map((x) => String(idOf(x))));
  return (orders || []).some(
    (o) =>
      o &&
      o.status === STATUS_ORDER.INPROGRESS &&
      !exclude.has(String(o._id)) &&
      (!cutoff || (o.workingDate && new Date(o.workingDate) >= cutoff)) &&
      sameId(lastDevice(o.device), deviceId) &&
      isOperatingJobType(o.job && o.job.type),
  );
}

/** Các lệnh đang nhận (từ mốc openOrderCutoff) có chứa xe/máy này (lọc phần tử cuối + loại công việc ở hasOtherOpenOrder). */
const findOpenOrdersForDevice = (deviceId, cutoff) =>
  Order.find({ status: STATUS_ORDER.INPROGRESS, device: deviceId, workingDate: { $gte: cutoff } })
    .select("device job status workingDate")
    .populate("job", "type")
    .lean();

/**
 * Trạng thái đúng của xe/máy khi một (hoặc vài) lệnh RỜI nó: còn lệnh khác đang nhận -> in_use, không -> available.
 * Lỗi đọc CSDL -> available (đúng hành vi cũ).
 */
async function statusAfterRelease(deviceId, { excludeOrderIds = [], logger } = {}) {
  try {
    const cutoff = openOrderCutoff();
    const open = await findOpenOrdersForDevice(idOf(deviceId), cutoff);
    return hasOtherOpenOrder(open, deviceId, excludeOrderIds, cutoff) ? STATUS_DEVICE.IN_USE : STATUS_DEVICE.AVAILABLE;
  } catch (err) {
    if (logger && logger.error) logger.error(`❌ Không kiểm tra được lệnh đang nhận của thiết bị ${deviceId}: ${err.message}`);
    return STATUS_DEVICE.AVAILABLE;
  }
}

/**
 * Giải phóng xe/máy khỏi lệnh: đặt in_use nếu còn lệnh khác đang nhận, ngược lại available.
 * onlyIfInUse: chỉ động tới thiết bị đang in_use (dùng cho xoá lệnh / đổi xe — không đè trạng thái SC;BD / niêm cất).
 * Trả về trạng thái đã đặt, hoặc null nếu không đổi / lỗi.
 */
async function releaseDevice(deviceId, { excludeOrderIds = [], onlyIfInUse = false, logger } = {}) {
  const id = idOf(deviceId);
  if (!id) return null;
  try {
    const status = await statusAfterRelease(id, { excludeOrderIds, logger });
    const filter = onlyIfInUse ? { _id: id, status: STATUS_DEVICE.IN_USE } : { _id: id };
    await Device.updateOne(filter, { status });
    if (logger && logger.info) logger.info(`✅ Device ${id} sau khi rời lệnh -> ${status}`);
    return status;
  } catch (err) {
    if (logger && logger.error) logger.error(`❌ Không cập nhật được trạng thái thiết bị ${id}: ${err.message}`);
    return null;
  }
}

/** Đặt xe/máy sang in_use (nhận lệnh). Không ném lỗi. */
async function markInUse(deviceId, { logger } = {}) {
  const id = idOf(deviceId);
  if (!id) return null;
  try {
    await Device.updateOne({ _id: id }, { status: STATUS_DEVICE.IN_USE });
    if (logger && logger.info) logger.info(`✅ Device ${id} cập nhật sang ${STATUS_DEVICE.IN_USE}`);
    return STATUS_DEVICE.IN_USE;
  } catch (err) {
    if (logger && logger.error) logger.error(`❌ Không cập nhật được trạng thái thiết bị ${id}: ${err.message}`);
    return null;
  }
}

module.exports = {
  OPEN_ORDER_LOOKBACK_DAYS,
  openOrderCutoff,
  OPERATING_JOB_TYPES,
  isOperatingJobType,
  idOf,
  sameId,
  lastDevice,
  hasOtherOpenOrder,
  statusAfterRelease,
  releaseDevice,
  markInUse,
};
