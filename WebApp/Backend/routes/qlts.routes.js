const express = require("express");
const crypto = require("crypto");
const Order = require("../models/Order");
const ShiftReport = require("../models/ShiftReport");
const { STATUS_ORDER } = require("../config/config");
const { dungDong, docKhoangNgay } = require("../services/qltsCa");

const router = express.Router();

// Phần mềm Quản lý tài sản (QL-TAISAN) kéo dữ liệu ca/nhiên liệu về — gọi từ máy chủ sang máy chủ bằng khóa dịch vụ riêng
// (header X-Service-Key, biến môi trường QLTS_SERVICE_KEY). Chưa cấu hình khóa thì từ chối mọi lời gọi. CHỈ ĐỌC.
const khopKhoa = (gui) => {
  const khoa = process.env.QLTS_SERVICE_KEY;
  if (!khoa || !gui) return false;
  const a = Buffer.from(String(gui));
  const b = Buffer.from(khoa);
  return a.length === b.length && crypto.timingSafeEqual(a, b);
};

router.use((req, res, next) => {
  if (!process.env.QLTS_SERVICE_KEY) {
    return res.status(503).send({ status: "error", message: "Chưa cấu hình khóa liên thông với Quản lý tài sản (QLTS_SERVICE_KEY)." });
  }
  if (!khopKhoa(req.headers["x-service-key"])) {
    return res.status(401).send({ status: "error", message: "Khóa dịch vụ không đúng." });
  }
  next();
});

// GET /api/qlts/ca?tuNgay=YYYY-MM-DD&denNgay=YYYY-MM-DD
router.get("/ca", async (req, res) => {
  try {
    const { tu, den } = docKhoangNgay(req.query.tuNgay, req.query.denNgay);
    const orders = await Order.find({
      workingDate: { $gte: tu, $lte: den },
      cancel: { $ne: true },
      status: { $ne: STATUS_ORDER.CANCEL },
    })
      .populate("shift", "name")
      .populate("assignedTo", "fullName salaryCode username")
      .populate("assignedVehicles", "code name vehicleNumber externalTaiSanId")
      .populate("device", "code name vehicleNumber externalTaiSanId")
      .sort({ workingDate: 1, createdAt: 1 })
      .lean();
    const reports = await ShiftReport.find({ orderId: { $in: orders.map((o) => o._id) } })
      .populate("vehicleSummaries.vehicle", "code name vehicleNumber externalTaiSanId")
      .lean();
    res.status(200).send({ status: "success", data: dungDong(orders, reports) });
  } catch (err) {
    const loiDauVao = /tuNgay|denNgay|tối đa/.test(err.message);
    req.logger?.error("❌ Lỗi API qlts/ca", err);
    res.status(loiDauVao ? 400 : 500).send({ status: "error", message: err.message });
  }
});

module.exports = router;
