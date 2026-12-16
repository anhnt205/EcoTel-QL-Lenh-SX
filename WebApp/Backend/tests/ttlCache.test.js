// Bộ nhớ đệm ngắn hạn dùng cho GET /api/devices (services/ttlCache.js) — lỗi thật 2026-12-16: bảng "lệnh mới nhất mỗi xe"
// quét ~600k lệnh mỗi lần gọi, ~20 lần/phút -> MongoDB prod quá tải, app báo "Kết nối quá hạn".
const { makeTtlCache } = require('../services/ttlCache');

describe('makeTtlCache', () => {
    test('trong thời hạn chỉ tính 1 lần; quá hạn thì tính lại', async () => {
        let t = 1000;
        const loader = jest.fn(async () => ({ n: loader.mock.calls.length }));
        const get = makeTtlCache(loader, 30000, () => t);
        expect(await get()).toEqual({ n: 1 });
        t += 29999;
        expect(await get()).toEqual({ n: 1 });
        expect(loader).toHaveBeenCalledTimes(1);
        t += 2;
        expect(await get()).toEqual({ n: 2 });
        expect(loader).toHaveBeenCalledTimes(2);
    });

    test('nhiều request cùng lúc chỉ chạy 1 lần tính (chia nhau 1 promise)', async () => {
        let resolve;
        const loader = jest.fn(() => new Promise((r) => { resolve = r; }));
        const get = makeTtlCache(loader, 30000);
        const a = get();
        const b = get();
        const c = get();
        await new Promise((r) => setImmediate(r)); // loader chạy ở microtask kế tiếp
        resolve('ket-qua');
        expect(await Promise.all([a, b, c])).toEqual(['ket-qua', 'ket-qua', 'ket-qua']);
        expect(loader).toHaveBeenCalledTimes(1);
    });

    test('lỗi không bị nhớ: lần sau tính lại, và lỗi vẫn được trả cho người gọi', async () => {
        const loader = jest.fn()
            .mockRejectedValueOnce(new Error('db loi'))
            .mockResolvedValueOnce('ok');
        const get = makeTtlCache(loader, 30000);
        await expect(get()).rejects.toThrow('db loi');
        expect(await get()).toBe('ok');
        expect(loader).toHaveBeenCalledTimes(2);
    });

    test('clear() buộc tính lại ngay', async () => {
        const loader = jest.fn().mockResolvedValueOnce(1).mockResolvedValueOnce(2);
        const get = makeTtlCache(loader, 30000);
        expect(await get()).toBe(1);
        get.clear();
        expect(await get()).toBe(2);
    });
});

// Lỗi thật 2026-12-16 16:40: script sửa file dùng String.replace với chuỗi có "$$ROOT" -> JS đổi "$$" thành "$" ("$ROOT"
// là đường dẫn trường không tồn tại) -> latestOrder rỗng -> GET /api/devices trả 500 cho mọi người trên bản thật (jest không bắt được).
describe('device.routes.js: bảng người lái dùng $$ROOT đúng', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../routes/device.routes.js'), 'utf8');
    test('có $first: "$$ROOT" và không có "$ROOT" (một dấu $)', () => {
        expect(src).toMatch(/\$first: "\$\$ROOT"/);
        expect(src).not.toMatch(/"\$ROOT"/);
    });
});
