// Báo cáo năng suất PXVT từ Google Sheet: tách CSV, đọc số kiểu Việt Nam, bộ đệm, đồng bộ thủ công, route.
const mockGet = jest.fn();
jest.mock('../middleware/auth.middleware', () => ({ verifyToken: (req, res, next) => { req.user = { role: 'employee' }; next(); } }));
// Route dùng service giả (mockGet); các test service/parse dùng bản thật qua requireActual.
jest.mock('../services/sheetReport', () => ({
    ...jest.requireActual('../services/sheetReport'),
    createSheetReportService: jest.fn(() => ({ get: mockGet })),
}));
const { createSheetReportService, parseCsv, parseVnNumber, parseReport, parseTabList, monthFromTitle, isMonthTab } = jest.requireActual('../services/sheetReport');

// Bố cục thu nhỏ của tab TỔNG HỢP (số liệu bịa): tiêu đề nhiều hàng, hàng "a,b,1,2…", Tổng, đơn vị (I, II) và dòng chi tiết.
const CSV = [
    ',,CÔNG TY,,,,,,,,,,,, CỘNG HÒA,',
    ',,PHÒNG CƠ ĐIỆN - VẬN TẢI,,,,,,,,,,,, Độc lập - Tự do,',
    ',,,,,,,,,,"BÁO CÁO NĂNG SUẤT CA XE, SẢN LƯỢNG CÁC PXVT THÁNG 11 NĂM 2026",,,',
    ',,,,,,,,,,(Lũy kế thực hiện         ngày),,,',
    'TT,"Tên đơn vị/\nchủng loại",Biên chế,Phân loại,Ca xe,,,Sản lượng - Năng suất',
    ',,,,KH,TH," %\n(TH/KH)",Tkm than,Tkm đất',
    'a,b,1,2,3,4,5,6,7,8,9,10,11,12=11/8,13,14,15=14/13,16,17,18,19,20=19-18,21,,,,,',
    ',Tổng,  184 ,0,  10.304 ,  9.099 ,"  88,3 ",  902.951 ,  30.661.268 ,  31.564.219 ,  659.062 ,  30.904.062 ,  31.563.124 ,"100,0",  3.765 ,  4.004 ,"106,3","  4,47 ","  4,40 ",4.059.736,4.134.801,75.065,"131,0",,,"128,6","1,8",,',
    'I,PXVT1,39,,  2.296 ,  2.092 ,"  91,1 ",  78.221 ,  7.817.806 ,  7.896.027 ,  -   ,  7.972.027 ,  7.972.027 ,"101,0",  3.995 ,  4.076 ,"102,0","  4,49 ","  4,61 ",969.936,992.860,22.924,"124,5",,,"121,7","2,4",4.108.080,4.401.631',
    '1,CAT773E,8,C,  392 ,  311 ,"  79,3 ",  78.221 ,  678.475 ,  756.696 ,  -   ,  606.368 ,  606.368 ,"80,1",  1.911 ,  1.990 ,"104,1","  3,67","  2,66 ",80.458,91.137,-10.679,"150,3",,,"132,7","-13,3",,',
    'V,PXVT6,12,,  448 ,  536 ,"  119,6 ",  132.712 ,  -   ,  132.712 ,  184.510 ,  -   ,  184.510 ,"139,0",  232 ,  344 ,"148,6","0,40","0,34",29.381,26.721,-2.660,"144,8",,,"159,2","-9,1",,',
    ',,,,,,,,,,,,,,,,,,,,,,,,,,,,',
    ',,,,,,,,,,,,,,, PHÒNG CƠ ĐIỆN - VẬN TẢI ,,,,',
].join('\n');

describe('parseVnNumber', () => {
    test('số kiểu Việt Nam: chấm là nghìn, phẩy là thập phân', () => {
        expect(parseVnNumber('  10.304 ')).toBe(10304);
        expect(parseVnNumber('4.059.736')).toBe(4059736);
        expect(parseVnNumber('  88,3 ')).toBe(88.3);
        expect(parseVnNumber('0,40')).toBe(0.4);
        expect(parseVnNumber('-1.963')).toBe(-1963);
        expect(parseVnNumber('-10,5')).toBe(-10.5);
        expect(parseVnNumber('0')).toBe(0);
    });
    test('trống, gạch ngang hoặc chữ -> null', () => {
        expect(parseVnNumber('')).toBeNull();
        expect(parseVnNumber(undefined)).toBeNull();
        expect(parseVnNumber('  -   ')).toBeNull();
        expect(parseVnNumber('N/A')).toBeNull();
        expect(parseVnNumber('#DIV/0!')).toBeNull();
    });
});

