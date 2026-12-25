const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");

// Màn Digital Twin ở Tổng quan: SẢN LƯỢNG TỪNG XE lấy từ phần mềm Thống kê (chủ dự án 2026-12-26: "sản lượng từng xe lấy ở Thống kê sang").
//   GET /api/dispatch-board/twin-thongke?date=YYYY-MM-DD
//        -> { date, fetchedAt, vehicles: { MA_XE: { trips, m3, ton, tkm } } } (mã xe viết hoa, cộng mọi chuyến trong ngày)
// Cùng điều kiện vào Thống kê và cùng cách ký token như GET /api/sheet-reports/productivity/thongke (token ký cho CHÍNH người đang xem
// nên Thống kê tự kiểm quyền). Chỉ có ở bản có Thống kê (dev / gdata): bản thật chưa có thì giao diện tự dùng sản lượng của Điều phối.
router.get("/", verifyToken, async (req, res) => {
  try {
    const { fetchVehicleOutput } = require("../services/thongkeProductivity");
    const { canAccessThongKe, signTkToken } = require("../services/tkToken");
    const { DEPARTMENT_ACCESS_POPULATE } = require("../services/permissions");
    const User = require("../models/User");
    const date = String(req.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).send({ status: "error", message: "Ngày không hợp lệ (dạng YYYY-MM-DD)" });
    const actor = (await User.findById(req.userId).populate(DEPARTMENT_ACCESS_POPULATE).populate("position")) || req.user;
    if (actor && actor.active === false) {
      return res.status(403).send({ status: "error", message: "Tài khoản đang Tạm dừng — không được dùng phần mềm Thống kê." });
    }
    if (actor && actor.role !== "admin" && actor.thongKeAccess !== true) {
      return res.status(403).send({ status: "error", message: "Tài khoản chưa được bật quyền dùng phần mềm Thống kê. Liên hệ quản trị." });
    }
    if (!canAccessThongKe(actor)) {
      return res.status(403).send({ status: "error", message: "Tài khoản không có quyền dùng phần mềm Thống kê" });
    }
    const secret = process.env.TK_AUTH_JWT_SECRET;
    const baseUrl = process.env.TK_API_BASE_URL;
    if (!secret || !baseUrl) {
      return res.status(503).send({ status: "error", message: "Chưa cấu hình liên thông Thống kê trên máy chủ này (TK_AUTH_JWT_SECRET / TK_API_BASE_URL)" });
    }
    const { token } = signTkToken(actor, secret);
    const vehicles = await fetchVehicleOutput({ baseUrl, token, date });
    res.status(200).json({ status: "success", data: { date, fetchedAt: new Date().toISOString(), vehicles } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy sản lượng từng xe từ Thống kê", err);
    res.status(err.status || 502).send({ status: "error", message: err.message });
  }
});

module.exports = router;
