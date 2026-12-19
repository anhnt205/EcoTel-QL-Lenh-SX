// /api/contract-reports — số liệu Điều phối cho 6 biểu mẫu Bảng 5 HĐ 9197 chưa có dữ liệu bên Thống kê. CHỈ ĐỌC.
// Quy ước tải (docs/PERFORMANCE_CONVENTIONS.md của Thống kê): bắt buộc khoảng ngày (tối đa 62 ngày), phân trang (mặc định 500, tối đa 2000),
// lọc ở máy chủ theo chỉ mục workingDate/department/shift, lean + chỉ lấy cột cần.
const express = require("express");
const router = express.Router();
const Order = require("../models/Order");
const ShiftReport = require("../models/ShiftReport");
const CheckIn = require("../models/CheckIn");
const Device = require("../models/Device");
const Shift = require("../models/Shift");
// Các model được populate: đăng ký sẵn để route không phụ thuộc thứ tự nạp của server.js
require("../models/User");
require("../models/Job");
require("../models/Department");
require("../models/Location");
require("../models/material");
const { verifyToken } = require("../middleware/auth.middleware");
const svc = require("../services/contractReports");

const POP_USER = { select: "fullName salaryCode" };
const POP_ORDER = [
  { path: "shift", select: "name startTime endTime" },
  { path: "department", select: "code" },
  { path: "job", select: "name" },
  { path: "assignedTo", ...POP_USER },
  { path: "createdBy", ...POP_USER },
  { path: "device", select: "code" },
  { path: "assignedVehicles", select: "code" },
  { path: "excavator.device", select: "code" },
  { path: "location", select: "name" },
  { path: "material", select: "name" },
  { path: "repairVehicles.device", select: "code" },
];

// Lọc chung: ngày làm việc + đơn vị + ca (ca theo TÊN, vd shift=1; Shift.name là số).
async function buildQuery(p) {
  const query = { workingDate: { $gte: p.from, $lte: p.to } };
  if (p.department) query.department = p.department;
  if (p.shift !== null) {
    const n = Number(p.shift);
    const ids = Number.isFinite(n) ? (await Shift.find({ name: n }, { _id: 1 }).lean()).map((s) => s._id) : [];
    query.shift = { $in: ids };
  }
  return query;
}

const bad = (res, message) => res.status(400).json({ status: "error", message });
const fail = (req, res, err) => {
  req.logger?.error("❌ contract-reports", err);
  res.status(500).json({ status: "error", message: err.message });
};
const paged = (p, total, extra) => ({ status: "success", page: p.page, limit: p.limit, totalDocs: total, truncated: total > p.page * p.limit, ...extra });

// 1.2 Lệnh sản xuất và điều phối thiết bị theo ca
router.get("/orders", verifyToken, async (req, res) => {
  try {
    const p = svc.parseRange(req.query);
    if (p.error) return bad(res, p.error);
    const query = await buildQuery(p);
    const [total, orders] = await Promise.all([
      Order.countDocuments(query),
      Order.find(query)
        .sort({ workingDate: 1, shift: 1, _id: 1 })
        .skip((p.page - 1) * p.limit)
        .limit(p.limit)
        .populate(POP_ORDER)
        .lean(),
    ]);
    res.json(
      paged(p, total, {
        data: orders.map(svc.orderRow),
        notes: ["Khối lượng giao và tuyến vận chuyển chưa là trường riêng của lệnh: dùng Nội dung lệnh, Điểm đổ tải và Vật liệu."],
      }),
    );
  } catch (err) {
    fail(req, res, err);
  }
});

// 2.1 Phiếu giao ca, nhận lệnh
router.get("/shift-handover", verifyToken, async (req, res) => {
  try {
    const p = svc.parseRange(req.query);
    if (p.error) return bad(res, p.error);
    const query = await buildQuery(p);
    const [total, orders] = await Promise.all([
      Order.countDocuments(query),
      Order.find(query)
        .sort({ workingDate: 1, shift: 1, _id: 1 })
        .skip((p.page - 1) * p.limit)
        .limit(p.limit)
        .populate(POP_ORDER)
        .lean(),
    ]);
    const ids = orders.map((o) => o._id);
    const [reports, checkins] = await Promise.all([
      ShiftReport.find({ orderId: { $in: ids } })
        .populate("vehicleSummaries.vehicle", "code")
        .lean(),
      CheckIn.find({ orderId: { $in: ids } }, { orderId: 1, createdAt: 1 }).sort({ createdAt: 1 }).lean(),
    ]);
    const repBy = new Map(reports.map((r) => [String(r.orderId), r]));
    const ciBy = new Map();
    for (const c of checkins) {
      const k = String(c.orderId);
      if (!ciBy.has(k)) ciBy.set(k, []);
      ciBy.get(k).push(c);
    }
    res.json(
      paged(p, total, {
        data: orders.map((o) => svc.handoverRow(o, repBy.get(String(o._id)), ciBy.get(String(o._id)) || [])),
        notes: ["Định vị khi nhận lệnh chưa được ghi (ứng dụng chưa gửi toạ độ)."],
      }),
    );
  } catch (err) {
    fail(req, res, err);
  }
});

