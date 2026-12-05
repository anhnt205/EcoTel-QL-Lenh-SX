// Khoá báo chuyến / báo công theo lệnh (services/reportLock.js). Công tắc chốt lệnh BẬT khi thử.
process.env.ORDER_FREEZE_ENABLED = 'true';

const mockFind = { order: null, report: null, shift: null };
const mockChain = (key) => ({ findById: jest.fn(() => ({ select: () => ({ lean: async () => mockFind[key] }) })) });
jest.mock('../models/Order', () => mockChain('order'));
jest.mock('../models/Report', () => mockChain('report'));
jest.mock('../models/ShiftReport', () => mockChain('shift'));

const {
    reportLockDecision,
    wantsUnlock,
    rejectIfOrderLocked,
    rejectIfReportLocked,
    rejectIfShiftReportLocked,
    LOCK_MESSAGE,
} = require('../services/reportLock');

const H = 3600 * 1000;
const now = Date.parse('2026-12-05T10:00:00Z');
const done = (hoursAgo, extra = {}) => ({ status: 'completed', endTime: new Date(now - hoursAgo * H), ...extra });

const mkRes = () => {
    const res = { code: null, body: null };
    res.status = (c) => { res.code = c; return res; };
    res.send = (b) => { res.body = b; return res; };
    return res;
};
const mkReq = (role = 'manager', extra = {}) => ({ user: { role, username: 'u' }, body: {}, query: {}, logger: { warn: jest.fn() }, ...extra });

describe('reportLockDecision', () => {
    test('lệnh hoàn thành trong 48h: không khoá', () => {
        expect(reportLockDecision(done(10), { now })).toEqual({ locked: false, blocked: false });
        expect(reportLockDecision(done(47.9), { now }).blocked).toBe(false);
    });
    test('lệnh hoàn thành quá 48h: khoá', () => {
        expect(reportLockDecision(done(49), { now })).toEqual({ locked: true, blocked: true });
    });
    test('lệnh chưa hoàn thành (kể cả endTime cũ): không khoá', () => {
        expect(reportLockDecision({ status: 'in_progress', endTime: new Date(now - 500 * H) }, { now }).locked).toBe(false);
        expect(reportLockDecision({ status: 'pending' }, { now }).locked).toBe(false);
        expect(reportLockDecision(null, { now }).locked).toBe(false);
    });
    test('hoàn thành mà thiếu endTime: coi như quá hạn (khoá) — cùng quy tắc khoá lệnh', () => {
        expect(reportLockDecision({ status: 'completed' }, { now }).locked).toBe(true);
    });
    test('admin ép: vẫn locked nhưng không blocked', () => {
        expect(reportLockDecision(done(100), { now, adminForce: true })).toEqual({ locked: true, blocked: false });
    });
});

describe('wantsUnlock: chỉ admin, máy chủ tự kiểm vai trò', () => {
    test('admin + body/query', () => {
        expect(wantsUnlock(mkReq('admin', { body: { forceEditFrozen: true } }))).toBe(true);
        expect(wantsUnlock(mkReq('admin', { query: { forceEditFrozen: 'true' } }))).toBe(true);
    });
    test('manager/dispatcher/employee gửi cờ cũng không được', () => {
        ['manager', 'dispatcher', 'employee'].forEach((r) => expect(wantsUnlock(mkReq(r, { body: { forceEditFrozen: true } }))).toBe(false));
    });
    test('admin không gửi cờ hoặc gửi giá trị khác true', () => {
        expect(wantsUnlock(mkReq('admin'))).toBe(false);
        expect(wantsUnlock(mkReq('admin', { body: { forceEditFrozen: 'yes' } }))).toBe(false);
    });
});

describe('rejectIfOrderLocked / rejectIfReportLocked / rejectIfShiftReportLocked', () => {
    beforeEach(() => { mockFind.order = null; mockFind.report = null; mockFind.shift = null; });

    test('lệnh khoá: trả 409 expired kèm thông báo, báo "đã chặn"', async () => {
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 100 * H) };
        const res = mkRes();
        expect(await rejectIfOrderLocked(mkReq('employee'), res, 'o1')).toBe(true);
        expect(res.code).toBe(409);
        expect(res.body.reason).toBe('expired');
        expect(res.body.message).toBe(LOCK_MESSAGE);
    });
    test('lệnh khoá + admin ép: cho qua', async () => {
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 100 * H) };
        const res = mkRes();
        expect(await rejectIfOrderLocked(mkReq('admin', { body: { forceEditFrozen: true } }), res, 'o1')).toBe(false);
        expect(res.code).toBe(null);
    });
    test('lệnh khoá + manager gửi cờ ép: vẫn chặn', async () => {
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 100 * H) };
        const res = mkRes();
        expect(await rejectIfOrderLocked(mkReq('manager', { body: { forceEditFrozen: true } }), res, 'o1')).toBe(true);
    });
    test('lệnh đang thực hiện / hoàn thành trong hạn / không tìm thấy lệnh: cho qua', async () => {
        const res = mkRes();
        mockFind.order = { status: 'in_progress', endTime: null };
        expect(await rejectIfOrderLocked(mkReq(), res, 'o1')).toBe(false);
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 2 * H) };
        expect(await rejectIfOrderLocked(mkReq(), res, 'o1')).toBe(false);
        mockFind.order = null;
        expect(await rejectIfOrderLocked(mkReq(), res, 'o1')).toBe(false);
        expect(await rejectIfOrderLocked(mkReq(), res, undefined)).toBe(false);
    });
    test('từ id chuyến / id báo cáo ca: tra lệnh rồi quyết định', async () => {
        mockFind.report = { orderId: 'o1' };
        mockFind.shift = { orderId: 'o1' };
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 100 * H) };
        expect(await rejectIfReportLocked(mkReq(), mkRes(), 'r1')).toBe(true);
        expect(await rejectIfShiftReportLocked(mkReq(), mkRes(), 's1')).toBe(true);
        mockFind.order = { status: 'in_progress' };
        expect(await rejectIfReportLocked(mkReq(), mkRes(), 'r1')).toBe(false);
        mockFind.report = null; // không có chuyến: để route trả 404 như trước
        expect(await rejectIfReportLocked(mkReq(), mkRes(), 'rX')).toBe(false);
    });
});

describe('công tắc TẮT: không kiểm tra gì (như bản main)', () => {
    test('ORDER_FREEZE_ENABLED không đặt -> luôn cho qua kể cả lệnh khoá', async () => {
        process.env.ORDER_FREEZE_ENABLED = '';
        mockFind.order = { status: 'completed', endTime: new Date(Date.now() - 500 * H) };
        expect(await rejectIfOrderLocked(mkReq('employee'), mkRes(), 'o1')).toBe(false);
        process.env.ORDER_FREEZE_ENABLED = 'true';
    });
});
