const express = require("express");
const router = express.Router();
const { ROLE } = require("../config/config");
const { verifyToken, restrictTo } = require("../middleware/auth.middleware");

// Hệ thống > Kết nối Thống kê (CHỈ admin): địa chỉ + token do Thống kê sinh — xem services/thongkeKetNoi.js. Token không bao giờ được trả ra.
//   GET  /api/thongke-ket-noi        -> trạng thái (có token hay chưa, nguồn giá trị)
//   PUT  /api/thongke-ket-noi        -> { baseUrl?, token?, xoaToken? }
//   POST /api/thongke-ket-noi/thu    -> thử gọi Thống kê bằng token đã lưu
router.get("/", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.status(200).json({ status: "success", data: await require("../services/thongkeKetNoi").trangThai() });
  } catch (err) {
    res.status(err.status || 500).json({ status: "error", message: err.message });
  }
});

router.put("/", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    const { baseUrl, token, xoaToken } = req.body || {};
    const data = await require("../services/thongkeKetNoi").luu({ baseUrl, token, xoaToken }, req.user?._id || req.user?.id);
    // Không ghi giá trị token vào log
    req.logger?.info(`🔌 ${req.user?.username} lưu kết nối Thống kê (địa chỉ ${data.baseUrl || "—"}, token ${data.coToken ? "có" : "chưa"})`);
    res.status(200).json({ status: "success", data });
  } catch (err) {
    req.logger?.error("❌ Lỗi lưu kết nối Thống kê", err);
    res.status(err.status || 500).json({ status: "error", message: err.message || "Không lưu được kết nối" });
  }
});

router.post("/thu", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    res.status(200).json({ status: "success", data: await require("../services/thongkeKetNoi").thu({ req }) });
  } catch (err) {
    res.status(err.status || 500).json({ status: "error", message: err.message || "Không kết nối được" });
  }
});

module.exports = router;
