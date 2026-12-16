// Bộ nhớ đệm cho 4 danh sách thiết bị mà app/web tải mỗi lần mở (GET /api/devices/{excavators,car,vehicle}/all và /all):
// đo trên bản thật 2026-12-16: ~2.700 lượt/6 giờ, mỗi lượt 110–200 ms (456 thiết bị + 3 populate + dựng JSON) -> chiếm phần lớn CPU MongoDB
// lúc cao điểm. Dữ liệu không phụ thuộc người gọi nên dùng chung 1 bản đã dựng sẵn chuỗi JSON.
//  - Tự xoá NGAY khi thiết bị / loại thiết bị đổi (hook schema + gọi tay sau bulkWrite) nên trạng thái máy không bị cũ.
//  - Chốt chặn: quá 15 s tự tính lại; quá 30 s không bao giờ trả số cũ (maxStaleMs) phòng khi có đường ghi lọt hook.
const Device = require("../models/Device");
const DeviceType = require("../models/DeviceType");
const { makeTtlCache } = require("./ttlCache");
const { onChange } = require("./cacheInvalidation");

const TTL_MS = 15000;
const OPTS = { maxStaleMs: 30000, errorBackoffMs: 3000 };

function dungDanhSach(layBoLoc, populate) {
  return makeTtlCache(async () => {
    let query = {};
    if (layBoLoc) {
      const loai = await DeviceType.find().lean();
      const ids = loai.filter(layBoLoc).map((t) => t._id);
      query = { category: { $in: ids } };
    }
    let q = Device.find(query);
    if (populate) {
      q = q.populate("category").populate("material").populate("department", "name code");
    }
    const devices = await q;
    // Dựng sẵn chuỗi JSON đúng như res.json({status, results, data}) — kể cả toJSON của model
    return JSON.stringify({ status: "success", results: devices.length, data: devices });
  }, TTL_MS, OPTS);
}

const lists = {
  excavators: dungDanhSach((t) => (t.name || "").toLowerCase().includes("máy xúc"), true),
  car: dungDanhSach((t) => (t.name || "").toLowerCase().includes("vận tải"), true),
  vehicle: dungDanhSach((t) => (t.group || "").toLowerCase().includes("xe"), true),
  all: dungDanhSach(null, false),
};

function clearAll() {
  Object.values(lists).forEach((l) => l.clear());
}
onChange("devices", clearAll);

// Gửi danh sách (đã cache) cho response
async function guiDanhSach(res, ten) {
  const body = await lists[ten]();
  res.status(200).type("application/json").send(body);
}

module.exports = { guiDanhSach, clearAll, lists };
