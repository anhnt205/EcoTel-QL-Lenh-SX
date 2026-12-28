const {
    normalizeRows, unknownModules, clampRows, effectivePermissions, hasModulePermission, findGrant, findOfficialGrant,
    toTkPermissions, canAccessThongKeCustom, permissionsForClient, stripPermissionFields,
} = require('../services/permissions');
const { MODULE_KEYS, MODULE_BY_KEY, TK_RESOURCES } = require('../config/modules');

const row = (module, c, r, u, d) => ({ module, c, r, u, d });
// Phòng ban đã nạp officialPositionGrants (theo CHỨC VỤ, từ 2026-11-30): grants = [{ officialPosition, permissions }]
const dept = (allowedModules, grants, titleGrants) => ({
    _id: 'd1', name: 'PB', code: 'PB', allowedModules, officialPositionGrants: grants, positionGrants: titleGrants,
});
const grant = (officialPosition, permissions) => ({ officialPosition, permissions });
// Mục CŨ theo chức danh (positionGrants) — chỉ còn đọc làm dự phòng
const titleGrant = (position, permissions) => ({ position, permissions });
const usr = (o = {}) => ({ _id: 'u1', username: 'u', role: 'manager', ...o });
// Cán bộ ở phòng ban có `allowed` module, chức vụ p1 được phòng ban cấp `rows`
const withGrant = (rows, allowed, extra = {}) =>
    usr({ position: { _id: 't9', name: 'CD', officialPosition: { _id: 'p1', name: 'CV' } }, department: dept(allowed, [grant('p1', rows)]), ...extra });

describe('danh sách module', () => {
    test('khoá duy nhất, mỗi module tk-* có resource Thống kê hợp lệ', () => {
        expect(new Set(MODULE_KEYS).size).toBe(MODULE_KEYS.length);
        for (const k of MODULE_KEYS) {
            const m = MODULE_BY_KEY[k];
            expect(m.label).toBeTruthy();
            if (k.startsWith('tk-')) {
                expect(m.tk && m.tk.length).toBeGreaterThan(0);
                m.tk.forEach((r) => expect(TK_RESOURCES).toContain(r));
            } else {
                expect(m.tk).toBeUndefined();
            }
        }
    });
});

describe('normalizeRows / clampRows / unknownModules', () => {
    test('bỏ module lạ, gộp trùng, C/U/D kéo theo R, bỏ dòng không quyền nào', () => {
        const r = normalizeRows([row('orders', true, false, false, false), row('orders', false, false, true, false), row('khong-co', true, true, true, true), row('jobs', false, false, false, false)]);
        expect(r).toEqual([{ module: 'orders', c: true, r: true, u: true, d: false }]);
    });
    test('clampRows giữ trong phạm vi phòng ban; allowed=null thì không giới hạn', () => {
        const rows = [row('orders', false, true, false, false), row('jobs', false, true, false, false)];
        expect(clampRows(rows, ['jobs']).map((x) => x.module)).toEqual(['jobs']);
        expect(clampRows(rows, []).map((x) => x.module)).toEqual([]);
        expect(clampRows(rows, null).length).toBe(2);
        expect(clampRows(rows, undefined).length).toBe(2);
    });
    test('unknownModules nhận ra khoá lạ', () => {
        expect(unknownModules(['orders', 'abc'])).toEqual(['abc']);
        expect(unknownModules(undefined)).toEqual([]);
    });
});

