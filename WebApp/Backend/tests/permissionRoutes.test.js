// API phân quyền 2 cấp (/api/permissions) với dữ liệu giả — không cần MongoDB.
jest.mock('../models/Department', () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock('../models/Position', () => ({ countDocuments: jest.fn() }));
jest.mock('../models/User', () => ({ updateOne: jest.fn() }));
let mockUser = { role: 'admin', username: 'adm' };
jest.mock('../middleware/auth.middleware', () => ({
    verifyToken: (req, res, next) => { req.user = mockUser; next(); },
}));

const express = require('express');
const request = require('supertest');
const Department = require('../models/Department');
const Position = require('../models/Position');
const User = require('../models/User');
const router = require('../routes/permission.routes');

const OID = (n) => String(n).repeat(24).slice(0, 24); // id 24 ký tự hợp lệ
const D1 = OID('a');
const P1 = OID('b');
const P2 = OID('c');
const row = (module, c, r, u, d) => ({ module, c, r, u, d });

const app = express();
app.use(express.json());
app.use((req, res, next) => { req.logger = { info: jest.fn(), error: jest.fn() }; next(); });
app.use('/api/permissions', router);

// Phòng ban giả có save()/markModified()
const mkDept = (o = {}) => {
    const d = { _id: D1, name: 'PB', code: 'PB', allowedModules: ['orders', 'jobs'], positionGrants: [], save: jest.fn(async () => d), markModified: jest.fn(), ...o };
    return d;
};
const findByIdReturns = (doc) => Department.findById.mockReturnValue({ select: jest.fn(() => Promise.resolve(doc)) });

beforeEach(() => { jest.clearAllMocks(); mockUser = { role: 'admin', username: 'adm' }; });

describe('quyền truy cập API', () => {
    test('không phải admin -> 403 ở mọi API ghi/đọc cấu hình', async () => {
        mockUser = { role: 'manager', username: 'm' };
        expect((await request(app).get('/api/permissions/overview')).status).toBe(403);
        expect((await request(app).put(`/api/permissions/departments/${D1}`).send({ allowedModules: [], positionIds: [] })).status).toBe(403);
        expect((await request(app).put(`/api/permissions/departments/${D1}/positions/${P1}`).send({ permissions: [] })).status).toBe(403);
        expect(Department.findById).not.toHaveBeenCalled();
    });
    test('danh sách module vẫn mở cho người đăng nhập (giao diện dùng chung)', async () => {
        mockUser = { role: 'employee', username: 'e' };
        const r = await request(app).get('/api/permissions/modules');
        expect(r.status).toBe(200);
        expect(r.body.data.length).toBeGreaterThan(10);
        expect(r.body.data[0]).not.toHaveProperty('tk');
    });
});

describe('GET /overview', () => {
    test('trả phòng ban + chức vụ đã chọn + trạng thái đã cấu hình', async () => {
        const lean = jest.fn(() => Promise.resolve([
            { _id: D1, name: 'PB', code: 'PB', allowedModules: ['orders'], positionGrants: [{ position: P1, permissions: [row('orders', false, true, false, false)] }, { position: P2 }] },
            { _id: OID('d'), name: 'PB2', code: 'PB2', positionGrants: undefined },
        ]));
        Department.find.mockReturnValue({ select: () => ({ collation: () => ({ sort: () => ({ lean }) }) }) });
        const r = await request(app).get('/api/permissions/overview');
        expect(r.status).toBe(200);
        const [a, b] = r.body.data.departments;
        expect(a.positions).toEqual([
            { position: P1, configured: true, permissions: [row('orders', false, true, false, false)] },
            { position: P2, configured: false, permissions: null },
        ]);
        expect(b.allowedModules).toBeNull();
        expect(b.positions).toEqual([]);
    });
});

describe('PUT /departments/:id (cấp 1)', () => {
    const put = (body, id = D1) => request(app).put(`/api/permissions/departments/${id}`).send(body);

    test('module lạ / id sai / thiếu danh sách -> 400, không ghi', async () => {
        expect((await put({ allowedModules: ['orders', 'khong-co'], positionIds: [] })).status).toBe(400);
        expect((await put({ allowedModules: [], positionIds: ['xyz'] })).status).toBe(400);
        expect((await put({ allowedModules: [] })).status).toBe(400);
        expect((await put({ allowedModules: 'orders', positionIds: [] })).status).toBe(400);
        expect((await put({ allowedModules: [], positionIds: [] }, 'abc')).status).toBe(400);
        expect(Department.findById).not.toHaveBeenCalled();
    });
    test('chức vụ không tồn tại -> 400', async () => {
        Position.countDocuments.mockResolvedValue(0);
        expect((await put({ allowedModules: [], positionIds: [P1] })).status).toBe(400);
    });
    test('không tìm thấy phòng ban -> 404', async () => {
        findByIdReturns(null);
        expect((await put({ allowedModules: [], positionIds: [] })).status).toBe(404);
    });
    test('giữ quyền cũ của chức vụ còn chọn (cắt theo module mới), thêm chức vụ mới chưa có quyền, bỏ chức vụ bị bỏ chọn', async () => {
        Position.countDocuments.mockResolvedValue(2);
        const d = mkDept({ positionGrants: [
            { position: P1, permissions: [row('orders', true, true, false, false), row('jobs', false, true, false, false)] },
            { position: OID('e'), permissions: [row('orders', false, true, false, false)] },
        ] });
        findByIdReturns(d);
        const r = await put({ allowedModules: ['orders'], positionIds: [P1, P2, P1] }); // trùng P1 được gộp
        expect(r.status).toBe(200);
        expect(d.allowedModules).toEqual(['orders']);
        expect(d.positionGrants).toEqual([
            { position: P1, permissions: [{ module: 'orders', c: true, r: true, u: false, d: false }] },
            { position: P2, permissions: undefined },
        ]);
        expect(d.save).toHaveBeenCalled();
        expect(r.body.data.positions.map((p) => p.position)).toEqual([P1, P2]);
    });
    test('allowedModules=null -> bỏ giới hạn phòng ban (chưa cấu hình), giữ nguyên quyền chức vụ', async () => {
        Position.countDocuments.mockResolvedValue(1);
        const d = mkDept({ positionGrants: [{ position: P1, permissions: [row('orders', false, true, false, false)] }] });
        findByIdReturns(d);
        const r = await put({ allowedModules: null, positionIds: [P1] });
        expect(r.status).toBe(200);
        expect(d.allowedModules).toBeUndefined();
        expect(d.positionGrants[0].permissions).toEqual([{ module: 'orders', c: false, r: true, u: false, d: false }]);
    });
});

describe('PUT /departments/:id/positions/:positionId (cấp 2)', () => {
    const put = (body, id = D1, pid = P1) => request(app).put(`/api/permissions/departments/${id}/positions/${pid}`).send(body);

    test('quyền bị cắt theo module phòng ban được xem, C/U/D kéo theo Xem', async () => {
        const d = mkDept({ allowedModules: ['jobs'], positionGrants: [{ position: P1, permissions: undefined }] });
        findByIdReturns(d);
        const r = await put({ permissions: [row('jobs', true, false, false, false), row('orders', true, true, true, true)] });
        expect(r.status).toBe(200);
        expect(d.positionGrants[0].permissions).toEqual([{ module: 'jobs', c: true, r: true, u: false, d: false }]);
        expect(d.markModified).toHaveBeenCalledWith('positionGrants');
        expect(d.save).toHaveBeenCalled();
    });
    test('gửi mảng rỗng = đã cấu hình nhưng không quyền nào (khác chưa cấu hình)', async () => {
        const d = mkDept({ positionGrants: [{ position: P1, permissions: undefined }] });
        findByIdReturns(d);
        await put({ permissions: [] });
        expect(d.positionGrants[0].permissions).toEqual([]);
    });
    test('chức vụ chưa được phòng ban chọn -> 400, không ghi', async () => {
        const d = mkDept({ positionGrants: [{ position: P2 }] });
        findByIdReturns(d);
        expect((await put({ permissions: [] })).status).toBe(400);
        expect(d.save).not.toHaveBeenCalled();
    });
    test('module lạ / thiếu permissions / id sai -> 400; phòng ban không có -> 404', async () => {
        expect((await put({ permissions: [row('khong-co', true, true, true, true)] })).status).toBe(400);
        expect((await put({})).status).toBe(400);
        expect((await put({ permissions: [] }, 'abc')).status).toBe(400);
        findByIdReturns(null);
        expect((await put({ permissions: [] })).status).toBe(404);
    });
});

describe('DELETE /users/:id/custom-permissions (dọn quyền riêng cũ)', () => {
    const del = (id = OID('f')) => request(app).delete(`/api/permissions/users/${id}/custom-permissions`);

    test('tắt cờ quyền riêng và xoá danh sách quyền riêng', async () => {
        User.updateOne.mockResolvedValue({ matchedCount: 1 });
        const r = await del();
        expect(r.status).toBe(200);
        expect(User.updateOne).toHaveBeenCalledWith({ _id: OID('f') }, { $set: { customPermissions: false }, $unset: { permissions: 1 } });
    });
    test('không phải admin -> 403; id sai -> 400; không có cán bộ -> 404', async () => {
        mockUser = { role: 'manager', username: 'm' };
        expect((await del()).status).toBe(403);
        mockUser = { role: 'admin', username: 'adm' };
        expect((await del('abc')).status).toBe(400);
        User.updateOne.mockResolvedValue({ matchedCount: 0 });
        expect((await del()).status).toBe(404);
    });
});
