const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");
const Order = require("../models/Order");
const Report = require("../models/Report");
const Device = require("../models/Device");
const DeviceModel = require("../models/DeviceModel");
const DeviceType = require("../models/DeviceType");
const Location = require("../models/Location");
const Material = require("../models/material");
require("../models/Department"); // populate("department") cần mô hình đã đăng ký, không phụ thuộc thứ tự nạp route
const { buildExcavatorBoard } = require("../services/excavatorBoard");

// Bảng điều hành Tổng quan. Chỉ ĐỌC (không ghi DB). Quyền xem do app.use(enforceRead("dashboard")) ở server.js.
//   GET /api/dispatch-board/excavators?date=YYYY-MM-DD[&department=<id>]
//     -> mỗi máy xúc đang xúc cho bao nhiêu xe (xe nào, đơn vị nào), đổ ở đâu, sản lượng (chuyến, m³, tấn) — theo LỆNH
//        của ngày làm việc (mặc định hôm nay, giờ Việt Nam). Chi tiết cách tính: services/excavatorBoard.js.

// Loại vật liệu nghiệm thu: Material.acceptedProduct = "Đất" | "Than" (config ACCEPTED_PRODUCT)
const KIND_OF = { "Đất": "land", "Than": "coal" };
// Máy thanh lý (đơn vị "Thanh Lý Xe Máy") không còn làm việc → không đưa vào danh sách máy xúc luôn hiện
const RETIRED_RE = /thanh\s*l[ýy]/i;
const OBJECT_ID_RE = /^[0-9a-f]{24}$/i;
const isIdLike = (v) => v != null && (v._bsontype === "ObjectId" || (typeof v === "string" && OBJECT_ID_RE.test(v)));
const todayVN = () => new Date(Date.now() + 7 * 3600 * 1000).toISOString().slice(0, 10);

router.get("/excavators", verifyToken, async (req, res) => {
  try {
    const date = /^\d{4}-\d{2}-\d{2}$/.test(String(req.query.date || "")) ? String(req.query.date) : todayVN();
    const start = new Date(`${date}T00:00:00.000Z`);
    if (Number.isNaN(start.getTime())) return res.status(400).send({ status: "error", message: "Ngày không hợp lệ" });
    const end = new Date(start.getTime() + 24 * 3600 * 1000);
    const department = req.query.department && mongoose.isValidObjectId(String(req.query.department)) ? String(req.query.department) : undefined;

    // Ngày làm việc lưu ở 00:00 UTC của ngày (app Mobile gửi DateTime.utc) — cùng cách các API khác đang lọc.
    const orders = await Order.find({
      workingDate: { $gte: start, $lt: end },
      status: { $ne: "cancel" },
      "excavator.0": { $exists: true },
    })
      .select("status device excavator location")
      .lean();

    // Danh sách máy xúc của mọi đơn vị (loại thiết bị có chữ "máy xúc"): hiện cả khi hôm nay chưa có lệnh gắn xe
    const excTypes = (await DeviceType.find({ name: /máy xúc/i }).select("_id").lean()).map((t) => t._id);
    const rosterDocs = excTypes.length ? await Device.find({ category: { $in: excTypes } }).select("code name department").populate("department", "code name").lean() : [];
    const rosterIds = rosterDocs.filter((d) => !(d.department && (RETIRED_RE.test(d.department.name || "") || RETIRED_RE.test(d.department.code || "")))).map((d) => String(d._id));
    // Máy xúc tự làm việc (nằm ở ô "thiết bị" của lệnh đang chạy, không phục vụ xe nào) — vd. máy của Cơ khí Cầu đường
    const working = new Set();
    if (rosterIds.length) {
      const selfOrders = await Order.find({ workingDate: { $gte: start, $lt: end }, status: "in_progress", device: { $in: rosterIds } }).select("device").lean();
      selfOrders.forEach((o) => (o.device || []).forEach((d) => rosterIds.includes(String(d)) && working.add(String(d))));
    }

    const orderIds = orders.map((o) => o._id);
    const reports = orderIds.length
      ? await Report.find({ orderId: { $in: orderIds } })
          .select("orderId device excavator material quantity totalCubicMeter totalTon fromLocation toLocation")
          .lean()
      : [];

    // Thiết bị + điểm đổ liên quan (một lần truy vấn mỗi loại)
    const devIds = new Set(rosterIds);
    const locIds = new Set();
    orders.forEach((o) => {
      (o.device || []).forEach((d) => devIds.add(String(d)));
      (o.excavator || []).forEach((e) => e && e.device && devIds.add(String(e.device)));
      (o.location || []).forEach((l) => locIds.add(String(l)));
    });
    reports.forEach((r) => {
      if (r.device) devIds.add(String(r.device));
      if (r.excavator) devIds.add(String(r.excavator));
      if (r.toLocation) locIds.add(String(r.toLocation));
      if (r.fromLocation) locIds.add(String(r.fromLocation));
    });

    // `material` của thiết bị là kiểu máy: có thể là mã DeviceModel HOẶC chữ tự do (dữ liệu thật) -> không populate
    const devDocs = devIds.size
      ? await Device.find({ _id: { $in: [...devIds] } })
          .select("code name vehicleNumber material department")
          .populate("department", "code name")
          .lean()
      : [];
    const modelIds = [...new Set(devDocs.map((d) => d.material).filter(isIdLike).map(String))];
    const modelNames = modelIds.length ? new Map((await DeviceModel.find({ _id: { $in: modelIds } }).select("name").lean()).map((m) => [String(m._id), m.name])) : new Map();
    const devices = new Map(
      devDocs.map((d) => [
        String(d._id),
        { code: d.code, name: d.name, vehicleNumber: d.vehicleNumber, department: d.department, model: isIdLike(d.material) ? modelNames.get(String(d.material)) || "" : d.material || "" },
      ]),
    );
    const locDocs = locIds.size ? await Location.find({ _id: { $in: [...locIds] } }).select("name").lean() : [];
    const locations = new Map(locDocs.map((l) => [String(l._id), l.name]));

    const matIds = [...new Set(reports.map((r) => r.material).filter(Boolean).map(String))];
    const matDocs = matIds.length ? await Material.find({ _id: { $in: matIds } }).select("acceptedProduct").lean() : [];
    const materials = new Map(matDocs.map((m) => [String(m._id), KIND_OF[m.acceptedProduct] || "other"]));

    const board = buildExcavatorBoard({ orders, reports, devices, locations, materials, roster: rosterIds, working, department });
    res.status(200).json({ status: "success", data: { date, generatedAt: new Date().toISOString(), orders: orders.length, ...board } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi dựng bảng điều hành máy xúc", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

module.exports = router;
