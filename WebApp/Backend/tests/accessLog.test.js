// Nhật ký truy cập [REQ] (services/accessLog.js): mỗi yêu cầu /api đúng 1 dòng, KHÔNG lộ mật khẩu/token.
const { EventEmitter } = require('events');
const { accessLog, redact, bodySummary, clientOf } = require('../services/accessLog');

const fakeLogger = () => { const lines = []; return { lines, log: (level, msg, meta) => lines.push({ level, msg, meta }) }; };
const fakeReqRes = ({ method = 'GET', url = '/api/orders', ua = 'Dart/3.11 (dart:io)', body, user } = {}) => {
    const req = { method, originalUrl: url, headers: { 'user-agent': ua }, body, ip: '1.2.3.4', user };
    const res = new EventEmitter(); res.statusCode = 200; res.writableFinished = false;
    return { req, res };
};

describe('redact / bodySummary', () => {
    test('che mọi trường giống bí mật, kể cả lồng nhau', () => {
        const out = redact({ username: 'a', password: 'p', newPassword: 'x', fcmToken: 't', nested: { accessToken: 'z', ok: 1 } });
        expect(out).toEqual({ username: 'a', password: '***', newPassword: '***', fcmToken: '***', nested: { accessToken: '***', ok: 1 } });
    });
    test('chuỗi dài / mảng dài / quá sâu bị cắt', () => {
        expect(redact('x'.repeat(500))).toMatch(/…\(500\)$/);
        expect(redact(Array.from({ length: 25 }, (_, i) => i))).toHaveLength(21);
        expect(JSON.stringify(redact({ a: { b: { c: { d: { e: 1 } } } } }))).toContain('[…]');
        expect(bodySummary({ big: 'y'.repeat(150), arr: Array.from({ length: 20 }, () => ({ k: 'v'.repeat(150) })) }).length).toBeLessThanOrEqual(2010);
    });
    test('thân rỗng -> không ghi', () => {
        expect(bodySummary({})).toBeUndefined();
        expect(bodySummary(undefined)).toBeUndefined();
    });
    test('app điện thoại vs web', () => {
        expect(clientOf('Dart/3.10 (dart:io)')).toBe('app');
        expect(clientOf('Mozilla/5.0 (Windows NT 10.0)')).toBe('web');
        expect(clientOf(undefined)).toBe('web');
    });
});

describe('middleware accessLog', () => {
    test('ghi 1 dòng khi trả lời xong: người dùng, app, mã, thời gian; GET không ghi thân', () => {
        const L = fakeLogger(); const { req, res } = fakeReqRes({ user: { username: 'pxvt1_minh9265', _id: 'u1', role: 'employee' } });
        const next = jest.fn();
        accessLog(L)(req, res, next);
        expect(next).toHaveBeenCalled();
        res.writableFinished = true; res.emit('finish'); res.emit('close');
        expect(L.lines).toHaveLength(1);
        const { level, msg, meta } = L.lines[0];
        expect(level).toBe('info');
        expect(msg).toMatch(/^\[REQ\] GET \/api\/orders 200 \d+ms pxvt1_minh9265 app$/);
        expect(meta).toMatchObject({ kind: 'access', status: 200, user: 'pxvt1_minh9265', uid: 'u1', role: 'employee', client: 'app' });
        expect(meta.body).toBeUndefined();
    });
    test('đăng nhập sai: warn, thân có tên đăng nhập nhưng KHÔNG có mật khẩu', () => {
        const L = fakeLogger(); const { req, res } = fakeReqRes({ method: 'POST', url: '/api/auth/login', body: { username: 'Sttt_thoa7339', password: '123456' } });
        accessLog(L)(req, res, () => {});
        res.statusCode = 404; res.writableFinished = true; res.emit('finish');
        expect(L.lines[0].level).toBe('warn');
        expect(L.lines[0].meta.body).toContain('Sttt_thoa7339');
        expect(L.lines[0].meta.body).not.toContain('123456');
        expect(JSON.stringify(L.lines)).not.toContain('123456');
    });
    test('5xx -> error; client huỷ trước khi trả lời -> 499', () => {
        const L = fakeLogger();
        const a = fakeReqRes(); accessLog(L)(a.req, a.res, () => {}); a.res.statusCode = 500; a.res.writableFinished = true; a.res.emit('finish');
        const b = fakeReqRes(); accessLog(L)(b.req, b.res, () => {}); b.res.emit('close');
        expect(L.lines.map((l) => l.level)).toEqual(['error', 'warn']);
        expect(L.lines[1].meta.status).toBe(499);
        expect(L.lines[1].msg).toContain('client huỷ');
    });
    test('không phải /api -> bỏ qua', () => {
        const L = fakeLogger(); const { req, res } = fakeReqRes({ url: '/uploads/a.png' });
        accessLog(L)(req, res, () => {}); res.emit('finish');
        expect(L.lines).toHaveLength(0);
    });
});
