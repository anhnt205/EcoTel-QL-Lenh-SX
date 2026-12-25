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
