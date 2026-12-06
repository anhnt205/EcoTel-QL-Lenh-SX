// Lỗi thật 2026-12-06: bàn phím điện thoại tự viết hoa chữ đầu ("Sttt_thoa7339") -> "Không tìm thấy người dùng",
// người dùng thử 4–6 lần. DB thật: 3.254 tài khoản, 0 cặp trùng khi bỏ hoa/thường.
const { findUserForLogin, escapeRegex } = require('../services/loginLookup');

// User giả: findOne khớp đúng, find + regex (limit 2)
const fakeUser = (names) => {
    const docs = names.map((username) => ({ username }));
    const calls = [];
    const query = (result) => ({ result, limit() { return this; }, then: (ok, ko) => Promise.resolve(result).then(ok, ko) });
    return {
        calls,
        findOne(filter) { calls.push(['findOne', filter]); return query(docs.find((d) => d.username === filter.username) || null); },
        find(filter) { calls.push(['find', filter]); return query(docs.filter((d) => filter.username.test(d.username)).slice(0, 2)); },
    };
};

describe('findUserForLogin', () => {
    test('khớp đúng như cũ, không tra thêm', async () => {
        const U = fakeUser(['sttt_thoa7339']);
        expect((await findUserForLogin(U, 'sttt_thoa7339')).username).toBe('sttt_thoa7339');
        expect(U.calls.map((c) => c[0])).toEqual(['findOne']);
    });
    test('tự viết hoa chữ đầu / thêm khoảng trắng -> vẫn đăng nhập được', async () => {
        const U = fakeUser(['sttt_thoa7339', 'ckcd_bac8422']);
        expect((await findUserForLogin(U, 'Sttt_thoa7339')).username).toBe('sttt_thoa7339');
        expect((await findUserForLogin(U, ' CKCD_BAC8422 ')).username).toBe('ckcd_bac8422');
    });
    test('tài khoản có chữ hoa vẫn đăng nhập bằng chữ thường', async () => {
        const U = fakeUser(['Admin_HN']);
        expect((await findUserForLogin(U, 'admin_hn')).username).toBe('Admin_HN');
    });
    test('trùng khi bỏ hoa/thường -> không đoán (null)', async () => {
        const U = fakeUser(['abc', 'ABC']);
        expect(await findUserForLogin(U, 'Abc')).toBeNull();
        expect((await findUserForLogin(U, 'ABC')).username).toBe('ABC'); // khớp đúng vẫn ưu tiên
    });
    test('không có / rỗng / ký tự regex / kiểu đối tượng -> null, không khớp bừa', async () => {
        const U = fakeUser(['pxvt1_minh9265', 'a.c']);
        expect(await findUserForLogin(U, 'khongco')).toBeNull();
        expect(await findUserForLogin(U, '   ')).toBeNull();
        expect(await findUserForLogin(U, 'pxvt1_.*')).toBeNull(); // .* không thành ký tự đại diện
        expect(await findUserForLogin(U, 'abc')).toBeNull(); // "." không khớp "b"
        expect(await findUserForLogin(U, { $ne: null })).toBeNull(); // chặn đăng nhập bằng truy vấn đối tượng
        expect(await findUserForLogin(U, undefined)).toBeNull();
        expect(escapeRegex('a.b*c')).toBe('a\\.b\\*c');
    });
    test('populate qua decorate được áp cho cả 2 lần tra', async () => {
        const U = fakeUser(['sttt_thoa7339']);
        const seen = [];
        await findUserForLogin(U, 'STTT_thoa7339', (q) => { seen.push(q); return q; });
        expect(seen).toHaveLength(2);
    });
});
