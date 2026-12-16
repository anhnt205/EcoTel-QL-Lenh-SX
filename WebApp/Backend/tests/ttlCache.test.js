// Bộ nhớ đệm ngắn hạn dùng cho GET /api/devices (services/ttlCache.js) — lỗi thật 2026-12-16: bảng "lệnh mới nhất mỗi xe"
// quét ~600k lệnh mỗi lần gọi, ~20 lần/phút -> MongoDB prod quá tải, app báo "Kết nối quá hạn".
const { makeTtlCache } = require('../services/ttlCache');

const tick = () => new Promise((r) => setImmediate(r));

describe('makeTtlCache', () => {
    test('trong thời hạn chỉ tính 1 lần', async () => {
        let t = 1000;
        const loader = jest.fn(async () => ({ n: loader.mock.calls.length }));
        const get = makeTtlCache(loader, 30000, { now: () => t });
        expect(await get()).toEqual({ n: 1 });
        t += 29999;
        expect(await get()).toEqual({ n: 1 });
        expect(loader).toHaveBeenCalledTimes(1);
    });

    test('nhiều request cùng lúc khi chưa có số chỉ chạy 1 lần tính (chia nhau 1 promise)', async () => {
        let resolve;
        const loader = jest.fn(() => new Promise((r) => { resolve = r; }));
        const get = makeTtlCache(loader, 30000);
        const a = get();
        const b = get();
        const c = get();
        await tick(); // loader chạy ở microtask kế tiếp
        resolve('ket-qua');
        expect(await Promise.all([a, b, c])).toEqual(['ket-qua', 'ket-qua', 'ket-qua']);
        expect(loader).toHaveBeenCalledTimes(1);
    });

    test('quá hạn: trả NGAY số cũ (không chờ) và tính lại ngầm; lần sau thấy số mới', async () => {
        let t = 0;
        let resolve2;
        const loader = jest.fn()
            .mockResolvedValueOnce('cu')
            .mockImplementationOnce(() => new Promise((r) => { resolve2 = r; }));
        const get = makeTtlCache(loader, 30000, { now: () => t });
        expect(await get()).toBe('cu');
        t += 31000;
        expect(await get()).toBe('cu'); // không bị chặn dù lần tính mới chưa xong
        await tick();
        expect(loader).toHaveBeenCalledTimes(2);
        // đang tính ngầm: các lần gọi tiếp theo không mở thêm lần tính nào
        expect(await get()).toBe('cu');
        expect(loader).toHaveBeenCalledTimes(2);
        resolve2('moi');
        await tick();
        expect(await get()).toBe('moi');
    });

    test('quá cũ (quá maxStaleMs) thì bắt chờ số mới', async () => {
        let t = 0;
        const loader = jest.fn().mockResolvedValueOnce('cu').mockResolvedValueOnce('moi');
        const get = makeTtlCache(loader, 1000, { now: () => t, maxStaleMs: 5000 });
        expect(await get()).toBe('cu');
        t += 6000;
        expect(await get()).toBe('moi');
    });

    test('tính lại ngầm bị lỗi: vẫn trả số cũ, KHÔNG tính lại ngay (nghỉ errorBackoffMs), hết nghỉ thì thử lại', async () => {
        let t = 0;
        const onError = jest.fn();
        const loader = jest.fn()
            .mockResolvedValueOnce('cu')
            .mockRejectedValueOnce(new Error('db loi'))
            .mockResolvedValueOnce('moi');
        const get = makeTtlCache(loader, 1000, { now: () => t, errorBackoffMs: 5000, onError });
        expect(await get()).toBe('cu');
        t += 2000;
        expect(await get()).toBe('cu');
        await tick();
        expect(loader).toHaveBeenCalledTimes(2);
        expect(onError).toHaveBeenCalledTimes(1);
        t += 1000; // còn trong thời gian nghỉ
        expect(await get()).toBe('cu');
        await tick();
        expect(loader).toHaveBeenCalledTimes(2);
        t += 5000; // hết nghỉ
        expect(await get()).toBe('cu');
        await tick();
        expect(loader).toHaveBeenCalledTimes(3);
        expect(await get()).toBe('moi');
    });

    test('chưa có số nào mà tính lỗi: trả lỗi; trong thời gian nghỉ không tính lại; hết nghỉ thì tính lại', async () => {
        let t = 0;
        const loader = jest.fn()
            .mockRejectedValueOnce(new Error('db loi'))
            .mockResolvedValueOnce('ok');
        const get = makeTtlCache(loader, 30000, { now: () => t, errorBackoffMs: 5000 });
        await expect(get()).rejects.toThrow('db loi');
        t += 1000;
        await expect(get()).rejects.toThrow('db loi');
        expect(loader).toHaveBeenCalledTimes(1);
        t += 5000;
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
describe('device.routes.js: bảng người lái dùng $$ROOT đúng và không vỡ khi thiếu latestOrder', () => {
    const src = require('fs').readFileSync(require('path').join(__dirname, '../routes/device.routes.js'), 'utf8');
    test('có $first: "$$ROOT" và không có "$ROOT" (một dấu $)', () => {
        expect(src).toMatch(/\$first: "\$\$ROOT"/);
        expect(src).not.toMatch(/"\$ROOT"/);
    });
    test('đọc item.latestOrder?.status (không vỡ khi nhóm thiếu latestOrder)', () => {
        expect(src).toMatch(/item\.latestOrder\?\.status/);
    });
});

describe('makeTtlCache: clear() trong lúc đang tính', () => {
    test('kết quả của lần tính bắt đầu TRƯỚC clear() không được ghi đè (không để số cũ sống lại)', async () => {
        let resolveCu;
        const loader = jest.fn()
            .mockImplementationOnce(() => new Promise((r) => { resolveCu = r; }))
            .mockResolvedValueOnce('moi');
        const get = makeTtlCache(loader, 30000);
        const p = get(); // đang tính (dữ liệu thời điểm cũ)
        await tick();
        get.clear(); // dữ liệu vừa đổi
        const sau = await get(); // phải tính lại, KHÔNG dùng lại promise cũ
        expect(sau).toBe('moi');
        resolveCu('cu'); // lần tính cũ xong muộn
        await p;
        await tick();
        expect(await get()).toBe('moi'); // vẫn là số mới
        expect(loader).toHaveBeenCalledTimes(2);
    });
});

describe('makeKeyedTtlCache', () => {
    const { makeKeyedTtlCache } = require('../services/ttlCache');
    test('mỗi khoá một bản, cùng khoá chỉ tính 1 lần, quá maxKeys bỏ khoá cũ nhất', async () => {
        const loader = jest.fn(async (k) => 'v-' + k);
        const get = makeKeyedTtlCache(loader, 30000, { maxKeys: 2 });
        expect(await get('a')).toBe('v-a');
        expect(await get('a')).toBe('v-a');
        expect(await get('b')).toBe('v-b');
        expect(loader).toHaveBeenCalledTimes(2);
        await get('c'); // bỏ 'a'
        await get('a');
        expect(loader).toHaveBeenCalledTimes(4);
    });
});
