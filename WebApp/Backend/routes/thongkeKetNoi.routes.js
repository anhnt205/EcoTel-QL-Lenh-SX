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
    res.status(200).json({ status: "success", data: await require("../services/thongkeKetNoi").thu() });
  } catch (err) {
    res.status(err.status || 500).json({ status: "error", message: err.message || "Không kết nối được" });
  }
});

// Sinh / thu hồi token liên thông của Thống kê ngay tại màn này (bản chạy cùng Thống kê) — xem services/thongkeKetNoi.js
//   GET    /api/thongke-ket-noi/token       -> danh sách token (không có token rõ)
//   POST   /api/thongke-ket-noi/token       -> { ten, soNgay?, thuHoiCu?, dungChoDieuPhoi? } -> { info, token } (token rõ CHỈ MỘT LẦN)
//   DELETE /api/thongke-ket-noi/token/:id   -> thu hồi
router.get("/token", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    res.set("Cache-Control", "no-store");
    res.status(200).json({ status: "success", data: await require("../services/thongkeKetNoi").dsToken(req) });
  } catch (err) {
    res.status(err.status || 500).json({ status: "error", message: err.message });
  }
});

router.post("/token", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    const { ten, soNgay, thuHoiCu, dungChoDieuPhoi } = req.body || {};
    const data = await require("../services/thongkeKetNoi").sinhToken(req, { ten, soNgay, thuHoiCu, dungChoDieuPhoi });
    // Không ghi giá trị token vào log
    req.logger?.info(`🔑 ${req.user?.username} sinh token Thống kê "${data.info?.name || ""}" (${data.info?.tokenPrefix || ""}…)${data.daLuuChoDieuPhoi ? ", dùng cho Điều phối này" : ""}`);
    res.set("Cache-Control", "no-store");
    res.status(200).json({ status: "success", data });
  } catch (err) {
    req.logger?.error("❌ Lỗi sinh token Thống kê", err);
    res.status(err.status || 500).json({ status: "error", message: err.message || "Không sinh được token" });
  }
});

router.delete("/token/:id", verifyToken, restrictTo(ROLE.ADMIN), async (req, res) => {
  try {
    const data = await require("../services/thongkeKetNoi").thuHoiToken(req, req.params.id);
    req.logger?.info(`🔑 ${req.user?.username} thu hồi token Thống kê #${req.params.id}`);
    res.status(200).json({ status: "success", data });
  } catch (err) {
    res.status(err.status || 500).json({ status: "error", message: err.message || "Không thu hồi được token" });
  }
});

module.exports = router;
