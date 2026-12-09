const express = require("express");
const mongoose = require("mongoose");
const router = express.Router();
const { verifyToken } = require("../middleware/auth.middleware");
const { MODULES, DATA_SCOPES } = require("../config/modules");
const Department = require("../models/Department");
const OfficialPosition = require("../models/OfficialPosition");
const User = require("../models/User");
const { normalizeRows, clampRows, unknownModules, idOf, officialPositionOf } = require("../services/permissions");

// Phân quyền 3 cấp (cài đặt hệ thống -> Phân quyền) — xem services/permissions.js. Từ 2026-11-30 cấp 2 theo CHỨC VỤ
// (danh mục Chức vụ, model OfficialPosition), không còn theo Chức danh (model Position):
//   Cấp 1: Phòng ban chọn module được nhìn thấy (allowedModules) + chọn chức vụ (officialPositionGrants[].officialPosition).
//   Cấp 2: với mỗi (phòng ban, chức vụ) tick C/R/U/D theo module (officialPositionGrants[].permissions).
//   Cấp 3: một tài khoản cùng chức vụ nhưng thao tác khác -> quyền riêng (User.customPermissions + permissions).
// Chức vụ của tài khoản ăn theo Chức danh của tài khoản (Position.officialPosition).
// Chỉ admin được ghi/đọc cấu hình. Đây là nơi DUY NHẤT ghi các trường phân quyền (các API CRUD danh mục bỏ chúng đi).

const adminOnly = (req, res, next) =>
  req.user?.role === "admin"
    ? next()
    : res.status(403).send({ status: "error", message: "Chỉ quản trị viên được cấu hình phân quyền." });

const isOid = (v) => mongoose.isValidObjectId(String(v || ""));
const bad = (res, message) => res.status(400).send({ status: "error", message });

const DEPT_FIELDS = "+officialPositionGrants name code allowedModules dataScope";

// Danh sách module (chức năng) để màn hình phân quyền hiển thị — một nguồn duy nhất cho backend và giao diện.
// `tk` (resource bên Thống kê) là chi tiết nội bộ nên không trả ra ngoài.
router.get("/modules", verifyToken, (req, res) => {
  res.status(200).json({
    status: "success",
    // dataScope: module có cột "Phạm vi dữ liệu" (2026-12-08)
    data: MODULES.map(({ key, label, group, legacy, dataScope }) => ({ key, label, group, legacy, dataScope: dataScope === true })),
  });
});

/** Một phòng ban dưới dạng trả cho giao diện (doc đã nạp `officialPositionGrants`, lean hoặc document đều được). */
const shapeDepartment = (d) => ({
  _id: String(d._id),
  name: d.name,
  code: d.code,
  allowedModules: Array.isArray(d.allowedModules) ? d.allowedModules : null,
  dataScope: d.dataScope || null,
  positions: (d.officialPositionGrants || []).map((g) => ({
    position: idOf(g.officialPosition),
    configured: Array.isArray(g.permissions),
    permissions: Array.isArray(g.permissions) ? g.permissions : null,
  })),
});

