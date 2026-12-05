const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const Order = require("../models/Order");
const { verifyToken, restrictTo } = require("../middleware/auth.middleware");
const { ROLE } = require("../config/config");
const cfg = require("../services/dataLockConfig");
const { sanitizeConfig, sanitizeUnlock } = require("../utils/dataLockValidate");

// Hệ thống > Khóa dữ liệu (CHỈ admin). Quy tắc khoá: lệnh hoàn thành quá `hours` giờ (mặc định 48) thì lệnh / báo chuyến / báo công bị
// khoá (409), chỉ admin mở khoá được. Màn này: xem trạng thái, bật/tắt + đổi số giờ, mở khoá TỪNG LỆNH có thời hạn (ai cũng sửa được trong thời
// gian đó, hết hạn tự khoá lại) và khoá lại ngay.
//   GET  /api/data-lock/status
//   PUT  /api/data-lock/config            { enabled?: boolean|null, hours?: int|null }
//   GET  /api/data-lock/unlocked          danh sách lệnh đang được mở khoá
//   POST /api/data-lock/orders/:id/unlock { hours?: 1..168 (mặc định 24), reason?: string }
//   POST /api/data-lock/orders/:id/lock   khoá lại ngay
router.use(verifyToken, restrictTo(ROLE.ADMIN));

// Số liệu tổng hợp: đếm trên bộ sưu tập lớn nên giữ bộ nhớ đệm 60 giây (không đếm lại mỗi lần mở màn)
let countsCache = null;
const invalidateCounts = () => {
  countsCache = null;
};
const loadCounts = async () => {
  if (countsCache && Date.now() - countsCache.at < 60000) return countsCache.value;
  const now = new Date();
  const hours = cfg.effectiveHours();
  const cutoff = new Date(now.getTime() - hours * 3600 * 1000);
  const notUnlocked = { unlockedUntil: { $not: { $gt: now } } };
  const [completed, locked, notFrozen, unlocked] = await Promise.all([
    Order.countDocuments({ status: "completed" }),
    Order.countDocuments({ status: "completed", endTime: { $lt: cutoff }, ...notUnlocked }),
    Order.countDocuments({ status: "completed", "frozen.at": { $exists: false } }),
    Order.countDocuments({ status: "completed", unlockedUntil: { $gt: now } }),
  ]);
  const value = { completed, locked, notFrozen, unlocked, at: now.toISOString() };
  countsCache = { at: Date.now(), value };
  return value;
};

router.get("/status", async (req, res) => {
  try {
    res.set("Cache-Control", "no-cache");
    res.status(200).send({
      status: "success",
      data: {
        enabled: cfg.effectiveEnabled(),
        enabledSource: cfg.enabledSource(),
        hours: cfg.effectiveHours(),
        hoursSource: cfg.hoursSource(),
        defaultHours: cfg.DEFAULT_HOURS,
        scope: ["Lệnh sản xuất", "Báo chuyến", "Báo công (báo cáo ca)"],
        counts: await loadCounts(),
      },
    });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy trạng thái khoá dữ liệu", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

router.put("/config", async (req, res) => {
  try {
    const { errors, changes } = sanitizeConfig(req.body);
    if (errors.length) return res.status(400).send({ status: "error", message: errors.join(". ") });
    if (Object.keys(changes).length === 0) return res.status(400).send({ status: "error", message: "Không có thay đổi nào" });
    await cfg.saveToDb(changes, req.user._id);
    invalidateCounts();
    req.logger?.warn(`⚠️ ${req.user.username} đổi cấu hình khoá dữ liệu: ${JSON.stringify(changes)}`);
    res.status(200).send({
      status: "success",
      message: "Đã lưu cấu hình khoá dữ liệu",
      data: { enabled: cfg.effectiveEnabled(), enabledSource: cfg.enabledSource(), hours: cfg.effectiveHours(), hoursSource: cfg.hoursSource() },
    });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu cấu hình khoá dữ liệu", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

router.get("/unlocked", async (req, res) => {
  try {
    const orders = await Order.find({ unlockedUntil: { $gt: new Date() } })
      .select("workingDate endTime unlockedUntil unlockedAt unlockReason unlockedBy assignedTo shift job")
      .populate("assignedTo", "fullName salaryCode")
      .populate("unlockedBy", "fullName username")
      .populate("shift", "name")
      .populate("job", "name")
      .sort({ unlockedUntil: 1 })
      .limit(200)
      .lean();
    res.status(200).send({ status: "success", data: orders });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lấy danh sách lệnh đang mở khoá", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

router.post("/orders/:id/unlock", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).send({ status: "error", message: "Mã lệnh không hợp lệ" });
    const { errors, hours, reason } = sanitizeUnlock(req.body);
    if (errors.length) return res.status(400).send({ status: "error", message: errors.join(". ") });
    const order = await Order.findById(id).select("status").lean();
    if (!order) return res.status(404).send({ status: "error", message: "Không tìm thấy lệnh" });
    if (order.status !== "completed") {
      return res.status(400).send({ status: "error", message: "Chỉ mở khoá lệnh đã hoàn thành (lệnh chưa hoàn thành vốn sửa được)" });
    }
    const until = new Date(Date.now() + hours * 3600 * 1000);
    await Order.updateOne(
      { _id: id },
      { $set: { unlockedUntil: until, unlockedAt: new Date(), unlockedBy: req.user._id, unlockReason: reason } },
      { timestamps: false },
    );
    invalidateCounts();
    req.logger?.warn(`⚠️ ${req.user.username} MỞ KHOÁ lệnh ${id} ${hours} giờ (đến ${until.toISOString()}). Lý do: ${reason || "(không ghi)"}`);
    res.status(200).send({ status: "success", message: `Đã mở khoá lệnh ${hours} giờ`, data: { _id: id, unlockedUntil: until } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi mở khoá lệnh", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

router.post("/orders/:id/lock", async (req, res) => {
  try {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) return res.status(400).send({ status: "error", message: "Mã lệnh không hợp lệ" });
    const r = await Order.updateOne({ _id: id }, { $set: { unlockedUntil: null } }, { timestamps: false });
    if (!r.matchedCount) return res.status(404).send({ status: "error", message: "Không tìm thấy lệnh" });
    invalidateCounts();
    req.logger?.warn(`⚠️ ${req.user.username} KHOÁ LẠI lệnh ${id}`);
    res.status(200).send({ status: "success", message: "Đã khoá lại lệnh", data: { _id: id, unlockedUntil: null } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi khoá lại lệnh", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

module.exports = router;
