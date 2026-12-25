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
// Địa chỉ + token lấy từ Hệ thống > Kết nối Thống kê (services/thongkeKetNoi.js layTruyCap); bản chạy cùng Thống kê mà chưa dán token thì ký token
// cho CHÍNH người đang xem (Thống kê tự kiểm quyền). Chưa cấu hình → 503.
router.get("/productivity/thongke", verifyToken, async (req, res) => {
  try {
    const { parseMonthKeys, fetchMonths } = require("../services/thongkeProductivity");
    const { layTruyCap } = require("../services/thongkeKetNoi");
    let months;
    try {
      months = parseMonthKeys(req.query.months);
    } catch (e) {
      return res.status(400).send({ status: "error", message: e.message });
    }
    const { baseUrl, token } = await layTruyCap(req);
    const data = await fetchMonths({ baseUrl, token, months });
    res.status(200).json({ status: "success", data: { fetchedAt: new Date().toISOString(), months: data } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy số liệu năng suất từ Thống kê", err);
    res.status(err.status || 502).send({ status: "error", message: err.message });
  }
});

module.exports = router;
