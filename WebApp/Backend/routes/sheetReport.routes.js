const express = require("express");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");
const { createSheetReportService } = require("../services/sheetReport");

// Báo cáo năng suất PXVT (Google Sheet, tab TỔNG HỢP) cho Tổng quan. Chỉ ĐỌC dữ liệu bên ngoài, không ghi vào DB.
//   GET  /api/sheet-reports/productivity       -> dữ liệu (dùng bộ đệm trong tiến trình, tự làm mới khi quá hạn)
//   POST /api/sheet-reports/productivity/sync  -> bấm "Đồng bộ": tải lại ngay từ Google Sheet
// Quyền xem do app.use(enforceRead("dashboard")) ở server.js; ở đây chỉ cần đăng nhập.
const service = createSheetReportService();

const handle = (force) => async (req, res) => {
  try {
    const data = await service.get({ force });
    res.status(200).json({ status: "success", data });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi đọc Google Sheet báo cáo năng suất", err);
    res.status(502).send({ status: "error", message: err.message });
  }
};

router.get("/productivity", verifyToken, handle(false));
router.post("/productivity/sync", verifyToken, handle(true));

//   GET  /api/sheet-reports/productivity/thongke?months=2026-12,2026-11
//        -> số THỰC HIỆN (Tkm than/đất, ca xe) theo (đơn vị × loại xe) của từng tháng, lấy từ phần mềm Thống kê.
// Cùng điều kiện vào Thống kê như GET /api/auth/tk-token (tài khoản đang hoạt động, được bật "Dùng Thống kê", có quyền);
// token ký cho CHÍNH người đang xem nên Thống kê tự kiểm quyền xem báo cáo.
router.get("/productivity/thongke", verifyToken, async (req, res) => {
  try {
    const { parseMonthKeys, fetchMonths } = require("../services/thongkeProductivity");
    const { canAccessThongKe, signTkToken } = require("../services/tkToken");
    const { DEPARTMENT_ACCESS_POPULATE } = require("../services/permissions");
    const User = require("../models/User");
    let months;
    try {
      months = parseMonthKeys(req.query.months);
    } catch (e) {
      return res.status(400).send({ status: "error", message: e.message });
    }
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
    const data = await fetchMonths({ baseUrl, token, months });
    res.status(200).json({ status: "success", data: { fetchedAt: new Date().toISOString(), months: data } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy số liệu năng suất từ Thống kê", err);
    res.status(err.status || 502).send({ status: "error", message: err.message });
  }
});

module.exports = router;