describe('findGrant / findOfficialGrant', () => {
    test('findGrant (cũ, theo chức danh): tìm theo id (chuỗi, ObjectId-like hoặc đã populate); không có thì null', () => {
        const d = dept(['orders'], undefined, [titleGrant({ _id: 'p1', toString: () => 'p1' }, [])]);
        expect(findGrant(d, 'p1')).not.toBeNull();
        expect(findGrant(d, { _id: 'p1' })).not.toBeNull();
        expect(findGrant(d, 'p2')).toBeNull();
        expect(findGrant(dept(['orders']), 'p1')).toBeNull();
        expect(findGrant(null, 'p1')).toBeNull();
        expect(findGrant(d, undefined)).toBeNull();
        expect(findGrant('chuoi-id', 'p1')).toBeNull();
    });
    test('findOfficialGrant (theo chức vụ): cùng quy tắc', () => {
        const d = dept(['orders'], [grant({ _id: 'c1', toString: () => 'c1' }, [])]);
        expect(findOfficialGrant(d, 'c1')).not.toBeNull();
        expect(findOfficialGrant(d, { _id: 'c1' })).not.toBeNull();
        expect(findOfficialGrant(d, 'c2')).toBeNull();
        expect(findOfficialGrant(dept(['orders']), 'c1')).toBeNull();
        expect(findOfficialGrant(null, 'c1')).toBeNull();
        expect(findOfficialGrant(d, undefined)).toBeNull();
    });
});