describe('parseCsv', () => {
    test('ô có dấu phẩy, nháy kép và xuống dòng', () => {
        expect(parseCsv('a,"b,c","d ""x""\ny",e\r\n1,2,3')).toEqual([['a', 'b,c', 'd "x"\ny', 'e'], ['1', '2', '3']]);
    });
});

describe('parseReport', () => {
    const { title, rows } = parseReport(CSV);
    test('lấy tiêu đề báo cáo và đúng số dòng (Tổng, đơn vị, chi tiết), bỏ chân trang', () => {
        expect(title).toBe('BÁO CÁO NĂNG SUẤT CA XE, SẢN LƯỢNG CÁC PXVT THÁNG 11 NĂM 2026');
        expect(rows.map((r) => [r.level, r.name])).toEqual([
            ['total', 'Tổng'], ['group', 'PXVT1'], ['item', 'CAT773E'], ['group', 'PXVT6'],
        ]);
    });
    test('map đúng cột và đọc số', () => {
        const t = rows[0];
        expect(t).toMatchObject({ staff: 184, caPlan: 10304, caAct: 9099, caPct: 88.3, planTotal: 31564219, actTotal: 31563124, outPct: 100, fuelNorm: 4059736, fuelAct: 4134801, fuelDiff: 75065, fuelRate: 131, fuelRateNorm: 128.6, fuelDiffPct: 1.8 });
        const item = rows[2];
        expect(item).toMatchObject({ tt: '1', cls: 'C', planCoal: 78221, actSoil: 606368, fuelDiff: -10679, fuelDiffPct: -13.3 });
        expect(rows[1].actCoal).toBeNull(); // "-" -> null
        expect(rows[3]).toMatchObject({ planSoil: null, actSoil: null, prodNorm: 232 });
    });
    test('bố cục sai -> lỗi rõ ràng', () => {
        expect(() => parseReport('x,y\n1,2')).toThrow(/Bố cục/);
        expect(() => parseReport('TT,Tên\na,b\n,Tổng,1')).toThrow(/đơn vị/);
    });
});

describe('createSheetReportService', () => {
    const okResponse = (body = CSV, type = 'text/csv; charset=utf-8') => ({
        ok: true, status: 200, headers: { get: () => type }, text: async () => body,
    });
    const make = (fetchImpl, clock) => createSheetReportService({ fetchImpl, now: () => clock.t, sheetId: 'SID', gid: '7', ttlMs: 150000, minSyncIntervalMs: 5000, includeMonths: false });

    test('dùng bộ đệm trong TTL, quá hạn thì tải lại; gọi đúng URL xuất CSV theo gid', async () => {
        const clock = { t: 1_000_000 };
        const fetchImpl = jest.fn(async () => okResponse());
        const svc = make(fetchImpl, clock);
        const a = await svc.get();
        await svc.get();
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        expect(fetchImpl.mock.calls[0][0]).toBe('https://docs.google.com/spreadsheets/d/SID/export?format=csv&gid=7');
        expect(a.rows.length).toBe(4);
        expect(a.stale).toBe(false);
        clock.t += 151000;
        await svc.get();
        expect(fetchImpl).toHaveBeenCalledTimes(2);
    });

    test('nhiều người gọi cùng lúc chỉ tải Google một lần', async () => {
        const clock = { t: 1 };
        const fetchImpl = jest.fn(async () => okResponse());
        const svc = make(fetchImpl, clock);
        await Promise.all([svc.get(), svc.get(), svc.get({ force: true })]);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
    });

    test('Đồng bộ (force) bỏ qua bộ đệm, nhưng bị giới hạn tần suất trong 5 giây', async () => {
        const clock = { t: 10_000 };
        const fetchImpl = jest.fn(async () => okResponse());
        const svc = make(fetchImpl, clock);
        await svc.get();
        clock.t += 1000;
        const throttled = await svc.get({ force: true });
        expect(throttled.throttled).toBe(true);
        expect(fetchImpl).toHaveBeenCalledTimes(1);
        clock.t += 6000;
        const fresh = await svc.get({ force: true });
        expect(fresh.throttled).toBeUndefined();
        expect(fetchImpl).toHaveBeenCalledTimes(2);
        expect(fresh.fetchedAt).toBe(new Date(clock.t).toISOString());
    });

    test('lỗi tải nhưng còn dữ liệu cũ -> trả dữ liệu cũ kèm stale + error; chưa có dữ liệu thì ném lỗi', async () => {
        const clock = { t: 1 };
        const fetchImpl = jest.fn()
            .mockRejectedValueOnce(new Error('mạng lỗi'))
            .mockResolvedValueOnce(okResponse())
            .mockRejectedValueOnce(new Error('mạng lỗi 2'));
        const svc = make(fetchImpl, clock);
        await expect(svc.get()).rejects.toThrow('mạng lỗi');
        await svc.get();
        clock.t += 200000;
        const stale = await svc.get();
        expect(stale.stale).toBe(true);
        expect(stale.error).toBe('mạng lỗi 2');
        expect(stale.rows.length).toBe(4);
    });

    test('Google trả trang đăng nhập (sheet không công khai) hoặc mã lỗi -> thông báo rõ', async () => {
        const clock = { t: 1 };
        await expect(make(async () => okResponse('<html>', 'text/html'), clock).get()).rejects.toThrow(/công khai/);
        await expect(make(async () => ({ ok: false, status: 404, headers: { get: () => '' }, text: async () => '' }), clock).get()).rejects.toThrow(/404/);
    });
});

