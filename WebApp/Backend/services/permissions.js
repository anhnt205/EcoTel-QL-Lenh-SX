const { MODULES, MODULE_KEYS, MODULE_BY_KEY, TK_RESOURCES, DATA_SCOPES, DATA_SCOPE_MODULES } = require("../config/modules");

// Phạm vi dữ liệu (2026-12-08): own = Dữ liệu của chính người dùng, unit = Đơn vị của người dùng, all = Toàn bộ.
// Gộp nhiều nguồn cho cùng 1 module/resource thì lấy phạm vi RỘNG nhất.
const SCOPE_RANK = { own: 0, unit: 1, all: 2 };
const widerScope = (a, b) => (!a ? b : !b ? a : SCOPE_RANK[a] >= SCOPE_RANK[b] ? a : b);
/** Phạm vi khi CHƯA chọn: Nhân viên → đơn vị mình (2026-12-08), vai trò khác → toàn bộ (như trước). */
const defaultDataScope = (user) => (user && user.role === "employee" ? "unit" : "all");

// Quyền hiệu lực của người dùng theo mô hình 3 cấp: Phòng ban -> Chức vụ -> Tài khoản (xem config/modules.js).
//
// Dữ liệu (cài đặt hệ thống -> Phân quyền), từ 2026-11-30:
//   Cấp 1 (Phòng ban): `Department.allowedModules` = các module phòng ban được NHÌN THẤY, và
//                      `Department.officialPositionGrants[]` = các CHỨC VỤ (danh mục Chức vụ) được chọn trong phòng ban.
//   Cấp 2 (Chức vụ):   `officialPositionGrants[i].permissions` = quyền C/R/U/D theo module của chức vụ ĐÓ trong phòng ban ĐÓ.
//   Cấp 3 (Tài khoản): `User.customPermissions` + `User.permissions` = quyền riêng của 1 tài khoản khi cùng chức vụ
//                      nhưng cần thao tác khác — thay hẳn quyền chức vụ, vẫn trong phạm vi module của phòng ban.
// Mỗi Chức danh gắn 1 Chức vụ (danh mục Chức danh). Cán bộ chọn phòng ban + chức danh ở danh mục Cán bộ nhân viên
// -> chức vụ ăn theo chức danh -> tự ăn theo quyền của cặp (phòng ban, chức vụ) đó.
//
// Quy tắc (hàm thuần, có test):
//  1. admin: luôn toàn quyền mọi module (mode "full") — không bao giờ tự khoá mình.
//  2. Tài khoản có quyền riêng -> dùng quyền đó (source "user"); không thì cặp (phòng ban, chức vụ) có `permissions`
//     -> dùng quyền đó (source "position"); không thì quyền CŨ theo (phòng ban, chức danh) nếu còn (source "title").
//  3. Phòng ban giới hạn module được NHÌN THẤY: `allowedModules` là mảng thì mọi quyền ngoài mảng đó bị bỏ.
//  4. Không có nguồn quyền nào (phòng ban không chọn chức vụ đó, hoặc chức vụ chưa được tick quyền) -> mode "legacy":
//     chạy theo 4 vai trò cũ (admin/manager/dispatcher/employee) — người dùng đang chạy thật KHÔNG bị đổi hành vi.
//  5. Có bất kỳ C/U/D thì coi như có R (không thể sửa mà không xem).

const ACTIONS = ["c", "r", "u", "d"];
const NONE = { c: false, r: false, u: false, d: false };
const FULL = { c: true, r: true, u: true, d: true };

const idOf = (v) => (v && typeof v === "object" && v._id ? String(v._id) : v ? String(v) : "");

// Populate để nạp được `officialPositionGrants`/`positionGrants` (select:false) cùng phòng ban của cán bộ — dùng ở mọi
// nơi tính quyền.
const DEPARTMENT_ACCESS_POPULATE = { path: "department", select: "+positionGrants +officialPositionGrants" };

/**
 * Chuẩn hoá danh sách quyền: bỏ module lạ, gộp trùng, ép boolean, C/U/D => R. Giữ `scope` (Phạm vi dữ liệu) hợp lệ cho
 * module có phạm vi (config/modules.js DATA_SCOPE_MODULES); module khác bỏ `scope`.
 */
const normalizeRows = (rows) => {
  const out = new Map();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row || !MODULE_BY_KEY[row.module]) continue;
    const cur = out.get(row.module) || { ...NONE };
    for (const a of ACTIONS) cur[a] = cur[a] || row[a] === true;
    if (MODULE_BY_KEY[row.module].dataScope && DATA_SCOPES.includes(row.scope)) cur.scope = widerScope(cur.scope, row.scope);
    out.set(row.module, cur);
  }
  const result = [];
  for (const [module, f] of out) {
    if (f.c || f.u || f.d) f.r = true;
    if (f.c || f.r || f.u || f.d) result.push({ module, ...f });
  }
  return result;
};