describe('effectivePermissions (3 cấp: phòng ban -> chức vụ -> tài khoản)', () => {
    test('admin luôn toàn quyền (mode full)', () => {
        const e = effectivePermissions(withGrant([], [], { role: 'admin' }));
        expect(e.mode).toBe('full');
        expect(hasModulePermission(e, 'system', 'd')).toBe(true);
    });
    test('chưa cấu hình gì -> legacy (chạy theo vai trò cũ)', () => {
        expect(effectivePermissions(usr()).mode).toBe('legacy');
        expect(effectivePermissions(null).mode).toBe('legacy');
        // phòng ban chưa chọn chức vụ của cán bộ
        expect(effectivePermissions(usr({ position: { _id: 't9', officialPosition: 'p1' }, department: dept(['orders'], [grant('p2', [row('orders', true, true, true, true)])]) })).mode).toBe('legacy');
        // cán bộ chưa có chức vụ / chưa có phòng ban
        expect(effectivePermissions(usr({ department: dept(['orders'], [grant('p1', [])]) })).mode).toBe('legacy');
        expect(effectivePermissions(usr({ position: { _id: 't9', officialPosition: 'p1' } })).mode).toBe('legacy');
        // phòng ban chọn chức vụ nhưng CHƯA tick quyền (permissions = undefined) -> vẫn legacy, không bị khoá
        expect(effectivePermissions(usr({ position: { _id: 't9', officialPosition: 'p1' }, department: dept(['orders'], [grant('p1', undefined)]) })).mode).toBe('legacy');
    });
    test('ăn theo quyền của (phòng ban, chức vụ) của mình', () => {
        const e = effectivePermissions(withGrant([row('orders', true, true, false, false)], ['orders', 'jobs']));
        expect(e.mode).toBe('custom');
        expect(e.source).toBe('position');
        expect(e.modules.orders).toEqual({ c: true, r: true, u: false, d: false });
        expect(hasModulePermission(e, 'orders', 'c')).toBe(true);
        expect(hasModulePermission(e, 'orders', 'd')).toBe(false);
        expect(hasModulePermission(e, 'jobs', 'r')).toBe(false);
    });
    test('cùng chức vụ nhưng ở phòng ban khác có quyền khác nhau', () => {
        const a = withGrant([row('orders', true, true, true, true)], ['orders', 'jobs']);
        const b = usr({ position: { _id: 't9', officialPosition: 'p1' }, department: { ...dept(['orders', 'jobs'], [grant('p1', [row('jobs', false, true, false, false)])]), _id: 'd2' } });
        expect(Object.keys(effectivePermissions(a).modules)).toEqual(['orders']);
        expect(Object.keys(effectivePermissions(b).modules)).toEqual(['jobs']);
    });
    test('chức vụ đã tick nhưng rỗng = không có quyền gì (khác với chưa cấu hình)', () => {
        const e = effectivePermissions(withGrant([], ['orders']));
        expect(e.mode).toBe('custom');
        expect(e.modules).toEqual({});
    });
    test('phòng ban giới hạn phạm vi: quyền ngoài module phòng ban được xem bị bỏ', () => {
        const e = effectivePermissions(withGrant([row('orders', false, true, false, false), row('jobs', true, true, true, true)], ['orders']));
        expect(Object.keys(e.modules)).toEqual(['orders']);
    });
    test('phòng ban chưa giới hạn module (allowedModules không phải mảng) thì không cắt', () => {
        const e = effectivePermissions(withGrant([row('orders', false, true, false, false), row('jobs', false, true, false, false)], undefined));
        expect(Object.keys(e.modules).sort()).toEqual(['jobs', 'orders']);
    });
    test('quyền riêng cũ của cán bộ (dữ liệu đã có) vẫn được tôn trọng và bị giới hạn theo phòng ban', () => {
        const base = withGrant([row('orders', false, true, false, false)], ['orders']);
        const mine = [row('jobs', true, true, true, true), row('orders', true, true, true, true)];
        const on = effectivePermissions({ ...base, customPermissions: true, permissions: mine });
        expect(on.source).toBe('user');
        expect(Object.keys(on.modules)).toEqual(['orders']);
        const off = effectivePermissions({ ...base, customPermissions: false, permissions: mine });
        expect(off.source).toBe('position');
        expect(off.modules.orders).toEqual({ c: false, r: true, u: false, d: false });
    });
    test('cấp 3: 2 tài khoản cùng chức vụ — tài khoản có quyền riêng thao tác khác, tài khoản kia theo chức vụ', () => {
        const a = withGrant([row('orders', false, true, false, false)], ['orders', 'jobs']);
        const b = { ...a, _id: 'u2', customPermissions: true, permissions: [row('orders', true, true, true, false), row('jobs', false, true, false, false)] };
        expect(effectivePermissions(a).modules).toEqual({ orders: { c: false, r: true, u: false, d: false } });
        expect(effectivePermissions(b).source).toBe('user');
        expect(effectivePermissions(b).modules).toEqual({
            orders: { c: true, r: true, u: true, d: false },
            jobs: { c: false, r: true, u: false, d: false },
        });
    });
    test('dự phòng: tài khoản chưa có quyền theo chức vụ thì dùng quyền CŨ theo chức danh (không mất quyền âm thầm)', () => {
        const d = dept(['orders', 'jobs'], [grant('c1', [row('jobs', true, true, true, true)])], [titleGrant('t1', [row('orders', false, true, false, false)])]);
        const onlyTitle = effectivePermissions(usr({ position: 't1', department: d }));
        expect(onlyTitle.source).toBe('title');
        expect(Object.keys(onlyTitle.modules)).toEqual(['orders']);
        // có quyền theo chức vụ -> chức vụ thắng, bỏ qua chức danh
        const both = effectivePermissions(usr({ position: { _id: 't1', officialPosition: 'c1' }, department: d }));
        expect(both.source).toBe('position');
        expect(Object.keys(both.modules)).toEqual(['jobs']);
        // chức vụ được phòng ban chọn nhưng CHƯA tick -> vẫn dùng dự phòng chức danh
        const d2 = dept(['orders'], [grant('c1', undefined)], [titleGrant('t1', [row('orders', false, true, false, false)])]);
        expect(effectivePermissions(usr({ position: { _id: 't1', officialPosition: 'c1' }, department: d2 })).source).toBe('title');
        // chức danh chưa populate (chỉ id) thì không suy ra được chức vụ -> legacy
        expect(effectivePermissions(usr({ position: 'c1', department: dept(['orders'], [grant('c1', [])]) })).mode).toBe('legacy');
    });
});

