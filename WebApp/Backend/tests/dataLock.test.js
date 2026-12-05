// Hệ thống > Khóa dữ liệu: cấu hình chạy được đổi, mở khoá từng lệnh có thời hạn, kiểm tra dữ liệu gửi lên.
const cfg = require('../services/dataLockConfig');
const { isFreezeEnabled } = require('../services/freezeConfig');
const { isEditWindowOpen, isUnlockedByAdmin, frozenEditDecision, editWindowHours } = require('../services/orderSnapshot');
const { reportLockDecision } = require('../services/reportLock');
const { sanitizeConfig, sanitizeUnlock, MAX_HOURS, MAX_UNLOCK_HOURS, DEFAULT_UNLOCK_HOURS } = require('../utils/dataLockValidate');

jest.mock('../models/Order', () => ({}));
jest.mock('../models/Report', () => ({}));
jest.mock('../models/ShiftReport', () => ({}));

const H = 3600 * 1000;
const now = Date.parse('2026-12-05T10:00:00Z');
const done = (hoursAgo, extra = {}) => ({ status: 'completed', endTime: new Date(now - hoursAgo * H), ...extra });

beforeEach(() => {
    cfg.resetConfig();
    delete process.env.ORDER_FREEZE_ENABLED;
    delete process.env.ORDER_EDIT_WINDOW_HOURS;
});
afterAll(() => cfg.resetConfig());

describe('dataLockConfig: thứ tự ưu tiên giao diện > biến môi trường > mặc định', () => {
    test('mặc định: khoá TẮT, 48 giờ', () => {
        expect(cfg.effectiveEnabled()).toBe(false);
        expect(cfg.effectiveHours()).toBe(48);
        expect(cfg.enabledSource()).toBe('env');
    });
    test('biến môi trường được dùng khi admin chưa đặt', () => {
        process.env.ORDER_FREEZE_ENABLED = 'true';
        process.env.ORDER_EDIT_WINDOW_HOURS = '72';
        expect(isFreezeEnabled()).toBe(true);
        expect(editWindowHours()).toBe(72);
    });
    test('giá trị admin đặt thắng biến môi trường, và null trả về env/mặc định', () => {
        process.env.ORDER_FREEZE_ENABLED = 'true';
        cfg.setConfig({ enabled: false, hours: 24 });
        expect(isFreezeEnabled()).toBe(false);
        expect(editWindowHours()).toBe(24);
        expect(cfg.enabledSource()).toBe('setting');
        cfg.setConfig({ enabled: null, hours: null });
        expect(isFreezeEnabled()).toBe(true);
        expect(editWindowHours()).toBe(48);
    });
    test('đổi số giờ có hiệu lực ngay cho quyết định khoá', () => {
        const o = done(60);
        expect(isEditWindowOpen(o, now)).toBe(false); // 48h mặc định
        cfg.setConfig({ hours: 72 });
        expect(isEditWindowOpen(o, now)).toBe(true);
    });
});

describe('mở khoá từng lệnh có thời hạn (unlockedUntil)', () => {
    test('isUnlockedByAdmin: chỉ khi còn hạn', () => {
        expect(isUnlockedByAdmin({ unlockedUntil: new Date(now + H) }, now)).toBe(true);
        expect(isUnlockedByAdmin({ unlockedUntil: new Date(now - H) }, now)).toBe(false);
        expect(isUnlockedByAdmin({ unlockedUntil: null }, now)).toBe(false);
        expect(isUnlockedByAdmin({}, now)).toBe(false);
    });
    test('lệnh quá 48h nhưng đang được mở khoá: sửa được (không 409), bản chụp chụp lại đúng phần sửa', () => {
        const order = done(500, { unlockedUntil: new Date(now + 5 * H), assistants: [] });
        const d = frozenEditDecision(order, { assistants: ['5f0000000000000000000001'] }, { now });
        expect(d.blocked).toBe(false);
        expect(d.inWindow).toBe(true);
        expect(d.editKeys).toEqual(['assistants']);
    });
    test('hết hạn mở khoá thì khoá lại (409 expired)', () => {
        const order = done(500, { unlockedUntil: new Date(now - 1 * H), assistants: [] });
        const d = frozenEditDecision(order, { assistants: ['5f0000000000000000000001'] }, { now });
        expect(d.blocked).toBe(true);
        expect(d.reason).toBe('expired');
    });
    test('mở khoá KHÔNG cho mở lại lệnh hoặc đổi giờ kết thúc', () => {
        const order = done(500, { unlockedUntil: new Date(now + 5 * H) });
        expect(frozenEditDecision(order, {}, { now, status: 'pending' }).reason).toBe('reopen');
        expect(frozenEditDecision(order, { endTime: new Date(now) }, { now }).reason).toBe('endTime');
    });
    test('báo chuyến / báo công của lệnh đang mở khoá cũng sửa được', () => {
        const order = done(500, { unlockedUntil: new Date(now + 5 * H) });
        expect(reportLockDecision(order, { now })).toEqual({ locked: false, blocked: false });
        expect(reportLockDecision(done(500), { now }).blocked).toBe(true);
    });
});

describe('sanitizeConfig / sanitizeUnlock', () => {
    test('cấu hình hợp lệ, null = về mặc định, vắng = giữ nguyên', () => {
        expect(sanitizeConfig({ enabled: true, hours: 48 })).toEqual({ errors: [], changes: { enabled: true, hours: 48 } });
        expect(sanitizeConfig({ enabled: null, hours: null }).changes).toEqual({ enabled: null, hours: null });
        expect(sanitizeConfig({}).changes).toEqual({});
        expect(sanitizeConfig(undefined).errors).toEqual([]);
    });
    test('từ chối giờ không nguyên / ngoài khoảng / sai kiểu', () => {
        for (const hours of [0, -5, 1.5, MAX_HOURS + 1, '48', NaN]) expect(sanitizeConfig({ hours }).errors).toHaveLength(1);
        expect(sanitizeConfig({ enabled: 'true' }).errors).toHaveLength(1);
    });
    test('mở khoá: mặc định 24 giờ, giới hạn 1..168, lý do tối đa 300 ký tự', () => {
        expect(sanitizeUnlock({})).toEqual({ errors: [], hours: DEFAULT_UNLOCK_HOURS, reason: '' });
        expect(sanitizeUnlock({ hours: 72, reason: '  bổ sung báo công  ' })).toEqual({ errors: [], hours: 72, reason: 'bổ sung báo công' });
        for (const hours of [0, MAX_UNLOCK_HOURS + 1, 2.5, '24']) expect(sanitizeUnlock({ hours }).errors).toHaveLength(1);
        expect(sanitizeUnlock({ reason: 'a'.repeat(301) }).errors).toHaveLength(1);
        expect(sanitizeUnlock({ reason: { $ne: 1 } }).errors).toHaveLength(1);
    });
});
