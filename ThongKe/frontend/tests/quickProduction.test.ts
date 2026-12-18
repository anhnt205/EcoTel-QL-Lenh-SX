import { describe, it, expect } from "vitest";
import {
  applyFilters,
  dimValue,
  distinctValues,
  formatMeasure,
  pivot,
  rowsOfGroup,
  SIDE_CONFIG,
  sortDims,
  type QuickProductionRow,
} from "../src/modules/dataentry/quickproduction/quickProduction";

// 2026-12-06 — tab "Sản lượng" (sản lượng nhanh) theo 2 PivotTable chủ dự án gửi
const rows: QuickProductionRow[] = [
  { date: "2026-12-07", shift: "1", pxvt: "PXVT1", excavator: "P26.", kind: "DAT", cargoType: "NKSXLĐ", vehicleCode: "468", trips: 2, shiftVehicles: 1, m3: 65, ton: 77.48, tkm: 306, fuel: 46 },
  { date: "2026-12-08", shift: "2", pxvt: "PXVT1", excavator: "P23.", kind: "DAT", cargoType: "NKSXLĐ", vehicleCode: "469", trips: 1, m3: 32.5, ton: 38.74, tkm: 161, fuel: 31 },
  { date: "2026-12-10", shift: "1", pxvt: "PXVT2", excavator: "P26.", kind: "THAN", cargoType: "Than", vehicleCode: "468", trips: 1, m3: 32.5, ton: 38.74, tkm: 95, fuel: 15 },
  { date: "2026-11-30", shift: "3", pxvt: null, excavator: "HT4.", kind: "DAT", trips: 4, m3: 10 },
];

describe("Sản lượng nhanh — lọc / gom như PivotTable", () => {
  it("Tháng, Ngày suy từ ngày; trường trống = (Trống)", () => {
    // 2026-12-06: ô lọc tách Năm / Tháng như PivotTable mẫu
    expect(dimValue(rows[0], "month")).toBe("12");
    expect(dimValue(rows[0], "year")).toBe("2026");
    expect(dimValue(rows[0], "day")).toBe("7");
    expect(dimValue(rows[3], "pxvt")).toBe("(Trống)");
  });

  it("Vận tải mặc định gom theo Số xe (như PivotTable NSĐX)", () => {
    expect(SIDE_CONFIG.transport.groupBy).toBe("vehicleCode");
  });

  it("gom theo Ngày + Tổng cộng; ngày xếp tự nhiên", () => {
    const { lines, total } = pivot(rows.slice(0, 3), "day");
    expect(lines.map((l) => l.key)).toEqual(["7", "8", "10"]);
    expect(total.values.trips).toBe(4);
    expect(total.values.m3).toBe(130);
    expect(total.values.fuel).toBe(92);
  });

  it("gom theo Máy xúc (Khai thác); lọc Phân loại = DAT", () => {
    const dat = applyFilters(rows, { kind: ["DAT"] });
    const { lines, total } = pivot(dat, SIDE_CONFIG.mining.groupBy);
    expect(lines.map((l) => [l.key, l.values.m3])).toEqual([["HT4.", 10], ["P23.", 32.5], ["P26.", 65]]);
    expect(total.values.m3).toBe(107.5);
  });

  it("giá trị của ô lọc thu hẹp theo các ô lọc khác (trừ chính nó)", () => {
    const f = { pxvt: ["PXVT1"], vehicleCode: ["468"] };
    expect(distinctValues(applyFilters(rows, f, "vehicleCode"), "vehicleCode")).toEqual(["468", "469"]);
    expect(distinctValues(rows, "pxvt")).toEqual(["PXVT1", "PXVT2", "(Trống)"]);
    expect(applyFilters(rows, f)).toHaveLength(1);
  });

  it("bấm một số → các chuyến cấu thành ô đó (null = Tổng cộng)", () => {
    expect(rowsOfGroup(rows, "excavator", "P26.").map((r) => r.date)).toEqual(["2026-12-07", "2026-12-10"]);
    expect(rowsOfGroup(rows, "day", "8")).toHaveLength(1);
    expect(rowsOfGroup(rows, "day", null)).toHaveLength(rows.length);
  });

  it("gom theo NHIỀU trường: mỗi dòng một tổ hợp, sắp theo trường đầu rồi trường sau, tổng không đổi", () => {
    const multi: QuickProductionRow[] = [
      { date: "2026-12-07", excavator: "P26.", receivingFloor: "T2", unloadingPoint: "B1", trips: 2, m3: 10 },
      { date: "2026-12-07", excavator: "P26.", receivingFloor: "T10", unloadingPoint: "B1", trips: 1, m3: 5 },
      { date: "2026-12-08", excavator: "P26.", receivingFloor: "T2", unloadingPoint: "B1", trips: 3, m3: 7 },
      { date: "2026-12-08", excavator: "P23.", receivingFloor: null, unloadingPoint: "B2", trips: 1, m3: 1 },
    ];
    const dims = ["excavator", "receivingFloor", "unloadingPoint"] as const;
    const { lines, total } = pivot(multi, [...dims]);
    expect(lines.map((l) => l.parts)).toEqual([
      ["P23.", "(Trống)", "B2"],
      ["P26.", "T2", "B1"],
      ["P26.", "T10", "B1"],
    ]);
    expect(lines[1].values.trips).toBe(5);
    expect(lines[1].values.m3).toBe(17);
    expect(total.values.m3).toBe(23);
    // bấm dòng → đúng các chuyến của tổ hợp đó
    expect(rowsOfGroup(multi, [...dims], lines[1].key)).toHaveLength(2);
    // một trường vẫn như cũ: key = chính giá trị
    expect(pivot(multi, "excavator").lines.map((l) => l.key)).toEqual(["P23.", "P26."]);
  });

  it("cột gom theo xếp mặc định giống bảng nhập liệu (Vận tải: Máy xúc, Nơi nhận tải, Tầng nhận tải, Nơi dỡ tải)", () => {
    expect(sortDims("transport", ["unloadingPoint", "receivingFloor", "excavator", "receivingPoint"])).toEqual(["excavator", "receivingPoint", "receivingFloor", "unloadingPoint"]);
    // Khai thác: Máy xúc đứng trước Khu vực xúc
    expect(sortDims("mining", ["area", "excavator"])).toEqual(["excavator", "area"]);
    expect(sortDims("transport", ["area", "excavator"])).toEqual(["area", "excavator"]);
  });

  it("hiển thị số: 0 → '-', tách nghìn kiểu Việt", () => {
    expect(formatMeasure(0, 0)).toBe("-");
    expect(formatMeasure(1084.72, 2)).toBe("1.084,72");
    expect(formatMeasure(4703, 0)).toBe("4.703");
  });
});

