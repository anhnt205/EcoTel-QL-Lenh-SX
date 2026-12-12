// Lỗi thật 2026-12-11: POST /api/auth/register không cần đăng nhập mà nhận role=admin -> ai cũng tự tạo được tài khoản quản trị.
const { resolveRegisterAccess, optionalActor } = require('../services/registerAccess');

describe('resolveRegisterAccess', () => {
    test('chưa đăng nhập: luôn là nhân viên mặc định, bỏ role và active', () => {
        for (const role of ['admin', 'manager', 'dispatcher', 'employee', undefined]) {
            expect(resolveRegisterAccess(null, { role, active: false })).toEqual({ role: undefined, active: undefined });
        }
    });
    test('nhân viên đã đăng nhập cũng không nâng quyền được', () => {
        expect(resolveRegisterAccess({ role: 'employee' }, { role: 'manager' }).role).toBeUndefined();
    });
    test('tài khoản bị khóa không có quyền', () => {
        expect(resolveRegisterAccess({ role: 'admin', active: false }, { role: 'admin' }).role).toBeUndefined();
    });
    test('manager/dispatcher chọn được vai trò nhưng không tạo được admin', () => {
        expect(resolveRegisterAccess({ role: 'manager' }, { role: 'dispatcher', active: true })).toEqual({ role: 'dispatcher', active: true });
        expect(resolveRegisterAccess({ role: 'dispatcher' }, { role: 'admin' }).role).toBeUndefined();
    });
    test('admin tạo được mọi vai trò', () => {
        expect(resolveRegisterAccess({ role: 'admin' }, { role: 'admin', active: false })).toEqual({ role: 'admin', active: false });
    });
});

describe('optionalActor', () => {
    const jwt = { verify: (t) => { if (t === 'bad') throw new Error('x'); return { userId: 'u1', iat: 100 }; } };
    const User = { findById: () => ({ select: async () => ({ role: 'admin' }) }) };
    process.env.JWT_SECRET = 'test';
    test('không token hoặc token sai -> null, không báo lỗi', async () => {
        expect(await optionalActor({ headers: {} }, jwt, User)).toBeNull();
        expect(await optionalActor({ headers: { authorization: 'Bearer bad' } }, jwt, User)).toBeNull();
    });
    test('token tốt -> người gọi', async () => {
        expect((await optionalActor({ headers: { authorization: 'Bearer ok' } }, jwt, User)).role).toBe('admin');
    });
    test('đổi mật khẩu sau khi cấp token -> coi như chưa đăng nhập', async () => {
        const U2 = { findById: () => ({ select: async () => ({ role: 'admin', passwordChangedAt: new Date(200000) }) }) };
        expect(await optionalActor({ headers: { authorization: 'Bearer ok' } }, jwt, U2)).toBeNull();
    });
});
