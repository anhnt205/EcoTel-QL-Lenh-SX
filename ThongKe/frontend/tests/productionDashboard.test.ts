import { describe, it, expect } from "vitest";
import { DASH_METRICS, latestDate, monthSeries, shiftsOf, summarize } from "../src/modules/production/dashboard/dashboardMath";
import type { ProductionReportRow } from "../src/modules/production/productionService";

// 2026-12-05 — "thêm menu Dashboard: Card thông tin: Sản lượng đất đá … Lấy thông tin từ sản lượng thống kê lên"
const row = (p: Partial<ProductionReportRow>) => ({ rainyDay: false, supplementaryVehicle: false, ...p }) as ProductionReportRow;
const rows = [
  row({ productionDate: "2026-12-01", shiftName: "1", acceptanceProduct: "Dat SX", totalM3: 100, totalTon: 250, totalTkm: 10, tripCount: 4 }),
  row({ productionDate: "2026-12-02", shiftName: "1", acceptanceProduct: "Dat SX", totalM3: 50, totalTon: 120, totalTkm: 5, tripCount: 2 }),
  row({ productionDate: "2026-12-02", shiftName: "2", acceptanceProduct: "Than cam", totalM3: 30, totalTon: 40, totalTkm: 3, tripCount: 1 }),
  row({ productionDate: "2026-11-30", shiftName: "3", acceptanceProduct: "Dat SX", totalM3: 999, tripCount: 9 }), // tháng trước
  row({ productionDate: "2026-12-03", shiftName: "10", acceptanceProduct: "Dat SX", totalM3: 7, tripCount: 1 }), // sau ngày xem
];
const get = (key: string) => summarize(rows, "2026-12-02").find((s) => s.metric.key === key)!;

describe("Dashboard sản lượng — cộng từ dòng Sản lượng thống kê", () => {
  it("đất = Tổng m3 của dòng Đất, than = Tổng tấn của dòng Than (đúng phân loại của bảng)", () => {
    expect(get("earthM3").day).toBe(50);
    expect(get("earthM3").monthToDate).toBe(150); // 01 + 02/12, không tính 30/11 và 03/12
    expect(get("coalTon").day).toBe(40);
    expect(get("coalTon").byShift).toEqual({ "1": 0, "2": 40 });
    expect(get("trips").byShift).toEqual({ "1": 2, "2": 1 });
    expect(get("tkm").monthToDate).toBe(18);
  });

  it("ngày mặc định = ngày gần nhất có số liệu; ca xếp tự nhiên", () => {
    expect(latestDate(rows)).toBe("2026-12-03");
    expect(latestDate([])).toBeNull();
    expect(shiftsOf(rows)).toEqual(["1", "2", "3", "10"]);
  });

  it("chuỗi theo ngày của tháng tới ngày xem: tách ca + lũy kế", () => {
    const trips = DASH_METRICS.find((m) => m.key === "trips")!;
    const s = monthSeries(rows, trips, "2026-12-02", ["1", "2"]);
    expect(s.map((p) => p.label)).toEqual(["01/12", "02/12"]);
    expect(s.map((p) => p.total)).toEqual([4, 3]);
    expect(s.map((p) => p.cumulative)).toEqual([4, 7]);
    expect(s[1]["ca:2"]).toBe(1);
  });
});
