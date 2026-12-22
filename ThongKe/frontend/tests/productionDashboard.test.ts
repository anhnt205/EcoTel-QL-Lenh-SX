import { describe, it, expect } from "vitest";
import {
  cumulativeSeries,
  DASH_METRICS,
  defaultRange,
  deviceFuelLines,
  groupDeviceFuel,
  excavatorTypesOf,
  filterForGroup,
  filterRows,
  excavatorUnitsOf,
  vehicleUnitsOf,
  summarizeSplit,
  latestDate,
  rangeSeries,
  shiftsOf,
  summarize,
  unitsOf,
  vehicleTypesOf,
} from "../src/modules/production/dashboard/dashboardMath";
import type { DashRow, DeviceFuel } from "../src/modules/production/dashboard/dashboardMath";

// 2026-12-05 — Dashboard: "Ngày xem: Từ ngày đến ngày, Lọc theo đơn vị phân xưởng, lọc theo chủng loại xe"
// 2026-12-08 — nguồn = Sản lượng nhanh Vận tải, máy chủ cộng sẵn; "Theo tương đương đơn vị tính", "Km = Tổng CĐ toàn tuyến"
const row = (p: Partial<DashRow>) => p as DashRow;
const rows = [
  row({ productionDate: "2026-12-01", shiftName: "1", totalM3: 100, totalTon: 250, totalTkm: 10, totalKmTransport: 5.35, tripCount: 4, vehicleDepartmentName: "PXVT1", excavatorDepartmentName: "PXKT2", vehicleTypeName: "HD785" }),
  row({ productionDate: "2026-12-02", shiftName: "1", totalM3: 50, totalTon: 120, totalTkm: 5, totalKmTransport: 3.15, tripCount: 2, vehicleDepartmentName: "PXVT1", vehicleTypeName: "CAT777" }),
  row({ productionDate: "2026-12-02", shiftName: "2", totalM3: 30, totalTon: 40, totalTkm: 3, tripCount: 1, vehicleDepartmentName: "PXVT2", vehicleTypeName: "HD785" }),
  row({ productionDate: "2026-11-30", shiftName: "3", totalM3: 999, tripCount: 9, vehicleDepartmentName: "PXVT1" }),
  row({ productionDate: "2026-12-03", shiftName: "10", totalM3: 7, tripCount: 1 }),
];
const sum = (rs: DashRow[], key: string) => summarize(rs).find((s) => s.metric.key === key)!;

