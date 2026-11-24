// Chuyển dữ liệu phân quyền 3 cấp cũ -> 2 cấp (services/permissionMigration.js), dữ liệu giả.
jest.mock('../models/Department', () => ({ findById: jest.fn() }));
jest.mock('../models/Position', () => ({ find: jest.fn() }));
jest.mock('../models/User', () => ({ distinct: jest.fn() }));
jest.mock('../models/AppSetting', () => ({ findOne: jest.fn(), create: jest.fn() }));

const Department = require('../models/Department');
const Position = require('../models/Position');
const User = require('../models/User');
const AppSetting = require('../models/AppSetting');
const { migratePositionPermissions, MARKER_KEY } = require('../services/permissionMigration');

const row = (module, c, r, u, d) => ({ module, c, r, u, d });
const lean = (v) => ({ lean: () => Promise.resolve(v) });

// kho phòng ban giả: id -> doc (có save). findById().select() vừa await được vừa .lean() được.
let depts;
const mkDept = (id, allowedModules, positionGrants) => {
    const d = { _id: id, allowedModules, positionGrants, save: jest.fn(async () => d) };
    return d;
};
beforeEach(() => {
    jest.clearAllMocks();
    depts = {};
    AppSetting.findOne.mockReturnValue(lean(null));
    Department.findById.mockImplementation((id) => ({
        select: () => ({
            lean: () => Promise.resolve(depts[id] || null),
            then: (res, rej) => Promise.resolve(depts[id] || null).then(res, rej),
        }),
    }));
    User.distinct.mockResolvedValue([]);
});

test('đã chạy rồi (có dấu) thì bỏ qua, không đọc dữ liệu', async () => {
    AppSetting.findOne.mockReturnValue(lean({ key: MARKER_KEY }));
    expect(await migratePositionPermissions()).toEqual({ skipped: true, added: 0 });
    expect(Position.find).not.toHaveBeenCalled();
});

test('chức vụ cũ có phòng ban + quyền -> thành mục (phòng ban, chức vụ), quyền cắt theo module phòng ban; ghi dấu đã chạy', async () => {
    depts.d1 = mkDept('d1', ['orders'], undefined);
    Position.find.mockReturnValue(lean([{ _id: 'p1', department: 'd1', permissions: [row('orders', true, false, false, false), row('jobs', true, true, true, true)] }]));
    const r = await migratePositionPermissions();
    expect(r).toEqual({ skipped: false, added: 1 });
    expect(depts.d1.positionGrants).toEqual([{ position: 'p1', permissions: [{ module: 'orders', c: true, r: true, u: false, d: false }] }]);
    expect(AppSetting.create).toHaveBeenCalledWith(expect.objectContaining({ key: MARKER_KEY }));
});

test('chức vụ có phòng ban nhưng chưa cấu hình quyền -> chọn sẵn chức vụ, chưa có quyền (không khoá ai)', async () => {
    depts.d1 = mkDept('d1', ['orders'], undefined);
    Position.find.mockReturnValue(lean([{ _id: 'p1', department: 'd1' }]));
    await migratePositionPermissions();
    expect(depts.d1.positionGrants).toEqual([{ position: 'p1', permissions: undefined }]);
});

test('cán bộ giữ chức vụ ở phòng ban khác phòng ban của chức vụ -> thêm mục cho phòng ban của họ với cùng quyền', async () => {
    depts.d1 = mkDept('d1', null, undefined);
    depts.d2 = mkDept('d2', null, undefined);
    Position.find.mockReturnValue(lean([{ _id: 'p1', department: 'd1', permissions: [row('orders', false, true, false, false)] }]));
    User.distinct.mockResolvedValue(['d2']);
    const r = await migratePositionPermissions();
    expect(r.added).toBe(2);
    expect(depts.d2.positionGrants).toEqual([{ position: 'p1', permissions: [{ module: 'orders', c: false, r: true, u: false, d: false }] }]);
});

test('không ghi đè mục đã có; phòng ban không còn tồn tại thì bỏ qua', async () => {
    depts.d1 = mkDept('d1', null, [{ position: 'p1', permissions: [row('jobs', true, true, true, true)] }]);
    Position.find.mockReturnValue(lean([
        { _id: 'p1', department: 'd1', permissions: [row('orders', false, true, false, false)] },
        { _id: 'p2', department: 'da-xoa', permissions: [] },
    ]));
    const r = await migratePositionPermissions();
    expect(r.added).toBe(0);
    expect(depts.d1.positionGrants[0].permissions[0].module).toBe('jobs');
    expect(depts.d1.save).not.toHaveBeenCalled();
});
