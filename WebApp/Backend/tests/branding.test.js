const { sanitizeBranding, toPublicBranding, MAX_LOGO_CHARS, MAX_BANNER_CHARS } = require('../utils/branding');

const PNG = 'data:image/png;base64,iVBORw0KGgo=';

describe('sanitizeBranding', () => {
    test('body rỗng -> không đổi gì, không lỗi', () => {
        expect(sanitizeBranding({})).toEqual({ errors: [], changes: {} });
        expect(sanitizeBranding(undefined)).toEqual({ errors: [], changes: {} });
    });

    test('nhận giá trị hợp lệ và chuẩn hoá (cắt khoảng trắng, màu chữ thường)', () => {
        const { errors, changes } = sanitizeBranding({
            softwareName: '  Điều phối thiết bị  ',
            companyName: 'Công ty ABC',
            primaryColor: '#1D6FF2',
            logo: PNG,
        });
        expect(errors).toEqual([]);
        expect(changes).toEqual({
            softwareName: 'Điều phối thiết bị',
            companyName: 'Công ty ABC',
            primaryColor: '#1d6ff2',
            logo: PNG,
        });
    });

    test('chuỗi rỗng hoặc null -> xoá về mặc định', () => {
        const { errors, changes } = sanitizeBranding({ softwareName: '', companyName: null, primaryColor: '', logo: null });
        expect(errors).toEqual([]);
        expect(changes).toEqual({ softwareName: '', companyName: '', primaryColor: '', logo: '' });
    });

    test('khoá vắng mặt thì giữ nguyên (không nằm trong changes)', () => {
        const { changes } = sanitizeBranding({ companyName: 'X' });
        expect(Object.keys(changes)).toEqual(['companyName']);
    });

    test.each(['red', '#fff', '#12345', '#gggggg', 123])('từ chối màu sai: %p', (bad) => {
        const { errors } = sanitizeBranding({ primaryColor: bad });
        expect(errors).toHaveLength(1);
    });

    test('từ chối logo không phải ảnh cho phép (html, javascript, http)', () => {
        for (const bad of ['data:text/html;base64,PGgxPg==', 'javascript:alert(1)', 'http://x/y.png', 'data:image/png;base64,@@@', 42]) {
            expect(sanitizeBranding({ logo: bad }).errors).toHaveLength(1);
        }
    });

    test('từ chối logo quá lớn', () => {
        const huge = 'data:image/png;base64,' + 'A'.repeat(MAX_LOGO_CHARS);
        expect(sanitizeBranding({ logo: huge }).errors).toHaveLength(1);
    });

    test('từ chối tên quá dài và kiểu dữ liệu sai', () => {
        expect(sanitizeBranding({ softwareName: 'a'.repeat(121) }).errors).toHaveLength(1);
        expect(sanitizeBranding({ companyName: 'a'.repeat(161) }).errors).toHaveLength(1);
        expect(sanitizeBranding({ companyName: { $ne: null } }).errors).toHaveLength(1);
    });
});

describe('toPublicBranding', () => {
    test('không bao giờ trả nội dung logo, chỉ có cờ và phiên bản', () => {
        const out = toPublicBranding({ logo: PNG, logoUpdatedAt: 1700000000000, softwareName: 'A' });
        expect(out).toEqual({ softwareName: 'A', companyName: '', primaryColor: '', hasLogo: true, logoVersion: 1700000000000, hasBanner: false, bannerVersion: null, bannerScale: 100, overviewMode: 'dark' });
        expect(JSON.stringify(out)).not.toContain('base64');
    });

    test('chưa cấu hình thì toàn giá trị rỗng', () => {
        expect(toPublicBranding(undefined)).toEqual({ softwareName: '', companyName: '', primaryColor: '', hasLogo: false, logoVersion: null, hasBanner: false, bannerVersion: null, bannerScale: 100, overviewMode: 'dark' });
    });

    test('ảnh nền banner: chỉ trả cờ + phiên bản, không trả nội dung ảnh', () => {
        const out = toPublicBranding({ banner: JPG, bannerUpdatedAt: 1700000000001 });
        expect(out.hasBanner).toBe(true);
        expect(out.bannerVersion).toBe(1700000000001);
        expect(JSON.stringify(out)).not.toContain('base64');
    });
});

const JPG = 'data:image/jpeg;base64,/9j/4AAQSkZJRgABAQ==';

