const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");
const { MODULES } = require("../config/modules");
const Department = require("../models/Department");
const Position = require("../models/Position");
const User = require("../models/User");
const { normalizeRows, clampRows, unknownModules, idOf } = require("../services/permissions");

// Phân quyền 2 cấp (cài đặt hệ thống -> Phân quyền) — xem services/permissions.js:
//   Cấp 1: Phòng ban chọn module được nhìn thấy (allowedModules) + chọn chức vụ (positionGrants[].position).
//   Cấp 2: với mỗi (phòng ban, chức vụ) tick C/R/U/D theo module (positionGrants[].permissions).
// Chỉ admin được ghi/đọc cấu hình. Đây là nơi DUY NHẤT ghi các trường phân quyền (các API CRUD danh mục bỏ chúng đi).

const adminOnly = (req, res, next) =>
  req.user?.role === "admin"
    ? next()
    : res.status(403).send({ status: "error", message: "Chỉ quản trị viên được cấu hình phân quyền." });

const isOid = (v) => mongoose.isValidObjectId(String(v || ""));
const bad = (res, message) => res.status(400).send({ status: "error", message });

// Danh sách module (chức năng) để màn hình phân quyền hiển thị — một nguồn duy nhất cho backend và giao diện.
// `tk` (resource bên Thống kê) là chi tiết nội bộ nên không trả ra ngoài.
router.get("/modules", verifyToken, (req, res) => {
  res.status(200).json({
    status: "success",
    data: MODULES.map(({ key, label, group, legacy }) => ({ key, label, group, legacy })),
  });
});

/** Một phòng ban dưới dạng trả cho giao diện (doc đã nạp `positionGrants`, lean hoặc document đều được). */
const shapeDepartment = (d) => ({
  _id: String(d._id),
  name: d.name,
  code: d.code,
  allowedModules: Array.isArray(d.allowedModules) ? d.allowedModules : null,
  positions: (d.positionGrants || []).map((g) => ({
    position: idOf(g.position),
    configured: Array.isArray(g.permissions),
    permissions: Array.isArray(g.permissions) ? g.permissions : null,
  })),
});

// Toàn bộ cấu hình: mọi phòng ban + chức vụ đã chọn + quyền. Giao diện dùng cho cả 2 tab.
router.get("/overview", verifyToken, adminOnly, async (req, res) => {
  try {
    const departments = await Department.find()
      .select("+positionGrants name code allowedModules")
      .collation({ locale: "vi", strength: 1 })
      .sort({ name: 1 })
      .lean();
    res.status(200).json({ status: "success", data: { departments: departments.map(shapeDepartment) } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi tải cấu hình phân quyền", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Cấp 1: đặt module được xem + danh sách chức vụ của MỘT phòng ban.
//   body: { allowedModules: string[] | null (null = chưa giới hạn), positionIds: string[] }
// Chức vụ giữ lại thì giữ nguyên quyền đã tick (bị cắt theo phạm vi module mới); chức vụ mới thêm chưa có quyền
// (chưa cấu hình -> cán bộ vẫn theo vai trò cũ cho tới khi tick ở tab Chức vụ); chức vụ bị bỏ chọn thì mất quyền.
router.put("/departments/:id", verifyToken, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isOid(id)) return bad(res, "Phòng ban không hợp lệ");
    const { allowedModules, positionIds } = req.body || {};

    if (allowedModules !== null && !Array.isArray(allowedModules)) return bad(res, "allowedModules phải là danh sách hoặc null");
    if (!Array.isArray(positionIds)) return bad(res, "positionIds phải là danh sách");
    const unknown = unknownModules(allowedModules || []);
    if (unknown.length) return bad(res, `Module không hợp lệ: ${unknown.join(", ")}`);
    if (positionIds.some((p) => !isOid(p))) return bad(res, "Có chức vụ không hợp lệ");

    const wanted = [...new Set(positionIds.map(String))];
    if (wanted.length) {
      const found = await Position.countDocuments({ _id: { $in: wanted } });
      if (found !== wanted.length) return bad(res, "Có chức vụ không tồn tại");
    }

    const dept = await Department.findById(id).select("+positionGrants name code allowedModules");
    if (!dept) return res.status(404).send({ status: "error", message: "Không tìm thấy phòng ban" });

    const allowed = allowedModules === null ? null : [...new Set(allowedModules)];
    const existing = new Map((dept.positionGrants || []).map((g) => [idOf(g.position), g]));
    dept.allowedModules = allowed === null ? undefined : allowed;
    dept.positionGrants = wanted.map((pid) => {
      const old = existing.get(pid);
      return {
        position: pid,
        permissions: old && Array.isArray(old.permissions) ? clampRows(old.permissions, allowed) : undefined,
      };
    });
    await dept.save();
    req.logger?.info(`✅ ${req.user?.username} cập nhật phân quyền phòng ban ${dept.name}`);
    res.status(200).json({ status: "success", data: shapeDepartment(dept) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu phân quyền phòng ban", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Cấp 2: quyền C/R/U/D theo module của MỘT chức vụ trong MỘT phòng ban (chức vụ phải đã được phòng ban chọn).
//   body: { permissions: [{ module, c, r, u, d }] }  — bị cắt theo phạm vi module của phòng ban.
router.put("/departments/:id/positions/:positionId", verifyToken, adminOnly, async (req, res) => {
  try {
    const { id, positionId } = req.params;
    if (!isOid(id) || !isOid(positionId)) return bad(res, "Phòng ban hoặc chức vụ không hợp lệ");
    const rows = req.body && req.body.permissions;
    if (!Array.isArray(rows)) return bad(res, "permissions phải là danh sách");
    const unknown = unknownModules(rows.map((r) => r && r.module));
    if (unknown.length) return bad(res, `Module không hợp lệ: ${unknown.join(", ")}`);

    const dept = await Department.findById(id).select("+positionGrants name code allowedModules");
    if (!dept) return res.status(404).send({ status: "error", message: "Không tìm thấy phòng ban" });
    const grant = (dept.positionGrants || []).find((g) => idOf(g.position) === String(positionId));
    if (!grant) return bad(res, "Phòng ban này chưa chọn chức vụ đó (chọn ở tab Phòng ban trước)");

    grant.permissions = clampRows(normalizeRows(rows), Array.isArray(dept.allowedModules) ? dept.allowedModules : null);
    dept.markModified("positionGrants");
    await dept.save();
    req.logger?.info(`✅ ${req.user?.username} lưu quyền chức vụ ${positionId} ở phòng ban ${dept.name}`);
    res.status(200).json({ status: "success", data: shapeDepartment(dept) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu quyền chức vụ", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Bỏ bộ quyền riêng CŨ của một cán bộ (từ cách phân quyền 3 cấp trước, còn được ưu tiên hơn quyền theo chức vụ).
// Màn hình mới không còn tạo quyền riêng; đây là lối duy nhất để dọn các tài khoản còn sót.
router.delete("/users/:id/custom-permissions", verifyToken, adminOnly, async (req, res) => {
  try {
    if (!isOid(req.params.id)) return bad(res, "Cán bộ không hợp lệ");
    const r = await User.updateOne({ _id: req.params.id }, { $set: { customPermissions: false }, $unset: { permissions: 1 } });
    if (!r.matchedCount) return res.status(404).send({ status: "error", message: "Không tìm thấy cán bộ" });
    req.logger?.info(`✅ ${req.user?.username} bỏ quyền riêng của cán bộ ${req.params.id}`);
    res.status(200).json({ status: "success" });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi bỏ quyền riêng", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

module.exports = router;
