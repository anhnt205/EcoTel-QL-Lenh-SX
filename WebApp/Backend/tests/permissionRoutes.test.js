// API phân quyền 3 cấp (Phòng ban -> Chức vụ -> Tài khoản) (/api/permissions) với dữ liệu giả — không cần MongoDB.
jest.mock('../models/Department', () => ({ find: jest.fn(), findById: jest.fn() }));
jest.mock('../models/OfficialPosition', () => ({ countDocuments: jest.fn() }));
jest.mock('../models/User', () => ({ updateOne: jest.fn(), find: jest.fn(), findById: jest.fn() }));
let mockUser = { role: 'admin', username: 'adm' };
jest.mock('../middleware/auth.middleware', () => ({
    verifyToken: (req, res, next) => { req.user = mockUser; next(); },
}));

const express = require('express');
const request = require('supertest');
const Department = require('../models/Department');
const OfficialPosition = require('../models/OfficialPosition');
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
    const d = { _id: D1, name: 'PB', code: 'PB', allowedModules: ['orders', 'jobs'], officialPositionGrants: [], save: jest.fn(async () => d), markModified: jest.fn(), ...o };
    return d;
};
const findByIdReturns = (doc) => Department.findById.mockReturnValue({ select: jest.fn(() => Promise.resolve(doc)) });

beforeEach(() => {
    jest.clearAllMocks();
    mockUser = { role: 'admin', username: 'adm' };
    User.find.mockReturnValue({ select: jest.fn(() => Promise.resolve([])) });
});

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
            { _id: D1, name: 'PB', code: 'PB', allowedModules: ['orders'], officialPositionGrants: [{ officialPosition: P1, permissions: [row('orders', false, true, false, false)] }, { officialPosition: P2 }] },
            { _id: OID('d'), name: 'PB2', code: 'PB2', officialPositionGrants: undefined },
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
        OfficialPosition.countDocuments.mockResolvedValue(0);
        expect((await put({ allowedModules: [], positionIds: [P1] })).status).toBe(400);
    });
    test('không tìm thấy phòng ban -> 404', async () => {
        findByIdReturns(null);
        expect((await put({ allowedModules: [], positionIds: [] })).status).toBe(404);
    });
    test('giữ quyền cũ của chức vụ còn chọn (cắt theo module mới), thêm chức vụ mới chưa có quyền, bỏ chức vụ bị bỏ chọn', async () => {
        OfficialPosition.countDocuments.mockResolvedValue(2);
        const d = mkDept({ officialPositionGrants: [
            { officialPosition: P1, permissions: [row('orders', true, true, false, false), row('jobs', false, true, false, false)] },
            { officialPosition: OID('e'), permissions: [row('orders', false, true, false, false)] },
        ] });
        findByIdReturns(d);
        const r = await put({ allowedModules: ['orders'], positionIds: [P1, P2, P1] }); // trùng P1 được gộp
        expect(r.status).toBe(200);
        expect(d.allowedModules).toEqual(['orders']);
        expect(d.officialPositionGrants).toEqual([
            { officialPosition: P1, permissions: [{ module: 'orders', c: true, r: true, u: false, d: false }] },
            { officialPosition: P2, permissions: undefined },
        ]);
        expect(d.save).toHaveBeenCalled();
        expect(r.body.data.positions.map((p) => p.position)).toEqual([P1, P2]);
    });
    test('allowedModules=null -> bỏ giới hạn phòng ban (chưa cấu hình), giữ nguyên quyền chức vụ', async () => {
        OfficialPosition.countDocuments.mockResolvedValue(1);
        const d = mkDept({ officialPositionGrants: [{ officialPosition: P1, permissions: [row('orders', false, true, false, false)] }] });
        findByIdReturns(d);
        const r = await put({ allowedModules: null, positionIds: [P1] });
        expect(r.status).toBe(200);
        expect(d.allowedModules).toBeUndefined();
        expect(d.officialPositionGrants[0].permissions).toEqual([{ module: 'orders', c: false, r: true, u: false, d: false }]);
    });
});