describe('toTkPermissions (quyền Thống kê suy từ module)', () => {
    const eff = (rows, allowed) => effectivePermissions(withGrant(rows, allowed));
    test('chỉ cấp ghi cho resource của module được cấp; đọc mọi resource khi có xem 1 màn Thống kê', () => {
        const p = toTkPermissions(eff([row('tk-entry-transport', true, true, true, false)]));
        expect(p['transport-reports']).toEqual({ c: true, r: true, u: true, d: false, a: false });
        expect(p['excavation-reports']).toEqual({ c: false, r: true, u: false, d: false, a: false });
        expect(p['devices'].c).toBe(false);
    });
    test('không có module Thống kê nào -> không có quyền gì, không vào được Thống kê', () => {
        const e = eff([row('orders', true, true, true, true)]);
        expect(canAccessThongKeCustom(e)).toBe(false);
        expect(Object.values(toTkPermissions(e)).every((x) => !x.c && !x.r && !x.u && !x.d && !x.a)).toBe(true);
    });
    test('quyền mở khoá kỳ báo cáo (a) = sửa ở "Báo cáo thống kê"', () => {
        expect(toTkPermissions(eff([row('tk-stat-report', false, true, true, false)]))['report-periods'].a).toBe(true);
        expect(toTkPermissions(eff([row('tk-stat-report', false, true, false, false)]))['report-periods'].a).toBe(false);
    });
    test('hai module chung 1 resource gộp theo OR; admin toàn quyền', () => {
        const p = toTkPermissions(eff([row('tk-matrix-996', false, true, false, false), row('tk-fuel-norm', true, true, true, false)]));
        expect(p['matrix-catalogs']).toEqual({ c: true, r: true, u: true, d: false, a: false });
        const a = toTkPermissions(effectivePermissions(usr({ role: 'admin' })));
        expect(Object.values(a).every((x) => x.c && x.r && x.u && x.d && x.a)).toBe(true);
    });
    test('phòng ban không cho xem module Thống kê thì cũng không có quyền Thống kê đó', () => {
        const e = eff([row('tk-entry-mining', true, true, true, true)], ['orders']);
        expect(canAccessThongKeCustom(e)).toBe(false);
    });
});

describe('permissionsForClient / stripPermissionFields', () => {
    test('trả chế độ + quyền cho giao diện', () => {
        const c = permissionsForClient(withGrant([row('orders', false, true, false, false)], ['orders']));
        expect(c).toMatchObject({ permissionMode: 'custom', permissionSource: 'position' });
        expect(c.permissions.orders.r).toBe(true);
        expect(permissionsForClient(usr()).permissionMode).toBe('legacy');
    });
    test('bỏ trường phân quyền khỏi body (kể cả positionGrants), giữ trường khác', () => {
        const body = { name: 'x', allowedModules: ['orders'], permissions: [], customPermissions: true, positionGrants: [], officialPositionGrants: [] };
        expect(stripPermissionFields(body)).toEqual({ name: 'x' });
    });
});

describe('Chức vụ ăn theo Chức danh (2026-11-30)', () => {
    const { officialPositionOf } = require('../services/permissions');
    test('officialPositionOf: lấy từ chức danh đã populate; chức danh chưa populate / không có -> null', () => {
        expect(officialPositionOf(usr({ position: { _id: 't1', officialPosition: 'c1' } }))).toBe('c1');
        expect(officialPositionOf(usr({ position: { _id: 't1' } }))).toBeNull();
        expect(officialPositionOf(usr({ position: 't1' }))).toBeNull();
        expect(officialPositionOf(usr())).toBeNull();
        expect(officialPositionOf(null)).toBeNull();
    });
    test('2 chức danh khác nhau gắn CÙNG chức vụ -> cùng quyền của (phòng ban, chức vụ)', () => {
        const d = dept(['orders', 'jobs'], [grant('c1', [row('orders', true, true, false, false)])]);
        const a = effectivePermissions(usr({ position: { _id: 'tA', officialPosition: 'c1' }, department: d }));
        const b = effectivePermissions(usr({ position: { _id: 'tB', officialPosition: { _id: 'c1', name: 'CV' } }, department: d }));
        expect(a.source).toBe('position');
        expect(a.modules).toEqual(b.modules);
    });
});

