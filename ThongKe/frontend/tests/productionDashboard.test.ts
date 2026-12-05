import { describe, it, expect } from "vitest";
import {
  cumulativeSeries,
  DASH_METRICS,
  defaultRange,
  filterRows,
  latestDate,
  rangeSeries,
  shiftsOf,
  summarize,
  unitsOf,
  vehicleTypesOf,
} from "../src/modules/production/dashboard/dashboardMath";
import type { ProductionReportRow } from "../src/modules/production/productionService";

// 2026-12-05 — Dashboard: "Ngày xem: Từ ngày đến ngày, Lọc theo đơn vị phân xưởng, lọc theo chủng loại xe"
const row = (p: Partial<ProductionReportRow>) => ({ rainyDay: false, supplementaryVehicle: false, ...p }) as ProductionReportRow;
const rows = [
  row({ productionDate: "2026-12-01", shiftName: "1", acceptanceProduct: "Dat SX", totalM3: 100, totalTon: 250, totalTkm: 10, tripCount: 4, vehicleDepartmentName: "PXVT1", excavatorDepartmentName: "PXKT2", vehicleTypeName: "HD785" }),
  row({ productionDate: "2026-12-02", shiftName: "1", acceptanceProduct: "Dat SX", totalM3: 50, totalTon: 120, totalTkm: 5, tripCount: 2, vehicleDepartmentName: "PXVT1", vehicleTypeName: "CAT777" }),
  row({ productionDate: "2026-12-02", shiftName: "2", acceptanceProduct: "Than cam", totalM3: 30, totalTon: 40, totalTkm: 3, tripCount: 1, vehicleDepartmentName: "PXVT2", vehicleTypeName: "HD785" }),
  row({ productionDate: "2026-11-30", shiftName: "3", acceptanceProduct: "Dat SX", totalM3: 999, tripCount: 9, vehicleDepartmentName: "PXVT1" }),
  row({ productionDate: "2026-12-03", shiftName: "10", acceptanceProduct: "Dat SX", totalM3: 7, tripCount: 1 }),
];
const sum = (rs: ProductionReportRow[], key: string) => summarize(rs).find((s) => s.metric.key === key)!;

describe("Dashboard sản lượng — cộng từ dòng Sản lượng thống kê", () => {
  it("lọc theo khoảng ngày; đất = Tổng m3 dòng Đất, than = Tổng tấn dòng Than", () => {
    const f = filterRows(rows, { from: "2026-12-01", to: "2026-12-02" });
    expect(f).toHaveLength(3);
    expect(sum(f, "earthM3").total).toBe(150);
    expect(sum(f, "coalTon").total).toBe(40);
    expect(sum(f, "coalTon").byShift).toEqual({ "1": 0, "2": 40 });
    expect(sum(f, "trips").byShift).toEqual({ "1": 6, "2": 1 });
    expect(sum(f, "tkm").total).toBe(18);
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