/** Module không tồn tại trong danh sách (để báo lỗi 400 khi lưu). */
const unknownModules = (keys) => (Array.isArray(keys) ? keys : []).filter((k) => !MODULE_BY_KEY[k]);

/** Giữ lại các module nằm trong phạm vi phòng ban (allowed = null/undefined: không giới hạn). */
const clampRows = (rows, allowed) =>
  Array.isArray(allowed) ? normalizeRows(rows).filter((r) => allowed.includes(r.module)) : normalizeRows(rows);

const rowsToMap = (rows) => Object.fromEntries(rows.map(({ module, ...f }) => [module, f]));

const fullMap = () => Object.fromEntries(MODULE_KEYS.map((k) => [k, { ...FULL }]));

/** Mục phân quyền (CŨ) của chức danh trong phòng ban (phòng ban đã nạp `positionGrants`); null nếu không có. */
const findGrant = (department, position) => {
  const posId = idOf(position);
  if (!posId || !department || typeof department !== "object" || !Array.isArray(department.positionGrants)) return null;
  return department.positionGrants.find((g) => g && idOf(g.position) === posId) || null;
};

/**
 * Chức vụ của cán bộ = chức vụ của CHỨC DANH cán bộ (Position.officialPosition) — cán bộ không chọn chức vụ riêng.
 * Cần `position` đã populate (mọi nơi tính quyền đều populate "position"); chưa populate/không có -> null.
 */
const officialPositionOf = (user) => {
  const p = user && user.position;
  return p && typeof p === "object" && p.officialPosition ? p.officialPosition : null;
};

/** Mục phân quyền của CHỨC VỤ trong phòng ban (phòng ban đã nạp `officialPositionGrants`); null nếu không có. */
const findOfficialGrant = (department, officialPosition) => {
  const opId = idOf(officialPosition);
  if (!opId || !department || typeof department !== "object" || !Array.isArray(department.officialPositionGrants)) return null;
  return department.officialPositionGrants.find((g) => g && idOf(g.officialPosition) === opId) || null;
};

/**
 * @param user đã populate `position` và `department` (department kèm `positionGrants`: DEPARTMENT_ACCESS_POPULATE)
 * Thứ tự (2026-11-30, 3 cấp Phòng ban → Chức vụ → Tài khoản):
 *   1. quyền riêng của tài khoản (customPermissions)                     -> source "user"
 *   2. quyền của (phòng ban, CHỨC VỤ) — Department.officialPositionGrants -> source "position"
 *   3. dự phòng: quyền cũ của (phòng ban, CHỨC DANH) — positionGrants     -> source "title"
 *      (cấu hình trước khi chuyển sang Chức vụ; chỉ dùng khi tài khoản chưa có quyền theo chức vụ)
 *   Mọi nguồn đều bị cắt theo chức năng phòng ban được xem (allowedModules).
 * @returns {{ mode: "full"|"custom"|"legacy", modules: Record<string,{c,r,u,d}>, source: "admin"|"user"|"position"|"title"|null }}
 */
const effectivePermissions = (user) => {
  if (!user) return { mode: "legacy", modules: {}, source: null };
  if (user.role === "admin") return { mode: "full", modules: fullMap(), source: "admin" };

  const dept = user.department && typeof user.department === "object" ? user.department : null;
  let rows = null;
  let source = null;
  if (user.customPermissions === true && Array.isArray(user.permissions)) {
    rows = user.permissions;
    source = "user";
  } else {
    const official = findOfficialGrant(dept, officialPositionOf(user));
    const title = findGrant(dept, user.position);
    if (official && Array.isArray(official.permissions)) {
      rows = official.permissions;
      source = "position";
    } else if (title && Array.isArray(title.permissions)) {
      rows = title.permissions;
      source = "title";
    }
  }
  if (!rows) return { mode: "legacy", modules: {}, source: null };

  const allowed = dept && Array.isArray(dept.allowedModules) ? dept.allowedModules : null;
  return { mode: "custom", modules: rowsToMap(clampRows(rows, allowed)), source };
};

/** Người dùng có được thao tác `action` (c/r/u/d) trên module không — chỉ có nghĩa khi mode khác "legacy". */
const hasModulePermission = (eff, moduleKey, action) =>
  eff.mode === "full" || (eff.mode === "custom" && Boolean(eff.modules[moduleKey] && eff.modules[moduleKey][action]));

