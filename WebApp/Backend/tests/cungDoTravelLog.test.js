// (1) Cung độ bình quân = Σ Tkm / Σ tấn vận chuyển (services/cungDo.js).
// (2) Kỳ chưa nhập cung độ -> dùng cung độ gần nhất đã nhập trước đó (utils/reportGrouping.js getTravellog).
//     Lỗi thật 2026-12-06: danh mục Cung độ chỉ có tới 26/10/2026 nên Tkm tháng 11–12 bằng 0 trên dashboard.
jest.mock('../models/TravelLog', () => ({ aggregate: jest.fn() }));
jest.mock('../models/Model', () => ({ findOne: jest.fn() }));
jest.mock('../models/Shift', () => ({ findById: jest.fn() }));
const TravelLog = require('../models/TravelLog');
const Model = require('../models/Model');
const { cungDoSummary, ratio } = require('../services/cungDo');
const { getTravellog, caculatorWeight } = require('../utils/reportGrouping');

const OID = (c) => String(c).repeat(24).slice(0, 24);
afterEach(() => jest.clearAllMocks());

describe('cungDoSummary', () => {
    const tkm = {
        productionByDay: [
            { date: '2026-12-04', shifts: [{ shift: 1, production: 400 }, { shift: 2, production: 600 }], dayTotal: 1000 },
            { date: '2026-12-05', shifts: [{ shift: 3, production: 900 }], dayTotal: 900 },
        ],
        cumulativeTotal: 1900,
        selectedDay: { date: '2026-12-05', shifts: [{ shift: 3, production: 900 }], dayTotal: 900 },
        deviceProductions: [{ deviceId: 'x1', code: 'X1', totalProduction: 900 }],
    };
    const ton = {
        productionByDay: [
            { date: '2026-12-04', shifts: [{ shift: 1, production: 100 }, { shift: 2, production: 100 }], dayTotal: 200 },
            { date: '2026-12-05', shifts: [{ shift: 3, production: 300 }], dayTotal: 300 },
        ],
        cumulativeTotal: 500,
        selectedDay: { date: '2026-12-05', shifts: [{ shift: 3, production: 300 }], dayTotal: 300 },
        deviceProductions: [{ deviceId: 'x1', code: 'X1', totalProduction: 300 }],
    };
    test('tỉ số tính trên TỔNG (không trung bình các tỉ số)', () => {
        const cd = cungDoSummary(tkm, ton);
        expect(cd.jobType).toBe('CD');
        expect(cd.cumulativeTotal).toBe(3.8); // 1900 / 500 (trung bình 2 ngày 5 và 3 sẽ ra 4 — sai)
        expect(cd.productionByDay[0]).toEqual({ date: '2026-12-04', shifts: [{ shift: 1, production: 4 }, { shift: 2, production: 6 }], dayTotal: 5 });
        expect(cd.selectedDay.dayTotal).toBe(3);
        expect(cd.deviceProductions[0].totalProduction).toBe(3);
    });
    test('mẫu số 0 / thiếu dữ liệu -> 0, không lỗi', () => {
        expect(ratio(10, 0)).toBe(0);
        const cd = cungDoSummary({ productionByDay: [], cumulativeTotal: 0, selectedDay: { date: 'd', shifts: [], dayTotal: 0 } }, undefined);
        expect(cd.cumulativeTotal).toBe(0);
        expect(cd.selectedDay.dayTotal).toBe(0);
        expect(cungDoSummary(undefined, undefined).productionByDay).toEqual([]);
    });
});

