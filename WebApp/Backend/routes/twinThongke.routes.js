const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");

// Màn Digital Twin ở Tổng quan: SẢN LƯỢNG TỪNG XE lấy từ phần mềm Thống kê (chủ dự án 2026-12-26: "sản lượng từng xe lấy ở Thống kê sang").
//   GET /api/dispatch-board/twin-thongke?date=YYYY-MM-DD
//        -> { configured, date, fetchedAt, vehicles: { MA_XE: { trips, m3, ton, tkm } } } (mã xe viết hoa, cộng mọi chuyến trong ngày)
// Địa chỉ + token lấy từ Hệ thống > Kết nối Thống kê (services/thongkeKetNoi.js layTruyCap). Máy chủ chưa cấu hình liên thông thì trả
// configured:false (200, không phải lỗi) để giao diện lặng lẽ dùng sản lượng của Điều phối.
router.get("/", verifyToken, async (req, res) => {
  try {
    const { fetchVehicleOutput } = require("../services/thongkeProductivity");
    const { layTruyCap } = require("../services/thongkeKetNoi");
    const date = String(req.query.date || "");
    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) return res.status(400).send({ status: "error", message: "Ngày không hợp lệ (dạng YYYY-MM-DD)" });
    let acc;
    try {
      acc = await layTruyCap(req);
    } catch (e) {
      if (e.status === 503) return res.status(200).json({ status: "success", data: { configured: false, date, vehicles: {} } });
      throw e;
    }
    const vehicles = await fetchVehicleOutput({ baseUrl: acc.baseUrl, token: acc.token, date });
    res.status(200).json({ status: "success", data: { configured: true, date, fetchedAt: new Date().toISOString(), vehicles } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy sản lượng từng xe từ Thống kê", err);
    res.status(err.status || 502).send({ status: "error", message: err.message });
  }
});

module.exports = router;
