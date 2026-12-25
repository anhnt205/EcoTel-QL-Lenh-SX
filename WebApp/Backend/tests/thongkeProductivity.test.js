// Số liệu năng suất PXVT lấy từ Thống kê: đọc tham số tháng, chuẩn hoá dòng, gọi API từng tháng (http giả).
const { parseMonthKeys, normalizeReport, fetchMonths } = require("../services/thongkeProductivity");

describe("parseMonthKeys", () => {
  test("đọc danh sách tháng, bỏ trùng, giữ thứ tự", () => {
    expect(parseMonthKeys("2026-12, 2026-11,2026-12")).toEqual([
      { key: "2026-12", year: 2026, month: 12 },
      { key: "2026-11", year: 2026, month: 11 },
    ]);
  });
  test("thiếu / sai định dạng / quá nhiều tháng -> lỗi", () => {
    expect(() => parseMonthKeys("")).toThrow(/Thiếu/);
    expect(() => parseMonthKeys("2026-13")).toThrow(/không hợp lệ/);
    expect(() => parseMonthKeys("2026-1")).toThrow(/không hợp lệ/);
    const many = Array.from({ length: 13 }, (_, i) => `2025-${String((i % 12) + 1).padStart(2, "0")}`).concat("2024-01");
    expect(() => parseMonthKeys(many.join(","))).toThrow(/Tối đa/);
  });
});

describe("normalizeReport", () => {
  test("chỉ giữ field cần, số lỗi/thiếu = 0, chuỗi được cắt khoảng trắng", () => {
    const rows = normalizeReport({
      rows: [{ deptCode: " VT1 ", deptName: "PX Vận tải 1", vehicleKey: "CAT773E_C", vehicleName: "CAT773E", rankGroup: "C", earthTkm: "100.5", coalTkm: null, shiftVehicles: 7, fuelNorm: 99 }],
    });
    expect(rows).toEqual([{ deptCode: "VT1", deptName: "PX Vận tải 1", vehicleKey: "CAT773E_C", vehicleName: "CAT773E", rankGroup: "C", earthTkm: 100.5, coalTkm: 0, shiftVehicles: 7 }]);
    expect(normalizeReport(undefined)).toEqual([]);
  });
});

describe("fetchMonths", () => {
  const months = [
    { key: "2026-12", year: 2026, month: 12 },
    { key: "2026-11", year: 2026, month: 11 },
  ];
  test("gọi đúng đường dẫn/tham số/token và trả theo thứ tự tháng", async () => {
    const http = { get: jest.fn(async (url, cfg) => ({ data: { data: { rows: [{ deptCode: "VT1", shiftVehicles: cfg.params.month }] } } })) };
    const out = await fetchMonths({ baseUrl: "http://tk:8088/", token: "T", months, http });
    expect(http.get).toHaveBeenCalledWith("http://tk:8088/api/production/fuel-settlement", expect.objectContaining({ params: { year: 2026, month: 12 }, headers: { Authorization: "Bearer T" } }));
    expect(out.map((m) => [m.key, m.rows[0].shiftVehicles])).toEqual([["2026-12", 12], ["2026-11", 11]]);
  });
  test("thiếu cấu hình -> 503; Thống kê từ chối -> 403; lỗi khác -> 502 kèm tháng", async () => {
    await expect(fetchMonths({ baseUrl: "", token: "T", months })).rejects.toMatchObject({ status: 503 });
    const deny = { get: jest.fn(async () => { throw Object.assign(new Error("x"), { response: { status: 403, data: { message: "no" } } }); }) };
    await expect(fetchMonths({ baseUrl: "http://tk", token: "T", months, http: deny })).rejects.toMatchObject({ status: 403 });
    const down = { get: jest.fn(async () => { throw new Error("ECONNREFUSED"); }) };
    await expect(fetchMonths({ baseUrl: "http://tk", token: "T", months, http: down })).rejects.toMatchObject({ status: 502, message: expect.stringContaining("2026-1") });
  });
});