describe('Phạm vi dữ liệu (2026-12-08): Dữ liệu của chính người dùng / Đơn vị / Toàn bộ', () => {
    const { toTkScopes } = require('../services/permissions');
    const scoped = (module, scope) => ({ module, c: true, r: true, u: true, d: false, scope });

    test('normalizeRows giữ scope hợp lệ cho module có phạm vi, bỏ scope ở module khác / giá trị lạ, gộp trùng lấy rộng nhất', () => {
        const out = normalizeRows([
            scoped('tk-entry-transport', 'own'),
            scoped('tk-entry-transport', 'unit'),
            scoped('tk-entry-mining', 'xyz'),
            { module: 'orders', r: true, scope: 'own' },
        ]);
        const by = Object.fromEntries(out.map((r) => [r.module, r]));
        expect(by['tk-entry-transport'].scope).toBe('unit');
        expect(by['tk-entry-mining'].scope).toBeUndefined();
        expect(by.orders.scope).toBeUndefined();
    });

    test('token: phạm vi theo resource lấy từ module; chưa chọn thì Nhân viên → đơn vị, vai trò khác → toàn bộ', () => {
        const rows = [scoped('tk-entry-transport', 'own'), scoped('tk-reconciliation', 'all'), row('tk-entry-mining', false, true, false, false)];
        const emp = withGrant(rows, null, { role: 'employee' });
        expect(toTkScopes(effectivePermissions(emp), emp)).toEqual({
            'transport-reports': 'own', 'excavation-reports': 'unit', reconciliation: 'all', 'outsourced-transport-reports': 'unit',
        });
        const mgr = withGrant(rows, null, { role: 'manager' });
        expect(toTkScopes(effectivePermissions(mgr), mgr)['excavation-reports']).toBe('all');
    });

    test('Đối chiếu + Báo chuyến cùng resource → lấy phạm vi rộng nhất; admin luôn toàn bộ', () => {
        const u = withGrant([scoped('tk-reconciliation', 'own'), scoped('tk-trip-report', 'unit')], null, { role: 'employee' });
        expect(toTkScopes(effectivePermissions(u), u).reconciliation).toBe('unit');
        const adm = usr({ role: 'admin' });
        expect(Object.values(toTkScopes(effectivePermissions(adm), adm))).toEqual(['all', 'all', 'all', 'all']);
    });

    test('danh sách module: chỉ module dữ liệu chuyến có Phạm vi dữ liệu', () => {
        const keys = MODULE_KEYS.filter((k) => MODULE_BY_KEY[k].dataScope);
        expect(keys.sort()).toEqual(['tk-entry-mining', 'tk-entry-transport', 'tk-entry-transport-outsourced', 'tk-reconciliation', 'tk-trip-report']);
    });
});

describe('Phạm vi dữ liệu của PHÒNG BAN (2026-12-09): "cả phòng thống kê xem dữ liệu chuyến toàn công ty"', () => {
    const { toTkScopes } = require('../services/permissions');
    const scopesOf = (u) => toTkScopes(effectivePermissions(u), u);
    const view = (module, scope) => ({ module, c: false, r: true, u: false, d: false, scope });
    const inDept = (rows, dataScope) => {
        const u = withGrant(rows, null, { role: 'employee' });
        u.department = { ...u.department, dataScope };
        return u;
    };

    test('phòng ban chọn Toàn bộ → Nhân viên thấy toàn bộ, kể cả khi chức vụ chưa phân quyền', () => {
        const configured = inDept([view('tk-entry-transport'), view('tk-reconciliation')], 'all');
        expect(scopesOf(configured)).toEqual({ 'transport-reports': 'all', 'outsourced-transport-reports': 'all', 'excavation-reports': 'all', reconciliation: 'all' });
        const legacy = usr({ role: 'employee', department: { _id: 'd1', dataScope: 'all' } });
        expect(scopesOf(legacy)['transport-reports']).toBe('all');
    });

    test('chức vụ chọn riêng thì theo lựa chọn riêng; phòng ban không chọn thì theo vai trò', () => {
        expect(scopesOf(inDept([view('tk-entry-transport', 'own')], 'all'))['transport-reports']).toBe('own');
        expect(scopesOf(inDept([view('tk-entry-transport')], undefined))['transport-reports']).toBe('unit');
    });
});