describe('PUT /departments/:id/positions/:positionId (cấp 2)', () => {
    const put = (body, id = D1, pid = P1) => request(app).put(`/api/permissions/departments/${id}/positions/${pid}`).send(body);

    test('quyền bị cắt theo module phòng ban được xem, C/U/D kéo theo Xem', async () => {
        const d = mkDept({ allowedModules: ['jobs'], officialPositionGrants: [{ officialPosition: P1, permissions: undefined }] });
        findByIdReturns(d);
        const r = await put({ permissions: [row('jobs', true, false, false, false), row('orders', true, true, true, true)] });
        expect(r.status).toBe(200);
        expect(d.officialPositionGrants[0].permissions).toEqual([{ module: 'jobs', c: true, r: true, u: false, d: false }]);
        expect(d.markModified).toHaveBeenCalledWith('officialPositionGrants');
        expect(d.save).toHaveBeenCalled();
    });
    test('gửi mảng rỗng = đã cấu hình nhưng không quyền nào (khác chưa cấu hình)', async () => {
        const d = mkDept({ officialPositionGrants: [{ officialPosition: P1, permissions: undefined }] });
        findByIdReturns(d);
        await put({ permissions: [] });
        expect(d.officialPositionGrants[0].permissions).toEqual([]);
    });
    test('chức vụ chưa được phòng ban chọn -> 400, không ghi', async () => {
        const d = mkDept({ officialPositionGrants: [{ officialPosition: P2 }] });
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

describe('Cấp 3 — quyền riêng của tài khoản (2026-11-30)', () => {
    const U1 = OID('1');
    const putUser = (body, id = U1) => request(app).put(`/api/permissions/users/${id}/permissions`).send(body);
    const userFound = (doc) => User.findById.mockReturnValue({ select: jest.fn(() => Promise.resolve(doc)) });
    const deptLean = (doc) => Department.findById.mockReturnValue({ select: () => ({ lean: () => Promise.resolve(doc) }) });

    test('đặt quyền riêng: bật cờ + lưu quyền đã chuẩn hoá, cắt theo module phòng ban của tài khoản', async () => {
        userFound({ _id: U1, username: 'u1', role: 'employee', department: D1 });
        deptLean({ allowedModules: ['orders'] });
        User.updateOne.mockResolvedValue({ matchedCount: 1 });
        const r = await putUser({ permissions: [row('orders', true, false, false, false), row('jobs', true, true, true, true)] });
        expect(r.status).toBe(200);
        expect(User.updateOne).toHaveBeenCalledWith(
            { _id: U1 },
            { $set: { customPermissions: true, permissions: [{ module: 'orders', c: true, r: true, u: false, d: false }] } },
        );
    });
    test('admin / chưa có phòng ban / module lạ / không phải admin gọi -> từ chối, không ghi', async () => {
        userFound({ _id: U1, username: 'a', role: 'admin', department: D1 });
        expect((await putUser({ permissions: [] })).status).toBe(400);
        userFound({ _id: U1, username: 'u', role: 'employee' });
        expect((await putUser({ permissions: [] })).status).toBe(400);
        expect((await putUser({ permissions: [row('khong-co', true, true, true, true)] })).status).toBe(400);
        userFound(null);
        expect((await putUser({ permissions: [] })).status).toBe(404);
        mockUser = { role: 'manager', username: 'm' };
        expect((await putUser({ permissions: [] })).status).toBe(403);
        expect(User.updateOne).not.toHaveBeenCalled();
    });
    test('GET tài khoản của phòng ban: chức vụ ăn theo chức danh + quyền riêng (chỉ khi bật cờ)', async () => {
        const lean = jest.fn(() => Promise.resolve([
            { _id: U1, username: 'a', fullName: 'A', position: { name: 'Lái xe', officialPosition: P1 }, customPermissions: true, permissions: [row('orders', false, true, false, false)] },
            { _id: OID('2'), username: 'b', fullName: 'B', position: { name: 'Thợ' }, customPermissions: false, permissions: [row('orders', true, true, true, true)] },
        ]));
        User.find.mockReturnValue({ select: () => ({ populate: () => ({ collation: () => ({ sort: () => ({ lean }) }) }) }) });
        const r = await request(app).get(`/api/permissions/departments/${D1}/users`);
        expect(r.status).toBe(200);
        expect(r.body.data[0]).toMatchObject({ officialPosition: P1, positionName: 'Lái xe', customPermissions: true, permissions: [row('orders', false, true, false, false)] });
        expect(r.body.data[1]).toMatchObject({ officialPosition: null, customPermissions: false, permissions: null });
    });
    test('thu hẹp module của phòng ban -> quyền riêng của tài khoản trong phòng ban bị cắt theo', async () => {
        OfficialPosition.countDocuments.mockResolvedValue(0);
        findByIdReturns(mkDept());
        User.find.mockReturnValue({ select: jest.fn(() => Promise.resolve([
            { _id: U1, permissions: [row('orders', false, true, false, false), row('jobs', true, true, true, true)] },
            { _id: OID('2'), permissions: [row('orders', false, true, false, false)] },
        ])) });
        const r = await request(app).put(`/api/permissions/departments/${D1}`).send({ allowedModules: ['orders'], positionIds: [] });
        expect(r.status).toBe(200);
        expect(User.find).toHaveBeenCalledWith({ department: D1, customPermissions: true });
        expect(User.updateOne).toHaveBeenCalledTimes(1); // tài khoản 2 không đổi -> không ghi
        expect(User.updateOne).toHaveBeenCalledWith({ _id: U1 }, { $set: { permissions: [{ module: 'orders', c: false, r: true, u: false, d: false }] } });
    });
});

describe('Nút tắt/bật "Dùng Thống kê" (2026-11-30)', () => {
    const put = (body, id = OID('1')) => request(app).put(`/api/permissions/users/${id}/thong-ke-access`).send(body);
    test('admin bật/tắt -> ghi đúng cờ thongKeAccess', async () => {
        User.updateOne.mockResolvedValue({ matchedCount: 1 });
        expect((await put({ enabled: true })).status).toBe(200);
        expect(User.updateOne).toHaveBeenCalledWith({ _id: OID('1') }, { $set: { thongKeAccess: true } });
        expect((await put({ enabled: false })).status).toBe(200);
        expect(User.updateOne).toHaveBeenLastCalledWith({ _id: OID('1') }, { $set: { thongKeAccess: false } });
    });
    test('không phải admin -> 403; giá trị sai / id sai -> 400; không có cán bộ -> 404', async () => {
        mockUser = { role: 'manager', username: 'm' };
        expect((await put({ enabled: true })).status).toBe(403);
        mockUser = { role: 'admin', username: 'adm' };
        expect((await put({ enabled: 'yes' })).status).toBe(400);
        expect((await put({ enabled: true }, 'abc')).status).toBe(400);
        User.updateOne.mockResolvedValue({ matchedCount: 0 });
        expect((await put({ enabled: true })).status).toBe(404);
    });
});

describe('POST /departments/:id/copy-from — sao chép phân quyền phòng ban (2026-12-08)', () => {
    const D2 = OID('e');
    const post = (body, id = D1) => request(app).post(`/api/permissions/departments/${id}/copy-from`).send(body);

    test('phòng ban đích nhận y hệt chức năng + chức vụ + quyền (kèm Phạm vi dữ liệu) của phòng ban nguồn', async () => {
        const target = mkDept({ allowedModules: ['orders'], officialPositionGrants: [{ officialPosition: P2, permissions: [] }] });
        const source = { _id: D2, name: 'NGUON', allowedModules: ['tk-entry-transport', 'orders'],
            officialPositionGrants: [{ officialPosition: P1, permissions: [{ module: 'tk-entry-transport', c: true, r: true, u: false, d: false, scope: 'own' }] }, { officialPosition: P2 }] };
        Department.findById.mockImplementation((id) => ({
            select: jest.fn(() => (String(id) === D1 ? Promise.resolve(target) : { lean: () => Promise.resolve(source) })),
        }));
        const r = await post({ sourceId: D2 });
        expect(r.status).toBe(200);
        expect(target.allowedModules).toEqual(['tk-entry-transport', 'orders']);
        expect(target.officialPositionGrants).toEqual([
            { officialPosition: P1, permissions: [{ module: 'tk-entry-transport', c: true, r: true, u: false, d: false, scope: 'own' }] },
            { officialPosition: P2, permissions: undefined },
        ]);
        expect(target.save).toHaveBeenCalled();
    });

    test('nguồn trùng đích / id sai -> 400; không phải admin -> 403', async () => {
        expect((await post({ sourceId: D1 })).status).toBe(400);
        expect((await post({ sourceId: 'x' })).status).toBe(400);
        mockUser = { role: 'manager', username: 'm' };
        expect((await post({ sourceId: OID('e') })).status).toBe(403);
    });
});

describe('Phạm vi dữ liệu của phòng ban (2026-12-09)', () => {
    const put = (body) => request(app).put(`/api/permissions/departments/${D1}`).send({ allowedModules: null, positionIds: [], ...body });

    test('lưu, giữ nguyên khi không gửi, bỏ khi gửi null, giá trị lạ -> 400', async () => {
        const d = mkDept();
        findByIdReturns(d);
        expect((await put({ dataScope: 'all' })).body.data.dataScope).toBe('all');
        expect((await put({})).body.data.dataScope).toBe('all');
        expect((await put({ dataScope: null })).body.data.dataScope).toBeNull();
        expect((await put({ dataScope: 'xyz' })).status).toBe(400);
    });

    test('sao chép phòng ban chép cả phạm vi dữ liệu', async () => {
        const target = mkDept();
        const source = { _id: OID('e'), name: 'NGUON', dataScope: 'all', officialPositionGrants: [] };
        Department.findById.mockImplementation((id) => ({
            select: jest.fn(() => (String(id) === D1 ? Promise.resolve(target) : { lean: () => Promise.resolve(source) })),
        }));
        const r = await request(app).post(`/api/permissions/departments/${D1}/copy-from`).send({ sourceId: OID('e') });
        expect(r.status).toBe(200);
        expect(target.dataScope).toBe('all');
    });
});