describe('aggregateByVehicle / fetchVehicleOutput', () => {
    const { aggregateByVehicle, fetchVehicleOutput } = require('../services/thongkeProductivity');
    const rows = [
        { vehicleCode: ' 00912 ', trips: 3, m3: 30.123, ton: 10, tkm: 100.5 },
        { vehicleCode: '00912', trips: 2, m3: 20, ton: 5.2, tkm: 50 },
        { vehicleCode: 'a40f-1', trips: 1, m3: 1, ton: 1, tkm: 1 },
        { vehicleCode: '', trips: 9, m3: 9, ton: 9, tkm: 9 }, // không có mã xe → bỏ
        { vehicleCode: '00108', trips: 'x', m3: null },
    ];

    test('cộng theo mã xe (bỏ khoảng trắng, viết hoa), làm tròn 2 số lẻ, bỏ dòng không có mã', () => {
        const out = aggregateByVehicle(rows);
        expect(out['00912']).toEqual({ trips: 5, m3: 50.12, ton: 15.2, tkm: 150.5 });
        expect(out['A40F-1']).toEqual({ trips: 1, m3: 1, ton: 1, tkm: 1 });
        expect(out['00108']).toEqual({ trips: 0, m3: 0, ton: 0, tkm: 0 });
        expect(Object.keys(out)).toHaveLength(3);
        expect(aggregateByVehicle(undefined)).toEqual({});
    });

    test('gọi quick-production đúng đường dẫn, ngày, token; lỗi quyền → 403, lỗi khác → 502', async () => {
        const calls = [];
        const ok = { get: async (url, cfg) => (calls.push({ url, cfg }), { data: { data: { rows } } }) };
        const out = await fetchVehicleOutput({ baseUrl: 'http://tk:8088/', token: 'T', date: '2026-12-25', http: ok });
        expect(out['00912'].trips).toBe(5);
        expect(calls[0].url).toBe('http://tk:8088/api/transport-reports/quick-production');
        expect(calls[0].cfg.params).toEqual({ fromDate: '2026-12-25', toDate: '2026-12-25' });
        expect(calls[0].cfg.headers.Authorization).toBe('Bearer T');
        const deny = { get: async () => { throw Object.assign(new Error('x'), { response: { status: 403, data: { message: 'no' } } }); } };
        await expect(fetchVehicleOutput({ baseUrl: 'http://tk', token: 'T', date: '2026-12-25', http: deny })).rejects.toMatchObject({ status: 403 });
        const bad = { get: async () => { throw new Error('boom'); } };
        await expect(fetchVehicleOutput({ baseUrl: 'http://tk', token: 'T', date: '2026-12-25', http: bad })).rejects.toMatchObject({ status: 502 });
        await expect(fetchVehicleOutput({ baseUrl: '', token: 'T', date: '2026-12-25' })).rejects.toMatchObject({ status: 503 });
        await expect(fetchVehicleOutput({ baseUrl: 'http://tk', token: 'T', date: 'hôm nay' })).rejects.toMatchObject({ status: 400 });
    });
});

describe('apiRoot', () => {
    const { apiRoot } = require('../services/thongkeProductivity');
    test('gốc máy chủ thì thêm /api; gốc API đã có /api (địa chỉ trang sinh token của Thống kê) thì giữ nguyên; bỏ / cuối', () => {
        expect(apiRoot('http://tk:8088')).toBe('http://tk:8088/api');
        expect(apiRoot('http://tk:8088/')).toBe('http://tk:8088/api');
        expect(apiRoot('http://14.225.71.145:6883/tk-api/api')).toBe('http://14.225.71.145:6883/tk-api/api');
        expect(apiRoot('http://14.225.71.145:6883/tk-api/api/')).toBe('http://14.225.71.145:6883/tk-api/api');
    });
    test('fetchVehicleOutput gọi đúng đường dẫn với gốc API có /api', async () => {
        const { fetchVehicleOutput } = require('../services/thongkeProductivity');
        const calls = [];
        await fetchVehicleOutput({ baseUrl: 'http://h:6883/tk-api/api', token: 'tkx_x', date: '2026-12-25', http: { get: async (u) => (calls.push(u), { data: { data: { rows: [] } } }) } });
        expect(calls[0]).toBe('http://h:6883/tk-api/api/transport-reports/quick-production');
    });
});
