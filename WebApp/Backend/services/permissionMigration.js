const Department = require("../models/Department");
const Position = require("../models/Position");
const User = require("../models/User");
const AppSetting = require("../models/AppSetting");
const { normalizeRows, clampRows, idOf } = require("./permissions");

// Chuyển dữ liệu phân quyền 3 cấp cũ (quyền nằm trên Chức vụ, mỗi chức vụ thuộc 1 phòng ban) sang mô hình 2 cấp
// (Department.positionGrants: phòng ban chọn chức vụ + quyền của cặp phòng ban/chức vụ — xem services/permissions.js).
//
// Mục tiêu: người dùng đang chạy thật KHÔNG đổi quyền sau khi cập nhật.
//  - Chức vụ có phòng ban + quyền  -> thêm mục (phòng ban đó, chức vụ đó, quyền đã cắt theo module phòng ban được xem).
//  - Cán bộ có chức vụ ở phòng ban KHÁC phòng ban của chức vụ (mô hình cũ vẫn ăn theo quyền chức vụ) -> thêm mục
//    cho cặp (phòng ban của cán bộ, chức vụ) với CÙNG quyền, để quyền hiệu lực không đổi.
//  - Không xoá/sửa trường cũ trên Chức vụ (department, permissions) -> an toàn khi quay lại bản cũ.
// Chạy MỘT lần (đánh dấu trong AppSetting) và không bao giờ ghi đè mục đã có — nên admin bỏ chọn một chức vụ sau này
// không bị khôi phục khi khởi động lại.

const MARKER_KEY = "permission-migration-2-level";

const migratePositionPermissions = async ({ logger } = {}) => {
  if (await AppSetting.findOne({ key: MARKER_KEY }).lean()) return { skipped: true, added: 0 };

  const positions = await Position.find({ department: { $ne: null } }).lean();
  let added = 0;

  const addGrant = async (deptId, positionId, rows) => {
    const dept = await Department.findById(deptId).select("+positionGrants allowedModules");
    if (!dept) return;
    const grants = Array.isArray(dept.positionGrants) ? dept.positionGrants : [];
    if (grants.some((g) => idOf(g.position) === String(positionId))) return;
    const allowed = Array.isArray(dept.allowedModules) ? dept.allowedModules : null;
    grants.push({ position: positionId, permissions: rows ? clampRows(rows, allowed) : undefined });
    dept.positionGrants = grants;
    await dept.save();
    added += 1;
  };

  for (const pos of positions) {
    const rows = Array.isArray(pos.permissions) ? normalizeRows(pos.permissions) : null;
    const home = await Department.findById(pos.department).select("allowedModules").lean();
    // quyền cũ đã bị cắt theo module phòng ban của chức vụ -> giữ nguyên số liệu đó cho mọi cặp bên dưới
    const baseRows = rows ? clampRows(rows, home && Array.isArray(home.allowedModules) ? home.allowedModules : null) : null;
    await addGrant(pos.department, pos._id, baseRows);

    if (baseRows) {
      const others = await User.distinct("department", {
        position: pos._id,
        department: { $nin: [null, pos.department] },
      });
      for (const d of others) {
        if (String(d) !== String(pos.department)) await addGrant(d, pos._id, baseRows);
      }
    }
  }

  await AppSetting.create({ key: MARKER_KEY, value: { at: new Date().toISOString(), added } });
  logger?.info(`✅ Chuyển phân quyền sang mô hình 2 cấp: thêm ${added} mục (phòng ban, chức vụ)`);
  return { skipped: false, added };
};

module.exports = { migratePositionPermissions, MARKER_KEY };
