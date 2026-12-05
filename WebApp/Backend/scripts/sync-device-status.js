// Đồng bộ lại MỘT LẦN trạng thái xe/máy theo lệnh đang nhận (quy tắc services/deviceStatusSync.js):
//   có lệnh "Đã nhận lệnh" từ hôm qua trở đi (xe là phần tử cuối, loại công việc vận hành/sửa chữa) -> in_use,
//   không có -> available (kể cả xe đặt tay in_use chưa từng có lệnh — chủ dự án chọn 2026-12-06).
// Chỉ động tới xe/máy đang in_use hoặc available; KHÔNG đổi SC;BD (maintenance) và niêm cất (retired).
//   node scripts/sync-device-status.js --dry-run   chỉ liệt kê, không ghi
//   node scripts/sync-device-status.js             ghi thật
// Trong container: docker exec <container-backend> node scripts/sync-device-status.js --dry-run
const dotenv = require("dotenv");
dotenv.config();
const mongoose = require("mongoose");
const Order = require("../models/Order");
const Device = require("../models/Device");
require("../models/Job");
const { STATUS_ORDER, STATUS_DEVICE } = require("../config/config");
const { isOperatingJobType, lastDevice, openOrderCutoff } = require("../services/deviceStatusSync");

const dryRun = process.argv.includes("--dry-run");

(async () => {
  try {
    await mongoose.connect(process.env.MONGODB_URI);
    // Chỉ lệnh đang nhận có ngày làm việc từ hôm qua (giờ VN) — lệnh cũ bị bỏ quên không giữ xe (deviceStatusSync.openOrderCutoff)
    const cutoff = openOrderCutoff();
    console.log(`Tính lệnh đang nhận có ngày làm việc từ ${cutoff.toISOString().slice(0, 10)}`);
    const open = await Order.find({ status: STATUS_ORDER.INPROGRESS, workingDate: { $gte: cutoff } })
      .select("device job")
      .populate("job", "type")
      .lean();
    const busy = new Set(
      open
        .filter((o) => isOperatingJobType(o.job && o.job.type))
        .map((o) => lastDevice(o.device))
        .filter(Boolean)
        .map(String),
    );
    const devices = await Device.find({ status: { $in: [STATUS_DEVICE.IN_USE, STATUS_DEVICE.AVAILABLE] } })
      .select("code status")
      .lean();
    const changes = devices
      .map((d) => ({ d, want: busy.has(String(d._id)) ? STATUS_DEVICE.IN_USE : STATUS_DEVICE.AVAILABLE }))
      .filter(({ d, want }) => d.status !== want);
    console.log(`${dryRun ? "[DRY-RUN — không ghi]" : "[GHI THẬT]"} lệnh đang nhận: ${open.length}, xe/máy đang chạy lệnh: ${busy.size}`);
    console.log(`Cần đổi: ${changes.length} (Chờ -> Hoạt động: ${changes.filter((c) => c.want === STATUS_DEVICE.IN_USE).length}, Hoạt động -> Chờ: ${changes.filter((c) => c.want === STATUS_DEVICE.AVAILABLE).length})`);
    for (const { d, want } of changes) console.log(`  ${d.code}: ${d.status} -> ${want}`);
    if (!dryRun && changes.length) {
      const res = await Device.bulkWrite(
        changes.map(({ d, want }) => ({
          // chỉ ghi nếu trạng thái vẫn như lúc đọc (tránh đè thay đổi vừa xảy ra trong lúc chạy)
          updateOne: { filter: { _id: d._id, status: d.status }, update: { $set: { status: want } } },
        })),
      );
      console.log(`Đã ghi: ${res.modifiedCount}`);
    }
    await mongoose.disconnect();
    process.exit(0);
  } catch (err) {
    console.error("Lỗi:", err);
    process.exit(1);
  }
})();