// Toàn bộ cấu hình: mọi phòng ban + chức vụ đã chọn + quyền. Giao diện dùng cho cả 3 tab.
router.get("/overview", verifyToken, adminOnly, async (req, res) => {
  try {
    const departments = await Department.find()
      .select(DEPT_FIELDS)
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
//   body: { allowedModules: string[] | null (null = chưa giới hạn), positionIds: string[] (id danh mục Chức vụ),
//           dataScope?: "own"|"unit"|"all"|null (Phạm vi dữ liệu của phòng ban; null = theo vai trò; không gửi = giữ nguyên) }
// Chức vụ giữ lại thì giữ nguyên quyền đã tick (bị cắt theo phạm vi module mới); chức vụ mới thêm chưa có quyền
// (chưa cấu hình -> cán bộ vẫn theo vai trò cũ cho tới khi tick ở tab Chức vụ); chức vụ bị bỏ chọn thì mất quyền.
// Quyền riêng của tài khoản (cấp 3) trong phòng ban cũng bị cắt theo phạm vi module mới.
router.put("/departments/:id", verifyToken, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    if (!isOid(id)) return bad(res, "Phòng ban không hợp lệ");
    const { allowedModules, positionIds, dataScope } = req.body || {};

    if (allowedModules !== null && !Array.isArray(allowedModules)) return bad(res, "allowedModules phải là danh sách hoặc null");
    if (!Array.isArray(positionIds)) return bad(res, "positionIds phải là danh sách");
    const unknown = unknownModules(allowedModules || []);
    if (unknown.length) return bad(res, `Module không hợp lệ: ${unknown.join(", ")}`);
    if (positionIds.some((p) => !isOid(p))) return bad(res, "Có chức vụ không hợp lệ");
    if (dataScope !== undefined && dataScope !== null && !DATA_SCOPES.includes(dataScope)) return bad(res, "Phạm vi dữ liệu không hợp lệ");

    const wanted = [...new Set(positionIds.map(String))];
    if (wanted.length) {
      const found = await OfficialPosition.countDocuments({ _id: { $in: wanted } });
      if (found !== wanted.length) return bad(res, "Có chức vụ không tồn tại");
    }

    const dept = await Department.findById(id).select(DEPT_FIELDS);
    if (!dept) return res.status(404).send({ status: "error", message: "Không tìm thấy phòng ban" });

    const allowed = allowedModules === null ? null : [...new Set(allowedModules)];
    const existing = new Map((dept.officialPositionGrants || []).map((g) => [idOf(g.officialPosition), g]));
    dept.allowedModules = allowed === null ? undefined : allowed;
    if (dataScope !== undefined) dept.dataScope = dataScope === null ? undefined : dataScope;
    dept.officialPositionGrants = wanted.map((pid) => {
      const old = existing.get(pid);
      return {
        officialPosition: pid,
        permissions: old && Array.isArray(old.permissions) ? clampRows(old.permissions, allowed) : undefined,
      };
    });
    await dept.save();

    // quyền riêng của tài khoản không được vượt phạm vi module mới của phòng ban
    if (allowed !== null) {
      const customs = await User.find({ department: dept._id, customPermissions: true }).select("permissions");
      for (const u of customs) {
        const clamped = clampRows(u.permissions || [], allowed);
        if (JSON.stringify(clamped) !== JSON.stringify(normalizeRows(u.permissions || []))) {
          await User.updateOne({ _id: u._id }, { $set: { permissions: clamped } });
        }
      }
    }

    req.logger?.info(`✅ ${req.user?.username} cập nhật phân quyền phòng ban ${dept.name}`);
    res.status(200).json({ status: "success", data: shapeDepartment(dept) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu phân quyền phòng ban", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Sao chép phân quyền phòng ban (2026-12-08, chủ dự án: "thêm tính năng copy phân quyền giữa các phòng ban và các chức vụ"):
// phòng ban ĐÍCH nhận y hệt của phòng ban NGUỒN — chức năng được xem + các chức vụ + quyền đã tick (kèm Phạm vi dữ liệu).
// Cấu hình cũ của phòng ban đích bị THAY HẲN (giao diện hỏi xác nhận trước). Quyền riêng của tài khoản trong phòng ban đích
// vẫn giữ, chỉ bị cắt theo phạm vi chức năng mới (như khi lưu phòng ban).
//   body: { sourceId }
router.post("/departments/:id/copy-from", verifyToken, adminOnly, async (req, res) => {
  try {
    const { id } = req.params;
    const sourceId = req.body && req.body.sourceId;
    if (!isOid(id) || !isOid(sourceId)) return bad(res, "Phòng ban không hợp lệ");
    if (String(id) === String(sourceId)) return bad(res, "Phòng ban nguồn và đích trùng nhau");
    const [dept, src] = await Promise.all([
      Department.findById(id).select(DEPT_FIELDS),
      Department.findById(sourceId).select(DEPT_FIELDS).lean(),
    ]);
    if (!dept || !src) return res.status(404).send({ status: "error", message: "Không tìm thấy phòng ban" });

    const allowed = Array.isArray(src.allowedModules) ? [...src.allowedModules] : null;
    dept.allowedModules = allowed === null ? undefined : allowed;
    dept.dataScope = src.dataScope || undefined;
    dept.officialPositionGrants = (src.officialPositionGrants || []).map((g) => ({
      officialPosition: idOf(g.officialPosition),
      permissions: Array.isArray(g.permissions) ? normalizeRows(g.permissions) : undefined,
    }));
    dept.markModified("officialPositionGrants");
    await dept.save();

    if (allowed !== null) {
      const customs = await User.find({ department: dept._id, customPermissions: true }).select("permissions");
      for (const u of customs) {
        const clamped = clampRows(u.permissions || [], allowed);
        if (JSON.stringify(clamped) !== JSON.stringify(normalizeRows(u.permissions || []))) {
          await User.updateOne({ _id: u._id }, { $set: { permissions: clamped } });
        }
      }
    }
    req.logger?.info(`✅ ${req.user?.username} sao chép phân quyền phòng ban ${src.name} → ${dept.name}`);
    res.status(200).json({ status: "success", data: shapeDepartment(dept) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi sao chép phân quyền phòng ban", err);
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

    const dept = await Department.findById(id).select(DEPT_FIELDS);
    if (!dept) return res.status(404).send({ status: "error", message: "Không tìm thấy phòng ban" });
    const grant = (dept.officialPositionGrants || []).find((g) => idOf(g.officialPosition) === String(positionId));
    if (!grant) return bad(res, "Phòng ban này chưa chọn chức vụ đó (chọn ở tab Phòng ban trước)");

    grant.permissions = clampRows(normalizeRows(rows), Array.isArray(dept.allowedModules) ? dept.allowedModules : null);
    dept.markModified("officialPositionGrants");
    await dept.save();
    req.logger?.info(`✅ ${req.user?.username} lưu quyền chức vụ ${positionId} ở phòng ban ${dept.name}`);
    res.status(200).json({ status: "success", data: shapeDepartment(dept) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu quyền chức vụ", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

/** Một tài khoản dưới dạng trả cho tab Tài khoản. */
const shapeUser = (u) => ({
  _id: String(u._id),
  username: u.username,
  fullName: u.fullName,
  salaryCode: u.salaryCode,
  role: u.role,
  active: u.active !== false,
  // chức vụ ăn theo chức danh (Position.officialPosition)
  positionName: (u.position && u.position.name) || null,
  officialPosition: idOf(officialPositionOf(u)) || null,
  customPermissions: u.customPermissions === true,
  permissions: u.customPermissions === true && Array.isArray(u.permissions) ? normalizeRows(u.permissions) : null,
});

// Cấp 3: các tài khoản của MỘT phòng ban (kèm chức vụ + quyền riêng nếu có) — tab Tài khoản.
router.get("/departments/:id/users", verifyToken, adminOnly, async (req, res) => {
  try {
    if (!isOid(req.params.id)) return bad(res, "Phòng ban không hợp lệ");
    const users = await User.find({ department: req.params.id })
      .select("username fullName salaryCode role active position customPermissions permissions")
      .populate("position", "name officialPosition")
      .collation({ locale: "vi", strength: 1 })
      .sort({ fullName: 1 })
      .lean();
    res.status(200).json({ status: "success", data: users.map(shapeUser) });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi tải tài khoản để phân quyền", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Cấp 3: đặt quyền riêng cho MỘT tài khoản (thay quyền của chức vụ), cắt theo module phòng ban của tài khoản.
//   body: { permissions: [{ module, c, r, u, d }] }
router.put("/users/:id/permissions", verifyToken, adminOnly, async (req, res) => {
  try {
    if (!isOid(req.params.id)) return bad(res, "Cán bộ không hợp lệ");
    const rows = req.body && req.body.permissions;
    if (!Array.isArray(rows)) return bad(res, "permissions phải là danh sách");
    const unknown = unknownModules(rows.map((r) => r && r.module));
    if (unknown.length) return bad(res, `Module không hợp lệ: ${unknown.join(", ")}`);

    const user = await User.findById(req.params.id).select("username role department");
    if (!user) return res.status(404).send({ status: "error", message: "Không tìm thấy cán bộ" });
    if (user.role === "admin") return bad(res, "Quản trị viên luôn toàn quyền, không cần phân quyền riêng");
    if (!user.department) return bad(res, "Cán bộ chưa có phòng ban — chọn phòng ban ở danh mục Cán bộ nhân viên trước");
    const dept = await Department.findById(user.department).select("allowedModules").lean();
    const allowed = dept && Array.isArray(dept.allowedModules) ? dept.allowedModules : null;

    const permissions = clampRows(normalizeRows(rows), allowed);
    await User.updateOne({ _id: user._id }, { $set: { customPermissions: true, permissions } });
    req.logger?.info(`✅ ${req.user?.username} đặt quyền riêng cho tài khoản ${user.username}`);
    res.status(200).json({ status: "success", data: { customPermissions: true, permissions } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi lưu quyền riêng", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Nút tắt/bật "Dùng Thống kê" của một tài khoản (2026-11-30) — mặc định tắt, admin luôn được (xem /auth/tk-token).
//   body: { enabled: boolean }
router.put("/users/:id/thong-ke-access", verifyToken, adminOnly, async (req, res) => {
  try {
    if (!isOid(req.params.id)) return bad(res, "Cán bộ không hợp lệ");
    const enabled = req.body && req.body.enabled;
    if (typeof enabled !== "boolean") return bad(res, "enabled phải là true/false");
    const r = await User.updateOne({ _id: req.params.id }, { $set: { thongKeAccess: enabled } });
    if (!r.matchedCount) return res.status(404).send({ status: "error", message: "Không tìm thấy cán bộ" });
    req.logger?.info(`✅ ${req.user?.username} ${enabled ? "bật" : "tắt"} quyền dùng Thống kê của cán bộ ${req.params.id}`);
    res.status(200).json({ status: "success", data: { thongKeAccess: enabled } });
  } catch (err) {
    req.logger?.error("❌ Lỗi khi đổi quyền dùng Thống kê", err);
    res.status(500).send({ status: "error", message: err.message });
  }
});

// Bỏ quyền riêng của một tài khoản -> quay về ăn theo quyền của (phòng ban, chức vụ).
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