describe("Sản lượng nhanh — Sàng tuyển tiêu thụ (2026-12-10)", () => {
  const st: QuickProductionRow[] = [
    { date: "2026-12-01", shift: "1", entryType: "Nhập chuyển tải", excavator: "V12.", deviceManager: "QLTBi_MX", vehicleCode: "STTT-1", cargoType: "Than A", fromPoint: "ĐB Sàng 2B", toPoint: "Tuyến KC", trips: 3, m3: 10, tonQa: 1303.05, tonTt: 1300 },
    { date: "2026-12-01", shift: "1", entryType: "Nhập chuyển tải", excavator: "V12.", deviceManager: "QLTBi_MX", vehicleCode: "STTT-1", cargoType: "Than A", fromPoint: "ĐB Sàng 2B", toPoint: "Bãi 33 MT", trips: 1, tonQa: 513.555 },
    { date: "2026-12-07", shift: "2", entryType: "Nhập Than SX & SPNT", excavator: "V10.", deviceManager: "QLTBi_MX", vehicleCode: "STTT-2", trips: 2, tonQa: 49.98 },
  ];
  it("gom theo Máy xúc theo cấu hình, cộng Tổng tấn (QA) / Tấn (TT)", () => {
    expect(SIDE_CONFIG.sangTuyen.groupBy).toBe("excavator");
    const { lines, total } = pivot(st, SIDE_CONFIG.sangTuyen.groupBy);
    expect(lines.map((l) => l.key)).toEqual(["V10.", "V12."]);
    expect(lines[1].values.tonQa).toBeCloseTo(1816.605, 3);
    expect(lines[1].values.tonTt).toBe(1300);
    expect(total.values.tonQa).toBeCloseTo(1866.585, 3);
    expect(total.values.trips).toBe(6);
  });
  it("lọc theo ĐVQL máy / Số xe / Vị trí nhập", () => {
    expect(applyFilters(st, { vehicleCode: ["STTT-1"] })).toHaveLength(2);
    expect(applyFilters(st, { toPoint: ["Tuyến KC"] })).toHaveLength(1);
    expect(distinctValues(st, "toPoint")).toEqual(["Bãi 33 MT", "Tuyến KC", "(Trống)"]);
    expect(distinctValues(st, "deviceManager")).toEqual(["QLTBi_MX"]);
  });
});