describe('getTravellog — cung độ gần nhất khi kỳ chưa nhập', () => {
    const args = [OID('a'), new Date('2026-12-05T00:00:00Z'), OID('e'), OID('c'), 'Đất'];
    test('kỳ có cung độ -> dùng của kỳ (như cũ), không tra tiếp', async () => {
        TravelLog.aggregate.mockResolvedValueOnce([{ fullDistanceKm: 3.2 }]);
        const log = await getTravellog(...args);
        expect(log.fullDistanceKm).toBe(3.2);
        expect(log.isFallback).toBeUndefined();
        expect(TravelLog.aggregate).toHaveBeenCalledTimes(1);
        const m = TravelLog.aggregate.mock.calls[0][0][0].$match;
        expect(m.workingDate.$gte.toISOString()).toBe('2026-12-05T00:00:00.000Z'); // kỳ 5–9
        expect(m.workingDate.$lte.toISOString()).toBe('2026-12-09T23:59:59.999Z');
    });
    test('kỳ chưa có -> lấy bản ghi gần nhất TRƯỚC kỳ, cùng máy xúc + điểm đổ + loại SP', async () => {
        TravelLog.aggregate.mockResolvedValueOnce([]).mockResolvedValueOnce([{ fullDistanceKm: 4.15 }]);
        const log = await getTravellog(...args);
        expect(log).toEqual({ fullDistanceKm: 4.15, isFallback: true });
        const m2 = TravelLog.aggregate.mock.calls[1][0][0].$match;
        expect(m2.workingDate).toEqual({ $lt: new Date('2026-12-05T00:00:00.000Z') });
        expect(String(m2.excavator)).toBe(OID('e'));
        expect(String(m2.location)).toBe(OID('c'));
        expect(m2.acceptedProduct).toBe('Đất');
    });
    test('chưa từng nhập -> null (Tkm 0 như cũ); thiếu máy xúc/điểm đổ -> null, không truy vấn', async () => {
        TravelLog.aggregate.mockResolvedValue([]);
        expect(await getTravellog(...args)).toBeNull();
        TravelLog.aggregate.mockClear();
        expect(await getTravellog(OID('a'), new Date(), undefined, OID('c'), 'Đất')).toBeNull();
        expect(TravelLog.aggregate).not.toHaveBeenCalled();
    });
});

describe('caculatorWeight — tấn vận chuyển (mẫu số cung độ BQ)', () => {
    const range = { startTime: '2020-01-01T00:00:00Z', endTime: '2099-12-31T00:00:00Z' };
    const modelDoc = (product) => ({
        valueHistory: [{ ...range, value: 50 }], // mô hình xe 50 m³/chuyến
        material: { acceptedProduct: product, valueHistory: [{ ...range, dryDensity: 2 }] }, // tỷ trọng 2
    });
    const date = new Date('2026-12-05T00:00:00Z');
    test('đất: 3 chuyến, cung độ 4 km/chuyến (Σ 12) -> m³ 150, Tkm 1200, tấn VC 300 -> cung độ BQ 4', async () => {
        Model.findOne.mockReturnValue({ populate: () => Promise.resolve(modelDoc('Đất')) });
        const v = await caculatorWeight('m', 'd', 3, 12, date, 'Đất');
        expect(v).toEqual({ cubicMeter: 150, ton: 0, production: 1200, tonTransport: 300 });
        expect(v.production / v.tonTransport).toBe(4);
    });
    test('than: tấn = tấn vận chuyển (số cũ giữ nguyên)', async () => {
        Model.findOne.mockReturnValue({ populate: () => Promise.resolve(modelDoc('Than')) });
        expect(await caculatorWeight('m', 'd', 3, 12, date, 'Than')).toEqual({ cubicMeter: 0, ton: 300, production: 1200, tonTransport: 300 });
    });
    test('chuyến KHÔNG có cung độ (Σ 0 km) -> Tkm 0 và không cộng tấn VC (không kéo thấp cung độ BQ); m³ vẫn tính', async () => {
        Model.findOne.mockReturnValue({ populate: () => Promise.resolve(modelDoc('Đất')) });
        expect(await caculatorWeight('m', 'd', 3, 0, date, 'Đất')).toEqual({ cubicMeter: 150, ton: 0, production: 0, tonTransport: 0 });
    });
    test('không có mô hình -> toàn 0 (như cũ)', async () => {
        Model.findOne.mockReturnValue({ populate: () => Promise.resolve(null) });
        expect(await caculatorWeight('m', 'd', 3, 12, date, 'Đất')).toEqual({ cubicMeter: 0, ton: 0, production: 0, tonTransport: 0 });
    });
});
