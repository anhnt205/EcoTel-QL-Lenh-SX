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

module.exports = router;