/**
 * Đổi quyền module sang quyền theo resource của Thống kê (mode custom). Dùng khi cấp token Thống kê.
 *  - mỗi module tk-* cấp C/R/U/D cho các resource nó điều khiển (gộp theo OR khi nhiều module chung resource);
 *  - nếu có quyền xem ít nhất 1 màn Thống kê thì được ĐỌC mọi resource Thống kê (các màn lấy danh sách thả xuống
 *    từ nhiều danh mục khác) — ghi/xoá vẫn chỉ ở resource của module được cấp;
 *  - quyền 'a' (mở khoá kỳ báo cáo) = có quyền sửa (U) ở module "Báo cáo thống kê".
 */
const toTkPermissions = (eff) => {
  const perms = {};
  for (const res of TK_RESOURCES) perms[res] = { c: false, r: false, u: false, d: false, a: false };
  if (eff.mode === "full") {
    for (const res of TK_RESOURCES) perms[res] = { c: true, r: true, u: true, d: true, a: true };
    return perms;
  }
  let anyRead = false;
  for (const [key, f] of Object.entries(eff.modules)) {
    const mod = MODULE_BY_KEY[key];
    if (!mod || !mod.tk) continue;
    if (f.r) anyRead = true;
    for (const res of mod.tk) {
      for (const a of ACTIONS) perms[res][a] = perms[res][a] || Boolean(f[a]);
    }
    if (key === "tk-stat-report" && f.u) perms["report-periods"].a = true;
  }
  if (anyRead) for (const res of TK_RESOURCES) perms[res].r = true;
  return perms;
};

/**
 * Phạm vi XEM dữ liệu theo resource của Thống kê (claim `dataScopes` của token Thống kê, 2026-12-08):
 *   { "transport-reports": "own"|"unit"|"all", "excavation-reports": …, "reconciliation": … }.
 *  - admin (full): toàn bộ;
 *  - mặc định = Phạm vi dữ liệu của PHÒNG BAN (Department.dataScope), phòng ban không chọn thì theo vai trò (defaultDataScope);
 *    chưa cấu hình quyền (legacy) dùng mặc định đó;
 *  - custom: mỗi resource = phạm vi RỘNG nhất trong các module có phạm vi được quyền Xem điều khiển resource đó; module chưa
 *    chọn phạm vi → mặc định nói trên.
 */
const toTkScopes = (eff, user) => {
  const deptScope = user && user.department && user.department.dataScope;
  const def = DATA_SCOPES.includes(deptScope) ? deptScope : defaultDataScope(user);
  const resources = [...new Set(DATA_SCOPE_MODULES.flatMap((k) => MODULE_BY_KEY[k].tk || []))];
  const out = {};
  for (const res of resources) {
    if (eff.mode === "full") {
      out[res] = "all";
      continue;
    }
    let scope = null;
    if (eff.mode === "custom") {
      for (const key of DATA_SCOPE_MODULES) {
        const f = eff.modules[key];
        if (f && f.r && (MODULE_BY_KEY[key].tk || []).includes(res)) scope = widerScope(scope, f.scope || def);
      }
    }
    out[res] = scope || def;
  }
  return out;
};

/** Có quyền xem ít nhất 1 màn Thống kê (mode custom/full). */
const canAccessThongKeCustom = (eff) =>
  eff.mode === "full" ||
  (eff.mode === "custom" &&
    Object.entries(eff.modules).some(([k, f]) => MODULE_BY_KEY[k] && MODULE_BY_KEY[k].tk && f.r));

/** Thông tin trả cho giao diện (/auth/me): chế độ + quyền theo module. */
const permissionsForClient = (user) => {
  const eff = effectivePermissions(user);
  return { permissionMode: eff.mode, permissions: eff.modules, permissionSource: eff.source };
};

const PERMISSION_FIELDS = [
  "allowedModules", "positionGrants", "officialPositionGrants", "permissions", "customPermissions",
  // 2026-11-30: nút tắt/bật "Dùng Thống kê" — chỉ ghi qua PUT /api/permissions/users/:id/thong-ke-access
  "thongKeAccess",
];
/** Bỏ các trường phân quyền khỏi body (dùng khi người gọi không phải admin). */
const stripPermissionFields = (body) => {
  if (!body || typeof body !== "object") return body;
  for (const f of PERMISSION_FIELDS) delete body[f];
  return body;
};

module.exports = {
  MODULES,
  ACTIONS,
  normalizeRows,
  unknownModules,
  clampRows,
  effectivePermissions,
  findGrant,
  findOfficialGrant,
  officialPositionOf,
  DEPARTMENT_ACCESS_POPULATE,
  hasModulePermission,
  toTkPermissions,
  toTkScopes,
  defaultDataScope,
  canAccessThongKeCustom,
  permissionsForClient,
  stripPermissionFields,
  PERMISSION_FIELDS,
  idOf,
};
