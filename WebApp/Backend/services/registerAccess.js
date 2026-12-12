const { ROLE } = require('../config/config');

// API /auth/register vừa là trang "Thêm nhân viên" của web (người gọi đã đăng nhập) vừa là màn "Đăng ký" của app
// (chưa đăng nhập). Lỗi thật 2026-12-11: ai cũng gửi được role=admin/manager và active nên tự tạo được tài khoản quyền cao.
// Quy tắc: người gọi chưa đăng nhập (hoặc chỉ là nhân viên) -> luôn là nhân viên, mặc định kích hoạt;
// admin/manager/dispatcher đã đăng nhập -> được chọn vai trò, riêng admin chỉ admin mới tạo được.
const STAFF_ROLES = [ROLE.ADMIN, ROLE.MANAGER, ROLE.DISPATCHER];

function resolveRegisterAccess(actor, { role, active } = {}) {
    const actorRole = actor && actor.active !== false ? actor.role : null;
    if (!STAFF_ROLES.includes(actorRole)) return { role: undefined, active: undefined };
    if (role === ROLE.ADMIN && actorRole !== ROLE.ADMIN) role = undefined;
    return { role, active };
}

// Đọc người gọi nếu có token hợp lệ; không có/sai token thì coi như chưa đăng nhập (không báo lỗi — app đăng ký không có token).
async function optionalActor(req, jwt, User) {
    try {
        const h = req.headers && req.headers.authorization;
        if (!h || !h.startsWith('Bearer')) return null;
        const decoded = jwt.verify(h.split(' ')[1], process.env.JWT_SECRET);
        const u = await User.findById(decoded.userId).select('role active passwordChangedAt');
        if (!u) return null;
        if (u.passwordChangedAt && decoded.iat < Math.floor(u.passwordChangedAt.getTime() / 1000)) return null;
        return u;
    } catch (e) {
        return null;
    }
}

module.exports = { resolveRegisterAccess, optionalActor };