describe('khối tiêu đề giữ đúng như sheet', () => {
    test('đơn vị (trái), quốc hiệu - tiêu ngữ (phải), tên báo cáo và dòng phụ còn nguyên khoảng trống', () => {
        const { header } = parseReport(CSV);
        expect(header.left).toEqual(['CÔNG TY', 'PHÒNG CƠ ĐIỆN - VẬN TẢI']);
        expect(header.right).toEqual(['CỘNG HÒA', 'Độc lập - Tự do']);
        expect(header.title).toBe('BÁO CÁO NĂNG SUẤT CA XE, SẢN LƯỢNG CÁC PXVT THÁNG 11 NĂM 2026');
        expect(header.subtitle).toBe('(Lũy kế thực hiện         ngày)');
    });
});

describe('dò tab và tháng', () => {
    test('monthFromTitle đọc tháng/năm trong tên báo cáo', () => {
        expect(monthFromTitle('BÁO CÁO NĂNG SUẤT … THÁNG 11 NĂM 2026')).toEqual({ year: 2026, month: 11 });
        expect(monthFromTitle('… tháng 9 năm 2026')).toEqual({ year: 2026, month: 9 });
        expect(monthFromTitle('THÁNG 13 NĂM 2026')).toBeNull();
        expect(monthFromTitle('không có')).toBeNull();
        expect(monthFromTitle(undefined)).toBeNull();
    });
    test('isMonthTab chỉ nhận tab "THÁNG n"', () => {
        expect(['THÁNG 10', 'Tháng 9', 'THANG 8', ' THÁNG 12 '].map(isMonthTab)).toEqual([true, true, true, true]);
        expect(['TỔNG HỢP', 'PXVT1', 'THÁNG 10 (cũ)', 'THÁNG'].map(isMonthTab)).toEqual([false, false, false, false]);
    });
    test('parseTabList đọc tên + gid từ trang xem công khai (kể cả tên có ký tự thoát)', () => {
        const html = 'x items.push({name: "PXVT1", pageUrl: "https:\\/\\/docs.google.com\\/spreadsheets\\/d\\/ID\\/edit?gid=668308602\\x26single\\x3dtrue"' +
            ', gid: "668308602"}); items.push({name: "TH\\u00c1NG 10", pageUrl: "https:\\/\\/d\\/edit?gid=1463428103", gid: "1463428103"});';
        expect(parseTabList(html)).toEqual([{ name: 'PXVT1', gid: '668308602' }, { name: 'THÁNG 10', gid: '1463428103' }]);
        expect(parseTabList('')).toEqual([]);
        expect(parseTabList(undefined)).toEqual([]);
    });
});