describe("Dashboard sản lượng — cộng từ Sản lượng nhanh Vận tải", () => {
  it("lọc theo khoảng ngày; m³ = Tổng m3, tấn = Tổng KLVC, km = Tổng CĐ toàn tuyến", () => {
    const f = filterRows(rows, { from: "2026-12-01", to: "2026-12-02" });
    expect(f).toHaveLength(3);
    expect(sum(f, "earthM3").total).toBe(0); // 2026-12-22: "Tổng m3" lấy bảng Khai thác (ktTotalM3), không cộng Tổng m3 Vận tải
    // 2026-12-10: "Khối lượng vận chuyển" tính bằng Tkm (Tổng Tkm), không phải tấn
    expect(sum(f, "coalTon").total).toBe(18);
    expect(sum(f, "coalTon").byShift).toEqual({ "1": 15, "2": 3 });
    expect(DASH_METRICS.find((m) => m.key === "coalTon")!.unit).toBe("Tkm");
    expect(sum(f, "trips").byShift).toEqual({ "1": 6, "2": 1 });
    expect(sum(f, "tkm")).toBeUndefined(); // 2026-12-09: bỏ dòng Tkm, thay bằng Than / Đất theo Khai thác
  });

  it("2026-12-09: Than / Đất lấy theo bảng Khai thác, Km và Nhiên liệu là BÌNH QUÂN", () => {
    const rs = [
      row({ productionDate: "2026-12-01", shiftName: "1", tripCount: 4, totalKmTransport: 10, kmTripCount: 4, vtTonThan: 100, vtFuelThan: 250, vtM3Dat: 40, vtFuelDat: 120, vtTkm: 2000, ktFuelDat: 60, ktM3Fuel: 30 }),
      row({ productionDate: "2026-12-01", shiftName: "2", tripCount: 6, totalKmTransport: 20, kmTripCount: 5, vtTonThan: 100, vtFuelThan: 150, vtM3Dat: 0, vtFuelDat: 0, vtTkm: 1000 }),
      row({ productionDate: "2026-12-01", shiftName: "1", ktThanTon: 300.5, ktDatM3: 80 }), // dòng của bảng Khai thác
    ];
    expect(sum(rs, "thanKT").total).toBeCloseTo(300.5);
    expect(sum(rs, "datKT").total).toBe(80);
    expect(sum(rs, "trips").total).toBe(10); // dòng Khai thác không cộng thêm chuyến
    // Km bình quân = 30 km ÷ 9 chuyến có khai CĐ (không chia cho chuyến chưa khai CĐ)
    expect(sum(rs, "kmAvg").total).toBeCloseTo(30 / 9);
    expect(sum(rs, "kmAvg").byShift["1"]).toBeCloseTo(10 / 4);
    // Vận tải: Σ NL lĩnh (than + đất) ÷ Σ Tkm × 1000 = (400 + 120) ÷ 3000 × 1000 (L/1000Tkm)
    expect(sum(rs, "fuelTkm").total).toBeCloseTo((520 / 3000) * 1000);
    expect(sum(rs, "fuelTkm").byShift["1"]).toBeCloseTo((370 / 2000) * 1000);
    // Khai thác (2026-12-22): Σ NL sử dụng máy xúc ÷ Σ sản lượng m³ × 1000 = 60 ÷ 30 × 1000 (L/1000m³)
    expect(sum(rs, "fuelM3").total).toBeCloseTo((60 / 30) * 1000);
    expect(DASH_METRICS.find((m) => m.key === "fuelM3")!.unit).toBe("L/1000m³");
    expect(DASH_METRICS.filter((m) => m.group === "Vận tải").map((m) => m.key)).toEqual(["trips", "coalTon", "kmAvg", "fuelTkm"]);
    expect(DASH_METRICS.filter((m) => m.group === "Khai thác").map((m) => m.key)).toEqual(["earthM3", "thanKT", "datKT", "fuelM3"]);
    expect(sum(rs, "fuelTon")).toBeUndefined(); // thẻ lít/tấn đã đổi thành L/1000Tkm
    expect(sum([], "fuelTkm").total).toBe(0); // chưa có mẫu số → 0, không NaN
    expect(sum([], "fuelM3").total).toBe(0);
    const km = DASH_METRICS.find((m) => m.key === "kmAvg")!;
    const s = rangeSeries(rs, km, "2026-12-01", "2026-12-01", ["1", "2"]);
    expect(s[0].cumulative).toBeCloseTo(30 / 9);
  });

  it("lọc đơn vị (của xe HOẶC của máy xúc) và chủng loại xe", () => {
    const all = { from: "2026-11-01", to: "2026-12-31" };
    expect(filterRows(rows, { ...all, unit: "PXVT1" })).toHaveLength(3);
    expect(filterRows(rows, { ...all, unit: "PXKT2" })).toHaveLength(1); // theo đơn vị máy xúc
    expect(filterRows(rows, { ...all, vehicleType: "HD785" })).toHaveLength(2);
    expect(filterRows(rows, { ...all, unit: "PXVT1", vehicleType: "HD785" })).toHaveLength(1);
    expect(unitsOf(rows)).toEqual(["PXKT2", "PXVT1", "PXVT2"]);
    expect(vehicleTypesOf(rows)).toEqual(["CAT777", "HD785"]);
  });

  it("2026-12-22: lọc chủng loại máy xúc (ô riêng cạnh chủng loại xe)", () => {
    const all = { from: "2026-12-01", to: "2026-12-31" };
    const rs = [
      row({ productionDate: "2026-12-01", shiftName: "1", tripCount: 3, vehicleTypeName: "HD785", excavatorTypeName: "KomatsuPC2000" }),
      row({ productionDate: "2026-12-01", shiftName: "1", tripCount: 2, vehicleTypeName: "CAT777", excavatorTypeName: "EKG" }),
      row({ productionDate: "2026-12-01", shiftName: "1", ktDatM3: 50, excavatorTypeName: "EKG" }), // dòng Khai thác
      row({ productionDate: "2026-12-01", shiftName: "2", tripCount: 1, vehicleTypeName: "HD785" }),
    ];
    expect(excavatorTypesOf(rs)).toEqual(["EKG", "KomatsuPC2000"]);
    const ekg = filterRows(rs, { ...all, excavatorType: "EKG" });
    expect(sum(ekg, "trips").total).toBe(2);
    expect(sum(ekg, "datKT").total).toBe(50);
    expect(filterRows(rs, { ...all, vehicleType: "HD785", excavatorType: "KomatsuPC2000" })).toHaveLength(1);

    // "Chủng loại xe lọc theo Vận tải còn Chủng loại xúc lọc theo Khai thác": mỗi ô chỉ lọc nhóm thẻ của nó
    const f = { ...all, vehicleType: "CAT777", excavatorType: "KomatsuPC2000" };
    const s = summarizeSplit(filterForGroup(rs, f, "Vận tải"), filterForGroup(rs, f, "Khai thác"));
    const pick = (k: string) => s.find((x) => x.metric.key === k)!.total;
    expect(pick("trips")).toBe(2);  // Vận tải: chỉ xe CAT777, không bị lọc theo máy xúc
    expect(pick("datKT")).toBe(0);  // Khai thác: chỉ máy KomatsuPC2000, không bị lọc theo xe
    const s2 = summarizeSplit(filterForGroup(rs, { ...all, excavatorType: "EKG" }, "Vận tải"), filterForGroup(rs, { ...all, excavatorType: "EKG" }, "Khai thác"));
    expect(s2.find((x) => x.metric.key === "trips")!.total).toBe(6); // ô máy xúc không đụng thẻ Vận tải
    expect(s2.find((x) => x.metric.key === "datKT")!.total).toBe(50);
  });

  it("2026-12-22: bảng nổi NL theo từng đầu xe / đầu máy — lọc đơn vị + chủng loại của đúng nhóm", () => {
    const devs: DeviceFuel[] = [
      { group: "VT", code: "468", typeName: "HD785", department: "PXVT1", liters: 80, base: 400, output: 400 },
      { group: "VT", code: "469", typeName: "HD785", department: "PXVT1", liters: null, base: 0, output: 70 },
      { group: "VT", code: "470", typeName: "CAT777", department: "PXVT1", liters: 30, base: 100, output: 100 },
      { group: "VT", code: "500", typeName: "HD785", department: "PXVT2", liters: 10, base: 10, output: 10 },
      { group: "KT", code: "P10.", typeName: "EKG", department: "PXKT2", liters: 30, base: 60, output: 90 },
    ];
    const vt = deviceFuelLines(devs, "VT", { unit: "PXVT1", excavatorType: "EKG" }); // chủng loại máy xúc không lọc bảng xe
    expect(vt.map((l) => l.code)).toEqual(["470", "468", "469"]); // có NL xếp theo bình quân giảm dần, chưa khai NL xếp cuối
    expect(vt[0].avg).toBeCloseTo(300);
    expect(vt[2].avg).toBeNull();
    expect(deviceFuelLines(devs, "VT", { vehicleType: "CAT777" }).map((l) => l.code)).toEqual(["470"]);
    const kt = deviceFuelLines(devs, "KT", { unit: "PXKT2", vehicleType: "HD785" });
    expect(kt).toHaveLength(1);
    expect(kt[0].avg).toBeCloseTo(500); // 30 lít ÷ 60 m³ × 1000 (L/1000m³)

    // dạng cây theo chủng loại: số chủng loại = Σ NL ÷ Σ mẫu số (xe có NL) × 1000, chủng loại chưa khai NL xếp cuối
    const tree = groupDeviceFuel(deviceFuelLines(devs, "VT", {}));
    expect(tree.map((g) => g.type)).toEqual(["CAT777", "HD785"]);
    const hd = tree.find((g) => g.type === "HD785")!;
    expect(hd.items.map((l) => l.code)).toEqual(["500", "468", "469"]);
    expect(hd.liters).toBe(90);
    expect(hd.base).toBe(410);
    expect(hd.output).toBe(480);
    expect(hd.avg).toBeCloseTo((90 / 410) * 1000);
    const none = groupDeviceFuel([{ code: "1", type: "X", liters: null, base: 0, output: 5, avg: null }]);
    expect(none[0].avg).toBeNull();
  });

  it("2026-12-22: hai bên lấy dữ liệu riêng — đơn vị xe chỉ lọc Vận tải, đơn vị máy xúc chỉ lọc Khai thác", () => {
    const all = { from: "2026-12-01", to: "2026-12-31" };
    const rs = [
      // dòng Vận tải (xe PXVT5 chở cho máy của PXKT2)
      row({ source: "VT", productionDate: "2026-12-01", shiftName: "1", tripCount: 4, vehicleDepartmentName: "PXVT5", excavatorDepartmentName: "PXKT2", ktTotalM3: 0 }),
      row({ source: "VT", productionDate: "2026-12-01", shiftName: "1", tripCount: 6, vehicleDepartmentName: "PXVT1", excavatorDepartmentName: "PXKT3" }),
      // dòng Khai thác (máy PXKT2 xúc lên xe của PXVT5)
      row({ source: "KT", productionDate: "2026-12-01", shiftName: "1", ktTotalM3: 500, ktDatM3: 400, vehicleDepartmentName: "PXVT5", excavatorDepartmentName: "PXKT2" }),
      row({ source: "KT", productionDate: "2026-12-01", shiftName: "1", ktTotalM3: 300, ktDatM3: 300, vehicleDepartmentName: "PXVT1", excavatorDepartmentName: "PXKT3" }),
    ];
    expect(vehicleUnitsOf(rs)).toEqual(["PXVT1", "PXVT5"]);
    expect(excavatorUnitsOf(rs)).toEqual(["PXKT2", "PXKT3"]);
    const pick = (f: Parameters<typeof filterForGroup>[1], k: string) =>
      summarizeSplit(filterForGroup(rs, f, "Vận tải"), filterForGroup(rs, f, "Khai thác")).find((x) => x.metric.key === k)!.total;
    // không lọc: Tổng m3 = bảng Khai thác (500 + 300), không cộng m³ Vận tải; chuyến = bảng Vận tải
    expect(pick(all, "earthM3")).toBe(800);
    expect(pick(all, "trips")).toBe(10);
    // ấn đơn vị VẬN TẢI → chỉ bên Vận tải nhảy số
    expect(pick({ ...all, unit: "PXVT5" }, "trips")).toBe(4);
    expect(pick({ ...all, unit: "PXVT5" }, "earthM3")).toBe(800);
    // ấn đơn vị KHAI THÁC → chỉ bên Khai thác nhảy số
    expect(pick({ ...all, unit: "PXKT2" }, "trips")).toBe(10);
    expect(pick({ ...all, unit: "PXKT2" }, "earthM3")).toBe(500);
    expect(pick({ ...all, unit: "PXKT2" }, "datKT")).toBe(400);
  });

  it("khoảng mặc định = ngày 1 tới ngày gần nhất có số liệu; ca xếp tự nhiên", () => {
    expect(latestDate(rows)).toBe("2026-12-03");
    expect(defaultRange(rows, "2026-12-09")).toEqual({ from: "2026-12-01", to: "2026-12-03" });
    expect(defaultRange([], "2026-12-09")).toEqual({ from: "2026-12-01", to: "2026-12-09" });
    expect(shiftsOf(rows)).toEqual(["1", "2", "3", "10"]);
  });

  it("chuỗi theo ngày (tách ca + lũy kế); khoảng > 62 ngày gộp theo tháng", () => {
    const trips = DASH_METRICS.find((m) => m.key === "trips")!;
    const s = rangeSeries(rows, trips, "2026-12-01", "2026-12-02", ["1", "2"]);
    expect(s.map((p) => p.label)).toEqual(["01/12", "02/12"]);
    expect(s.map((p) => p.total)).toEqual([4, 3]);
    expect(s.map((p) => p.cumulative)).toEqual([4, 7]);
    expect(s[1]["ca:2"]).toBe(1);
    const m = rangeSeries(rows, trips, "2026-10-01", "2027-01-31", []);
    expect(m.map((p) => p.label)).toEqual(["10/2026", "11/2026", "12/2026", "01/2027"]);
    expect(m.map((p) => p.total)).toEqual([0, 9, 8, 0]);
  });

  it("một biểu đồ lũy kế: Từ ngày = Đến ngày → lũy kế theo ca trong ngày", () => {
    const trips = DASH_METRICS.find((m) => m.key === "trips")!;
    const s = cumulativeSeries(rows, trips, "2026-12-02", "2026-12-02", ["1", "2"]);
    expect(s.map((p) => p.label)).toEqual(["Ca 1", "Ca 2"]);
    expect(s.map((p) => p.cumulative)).toEqual([2, 3]);
    expect(cumulativeSeries(rows, trips, "2026-12-01", "2026-12-02", ["1", "2"]).map((p) => p.cumulative)).toEqual([4, 7]);
  });
});