// 1.1 Thiết bị hoạt động đầu ca (1 ngày, tuỳ chọn ca / đơn vị)
router.get("/start-of-shift", verifyToken, async (req, res) => {
  try {
    const p = svc.parseRange({ ...req.query, from: req.query.date || req.query.from, to: req.query.date || req.query.from });
    if (p.error) return bad(res, p.error);
    const query = await buildQuery(p);
    const orders = await Order.find(query, { device: 1, assignedVehicles: 1, excavator: 1, repairVehicles: 1, status: 1, cancel: 1 }).limit(5000).lean();
    const ids = new Set();
    orders.forEach((o) => {
      (o.device || []).forEach((d) => ids.add(String(d)));
      (o.assignedVehicles || []).forEach((d) => ids.add(String(d)));
      (o.excavator || []).forEach((e) => e.device && ids.add(String(e.device)));
      (o.repairVehicles || []).forEach((r) => r.device && ids.add(String(r.device)));
    });
    const devFilter = { $or: [{ _id: { $in: [...ids] } }, { status: { $in: ["maintenance", "retired"] } }] };
    if (p.department) devFilter.department = p.department;
    const devices = await Device.find(devFilter, { code: 1, vehicleNumber: 1, status: 1, department: 1 }).populate("department", "code").limit(10000).lean();
    res.json({ status: "success", ngay: req.query.date || req.query.from, ...svc.buildStartOfShift({ orders, devices }) });
  } catch (err) {
    fail(req, res, err);
  }
});

// 1.8 + 2.5 Sự cố, hỏng hóc / dừng máy
router.get("/incidents", verifyToken, async (req, res) => {
  try {
    const p = svc.parseRange(req.query);
    if (p.error) return bad(res, p.error);
    const query = await buildQuery(p);
    const orders = await Order.find(query).sort({ workingDate: 1, _id: 1 }).limit(svc.MAX_LIMIT * 5).populate(POP_ORDER).lean();
    const reports = await ShiftReport.find({ orderId: { $in: orders.map((o) => o._id) } })
      .populate("vehicleSummaries.vehicle", "code")
      .populate("vehicleRepair.device", "code")
      .lean();
    const out = svc.buildIncidents({ orders, reports });
    res.json({
      status: "success",
      rows: out.rows.slice(0, svc.MAX_LIMIT),
      thongKe: out.thongKe,
      truncated: out.rows.length > svc.MAX_LIMIT,
      notes: ["Điều phối chưa có thực thể 'sự cố' riêng: số liệu lấy từ báo cáo ca (xe báo hỏng, giờ sửa chữa, báo sửa chữa) và thiết bị sửa chữa ghi trong lệnh."],
    });
  } catch (err) {
    fail(req, res, err);
  }
});

// 2.3 Giờ hoạt động của thiết bị
router.get("/device-hours", verifyToken, async (req, res) => {
  try {
    const p = svc.parseRange(req.query);
    if (p.error) return bad(res, p.error);
    const query = await buildQuery(p);
    const orders = await Order.find(query).sort({ workingDate: 1, _id: 1 }).limit(svc.MAX_LIMIT * 5).populate(POP_ORDER).lean();
    const reports = await ShiftReport.find({ orderId: { $in: orders.map((o) => o._id) } })
      .populate("vehicleSummaries.vehicle", "code")
      .lean();
    const out = svc.buildDeviceHours({ orders, reports });
    res.json({
      status: "success",
      rows: out.rows.slice(0, svc.MAX_LIMIT),
      tongHop: out.tongHop,
      truncated: out.rows.length > svc.MAX_LIMIT,
      notes: ["gioLuyKe = số đồng hồ giờ máy lũy kế khai báo trong báo cáo ca; gioHoatDong = hiệu hai lần ghi liên tiếp của cùng thiết bị trong khoảng đang xem (chỉ nhận 0–24 giờ, lần ghi đầu tiên để trống). Số giờ sửa chữa ngoài 0–24 là nhập bất thường: không cộng vào tổng (nhapBatThuong=true). Giờ đầu/cuối ca lấy theo danh mục Ca."],
    });
  } catch (err) {
    fail(req, res, err);
  }
});

module.exports = router;