describe('createSheetReportService — nhiều tab tháng', () => {
    const tabCsv = (month, year = 2026) => CSV.replace('THÁNG 11 NĂM 2026', `THÁNG ${month} NĂM ${year}`);
    const HTML = 'items.push({name: "PXVT1", pageUrl: "x?gid=1"}); items.push({name: "TỔNG HỢP", pageUrl: "x?gid=7"}); ' +
        'items.push({name: "THÁNG 10", pageUrl: "x?gid=10"}); items.push({name: "THÁNG 9", pageUrl: "x?gid=9"}); items.push({name: "THÁNG 11", pageUrl: "x?gid=11"});';
    const okRes = (body, type = 'text/csv; charset=utf-8') => ({ ok: true, status: 200, headers: { get: () => type }, text: async () => body });
    const router = (over = {}) => jest.fn(async (url) => {
        if (/htmlview/.test(url)) return okRes(HTML, 'text/html');
        const g = /gid=(\d+)/.exec(url)[1];
        if (over[g]) return over[g]();
        return okRes(tabCsv({ 7: 11, 10: 10, 9: 9, 11: 11 }[g] || 1));
    });
    const make = (fetchImpl, clock) => createSheetReportService({ fetchImpl, now: () => clock.t, sheetId: 'SID', gid: '7', ttlMs: 150000, monthTtlMs: 600000, minSyncIntervalMs: 5000 });

    test('tháng đang chạy (TỔNG HỢP) + các tab THÁNG n, mới nhất trước; tab THÁNG trùng tháng đang chạy bị bỏ; tab PXVT bị bỏ', async () => {
        const clock = { t: 1_000_000 };
        const svc = make(router(), clock);
        const d = await svc.get();
        expect(d.months.map((m) => [m.key, m.name, m.current])).toEqual([
            ['2026-11', 'TỔNG HỢP', true], ['2026-10', 'THÁNG 10', false], ['2026-09', 'THÁNG 9', false],
        ]);
        expect(d.months[0].label).toBe('Tháng 11/2026');
        expect(d.months[0].header.left).toEqual(['CÔNG TY', 'PHÒNG CƠ ĐIỆN - VẬN TẢI']);
        expect(d.months[1].rows.length).toBe(4);
        expect(d.rows).toBe(d.months[0].rows); // tương thích: rows/title cấp trên cùng vẫn là tháng đang chạy
        expect(d.monthErrors).toEqual([]);
    });

    test('các tháng đã chốt được giữ lâu hơn; Đồng bộ (force) tải lại tất cả', async () => {
        const clock = { t: 1_000_000 };
        const fetchImpl = router();
        const svc = make(fetchImpl, clock);
        await svc.get();
        const first = fetchImpl.mock.calls.length; // htmlview + TỔNG HỢP + 3 tab tháng
        expect(first).toBe(1 + 1 + 3);
        clock.t += 160000; // quá TTL tháng đang chạy nhưng chưa quá TTL tháng đã chốt
        await svc.get();
        expect(fetchImpl.mock.calls.length - first).toBe(1); // chỉ tải lại TỔNG HỢP
        clock.t += 10000;
        await svc.get({ force: true });
        expect(fetchImpl.mock.calls.length - first).toBe(1 + (1 + 1 + 3)); // lần trước (1) + Đồng bộ: TỔNG HỢP + dò tab + 3 tab tháng
    });

    test('một tab tháng lỗi / sai bố cục không làm hỏng cả báo cáo: bỏ qua tab đó và ghi vào monthErrors', async () => {
        const clock = { t: 1 };
        const svc = make(router({ 9: async () => okRes('<html>', 'text/html'), 10: async () => okRes('a,b\n1,2') }), clock);
        const d = await svc.get();
        expect(d.months.map((m) => m.key)).toEqual(['2026-11']);
        expect(d.monthErrors.map((e) => e.name).sort()).toEqual(['THÁNG 10', 'THÁNG 9']);
        expect(d.stale).toBe(false);
    });

    test('không dò được danh sách tab thì dùng danh sách mặc định (không lỗi)', async () => {
        const clock = { t: 1 };
        const fetchImpl = jest.fn(async (url) => {
            if (/htmlview/.test(url)) return { ok: false, status: 500, headers: { get: () => '' }, text: async () => '' };
            const g = /gid=(\d+)/.exec(url)[1];
            return okRes(tabCsv(g === '7' ? 11 : g === '1463428103' ? 10 : g === '23528183' ? 9 : 8));
        });
        const d = await make(fetchImpl, clock).get();
        expect(d.months.map((m) => m.key)).toEqual(['2026-11', '2026-10', '2026-09', '2026-08']);
    });

    test('tab tháng đang chạy lỗi vẫn ném lỗi khi chưa có dữ liệu', async () => {
        const clock = { t: 1 };
        const svc = make(router({ 7: async () => okRes('<html>', 'text/html') }), clock);
        await expect(svc.get()).rejects.toThrow(/công khai/);
    });
});

describe('route /api/sheet-reports', () => {
    const express = require('express');
    const request = require('supertest');
    const app = express();
    app.use(express.json());
    app.use('/api/sheet-reports', require('../routes/sheetReport.routes'));

    test('GET lấy dữ liệu (không ép tải), POST /sync ép tải lại', async () => {
        mockGet.mockResolvedValue({ rows: [] });
        expect((await request(app).get('/api/sheet-reports/productivity')).status).toBe(200);
        expect(mockGet).toHaveBeenLastCalledWith({ force: false });
        expect((await request(app).post('/api/sheet-reports/productivity/sync')).status).toBe(200);
        expect(mockGet).toHaveBeenLastCalledWith({ force: true });
    });
    test('không tải được và chưa có dữ liệu -> 502 kèm lý do', async () => {
        mockGet.mockRejectedValue(new Error('Google Sheet trả lỗi 500.'));
        const r = await request(app).get('/api/sheet-reports/productivity');
        expect(r.status).toBe(502);
        expect(r.body.message).toMatch(/500/);
    });
});
