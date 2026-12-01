// Báo cáo năng suất PXVT từ Google Sheet: tách CSV, đọc số kiểu Việt Nam, bộ đệm, đồng bộ thủ công, route.
const mockGet = jest.fn();
jest.mock('../middleware/auth.middleware', () => ({ verifyToken: (req, res, next) => { req.user = { role: 'employee' }; next(); } }));
// Route dùng service giả (mockGet); các test service/parse dùng bản thật qua requireActual.
jest.mock('../services/sheetReport', () => ({
    ...jest.requireActual('../services/sheetReport'),
    createSheetReportService: jest.fn(() => ({ get: mockGet })),
}));
const { createSheetReportService, parseCsv, parseVnNumber, parseReport } = jest.requireActual('../services/sheetReport');

// Bố cục thu nhỏ của tab TỔNG HỢP (số liệu bịa): tiêu đề nhiều hàng, hàng "a,b,1,2…", Tổng, đơn vị (I, II) và dòng chi tiết.
const CSV = [
    ',,CÔNG TY,,,,,,,,,,,, CỘNG HÒA,',
    ',,,,,,,,,,"BÁO CÁO NĂNG SUẤT CA XE, SẢN LƯỢNG CÁC PXVT THÁNG 11 NĂM 2026",,,',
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
    const make = (fetchImpl, clock) => createSheetReportService({ fetchImpl, now: () => clock.t, sheetId: 'SID', gid: '7', ttlMs: 150000, minSyncIntervalMs: 5000 });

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