describe('sanitizeBranding: ảnh nền banner (2026-12-05)', () => {
    test('nhận PNG/JPEG/WEBP hợp lệ', () => {
        expect(sanitizeBranding({ banner: JPG })).toEqual({ errors: [], changes: { banner: JPG } });
        expect(sanitizeBranding({ banner: PNG }).errors).toEqual([]);
        expect(sanitizeBranding({ banner: 'data:image/webp;base64,UklGRg==' }).errors).toEqual([]);
    });
    test('rỗng/null -> xoá (về ảnh mặc định); vắng mặt -> không đổi', () => {
        expect(sanitizeBranding({ banner: null }).changes).toEqual({ banner: '' });
        expect(sanitizeBranding({ banner: '' }).changes).toEqual({ banner: '' });
        expect(sanitizeBranding({ softwareName: 'A' }).changes).toEqual({ softwareName: 'A' });
    });
    test('từ chối SVG, GIF, html, javascript, đường dẫn http', () => {
        for (const bad of ['data:image/svg+xml;base64,PHN2Zz4=', 'data:image/gif;base64,R0lGODlh', 'data:text/html;base64,PGgxPg==', 'javascript:alert(1)', 'http://x/y.png']) {
            expect(sanitizeBranding({ banner: bad }).errors).toHaveLength(1);
        }
    });
    test('từ chối ảnh quá lớn và kiểu dữ liệu sai', () => {
        expect(sanitizeBranding({ banner: 'data:image/jpeg;base64,' + 'A'.repeat(MAX_BANNER_CHARS) }).errors).toHaveLength(1);
        expect(sanitizeBranding({ banner: { $ne: null } }).errors).toHaveLength(1);
    });
});

describe('độ cao banner (bannerScale, 0..100, 0 = ẩn)', () => {
    test('nhận số nguyên 0..100; null/rỗng -> 100 (mặc định); vắng mặt -> không đổi', () => {
        expect(sanitizeBranding({ bannerScale: 0 })).toEqual({ errors: [], changes: { bannerScale: 0 } });
        expect(sanitizeBranding({ bannerScale: 65 }).changes).toEqual({ bannerScale: 65 });
        expect(sanitizeBranding({ bannerScale: 100 }).changes).toEqual({ bannerScale: 100 });
        expect(sanitizeBranding({ bannerScale: null }).changes).toEqual({ bannerScale: 100 });
        expect(sanitizeBranding({ bannerScale: '' }).changes).toEqual({ bannerScale: 100 });
        expect(sanitizeBranding({ companyName: 'X' }).changes).not.toHaveProperty('bannerScale');
    });
    test.each([-1, 101, 50.5, '50', NaN, {}, [] ])('từ chối giá trị sai: %p', (bad) => {
        expect(sanitizeBranding({ bannerScale: bad }).errors).toHaveLength(1);
    });
    test('toPublicBranding: chưa đặt hoặc giá trị hỏng -> 100; đã đặt (kể cả 0) -> đúng giá trị', () => {
        expect(toPublicBranding({}).bannerScale).toBe(100);
        expect(toPublicBranding({ bannerScale: 0 }).bannerScale).toBe(0);
        expect(toPublicBranding({ bannerScale: 40 }).bannerScale).toBe(40);
        expect(toPublicBranding({ bannerScale: 'abc' }).bannerScale).toBe(100);
        expect(toPublicBranding({ bannerScale: 500 }).bannerScale).toBe(100);
    });
});

describe('nền mặc định trang Tổng quan (overviewMode)', () => {
    test('nhận dark/light; null/rỗng -> dark; vắng mặt -> không đổi', () => {
        expect(sanitizeBranding({ overviewMode: 'light' }).changes).toEqual({ overviewMode: 'light' });
        expect(sanitizeBranding({ overviewMode: 'dark' }).changes).toEqual({ overviewMode: 'dark' });
        expect(sanitizeBranding({ overviewMode: null }).changes).toEqual({ overviewMode: 'dark' });
        expect(sanitizeBranding({ overviewMode: '' }).changes).toEqual({ overviewMode: 'dark' });
        expect(sanitizeBranding({ companyName: 'X' }).changes).not.toHaveProperty('overviewMode');
    });
    test.each(['blue', 1, true, {}, 'DARK'])('từ chối giá trị sai: %p', (bad) => {
        expect(sanitizeBranding({ overviewMode: bad }).errors).toHaveLength(1);
    });
    test('toPublicBranding: chưa đặt hoặc hỏng -> dark', () => {
        expect(toPublicBranding({}).overviewMode).toBe('dark');
        expect(toPublicBranding({ overviewMode: 'light' }).overviewMode).toBe('light');
        expect(toPublicBranding({ overviewMode: 'x' }).overviewMode).toBe('dark');
    });
});
