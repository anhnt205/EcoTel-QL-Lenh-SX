const jwt = require("jsonwebtoken");
const User = require("../models/User");
const {
  effectivePermissions,
  hasModulePermission,
  stripPermissionFields,
  DEPARTMENT_ACCESS_POPULATE,
} = require("../services/permissions");

// Kiểm tra quyền (Phòng ban -> Chức vụ) ở phía máy chủ.
//
// NGUYÊN TẮC AN TOÀN cho hệ thống đang chạy + app Mobile:
//  - Chỉ áp dụng cho người ĐÃ được cấu hình quyền mới. Admin và người chưa cấu hình (mode "legacy") đi qua nguyên
//    như cũ — các `restrictTo(ROLE...)` sẵn có trong từng route vẫn là lớp kiểm tra cũ, không bị thay.
//  - Chỉ chặn các thao tác QUẢN LÝ danh mục/hệ thống (ghi) và xem Báo cáo. KHÔNG đụng vào Lệnh sản xuất, báo chuyến,
//    check-in, trạng thái thiết bị... (các API app Mobile dùng) và không chặn các lệnh ĐỌC danh sách dùng cho ô chọn.
//  - Middleware gắn ở cấp `app.use` (trước router) nên tự đọc token; token thiếu/sai thì cho qua để `verifyToken` của
//    route từ chối như trước.

const WRITE_ACTION = { POST: "c", PUT: "u", PATCH: "u", DELETE: "d" };

/** Đọc người dùng từ token (kèm chức vụ, phòng ban); null nếu không có/không hợp lệ. Cache trong request. */
const loadActor = async (req) => {
  if (req._permActor !== undefined) return req._permActor;
  req._permActor = null;
  try {
    const header = req.headers.authorization || "";
    if (!header.startsWith("Bearer")) return null;
    const decoded = jwt.verify(header.split(" ")[1], process.env.JWT_SECRET);
    const actor = await User.findById(decoded.userId)
      .populate(DEPARTMENT_ACCESS_POPULATE)
      .populate("position");
    if (actor && actor.active !== false) req._permActor = actor;
  } catch (_) {
    // token sai/hết hạn: để verifyToken của route trả 401
  }
  return req._permActor;
};

const forbid = (res, moduleLabel, action) =>
  res.status(403).send({
    status: "error",
    message: `Bạn không có quyền ${{ c: "thêm", r: "xem", u: "sửa", d: "xoá" }[action]} ở mục "${moduleLabel}".`,
  });

/**
 * Chặn GHI (POST/PUT/PATCH/DELETE -> C/U/D) trên 1 module nếu người dùng đã được cấu hình quyền mà không có quyền đó.
 * `skip(req)` trả true thì bỏ qua (dùng cho đường dẫn con không phải quản lý, vd lưu token thông báo).
 */
const enforceWrites = (moduleKey, label, { skip } = {}) => async (req, res, next) => {
  try {
    const action = WRITE_ACTION[req.method];
    if (!action || (skip && skip(req))) return next();
    const actor = await loadActor(req);
    if (!actor) return next();
    const eff = effectivePermissions(actor);
    if (eff.mode === "legacy") return next();
    if (hasModulePermission(eff, moduleKey, action)) {
      // đã cấu hình quyền mới và CÓ quyền -> các `restrictTo(vai trò cũ)` trong route không được chặn nữa (xem auth.middleware)
      req.permissionGranted = true;
      return next();
    }
    req.logger?.warn(`⚠️ ${actor.username} bị chặn ${action} ở module ${moduleKey}`);
    return forbid(res, label, action);
  } catch (err) {
    return next(err);
  }
};

/** Chặn XEM (mọi phương thức) một nhóm API báo cáo nếu đã cấu hình quyền mà không có quyền xem. */
const enforceRead = (moduleKey, label) => async (req, res, next) => {
  try {
    const actor = await loadActor(req);
    if (!actor) return next();
    const eff = effectivePermissions(actor);
    if (eff.mode === "legacy") return next();
    if (hasModulePermission(eff, moduleKey, "r")) {
      req.permissionGranted = true;
      return next();
    }
    return forbid(res, label, "r");
  } catch (err) {
    return next(err);
  }
};

/**
 * Các trường phân quyền (allowedModules, positionGrants, permissions, customPermissions) KHÔNG còn được ghi qua các API
 * CRUD chung của Phòng ban / Chức vụ / Cán bộ: chỉ API riêng `/api/permissions/...` (cài đặt hệ thống, admin) mới ghi.
 * Middleware này bỏ các trường đó khỏi body của mọi người gọi (kể cả admin) nên không ai tự nâng quyền hay ghi đè
 * cấu hình bằng cách gửi kèm trong form danh mục cũ / app cũ. Với chức vụ còn bỏ thêm `department` (trường cũ, đã bỏ).
 * kind: "department" | "position" | "user".
 */
const permissionFieldsGuard = (kind) => (req, res, next) => {
  try {
    if (!["POST", "PUT", "PATCH"].includes(req.method)) return next();
    const body = req.body;
    if (!body || typeof body !== "object") return next();
    stripPermissionFields(body);
    if (kind === "position") delete body.department;
    return next();
  } catch (err) {
    return next(err);
  }
};

module.exports = { enforceWrites, enforceRead, permissionFieldsGuard, loadActor };
