import { describe, expect, it } from "vitest";
import {
  boardTotals,
  groupByUnit,
  productionDay,
  searchText,
  shiftIsoDay,
  subgroupByDepartment,
  vehicleTypeRows,
  type BoardExcavator,
  type BoardVehicle,
} from "../src/modules/production/dashboard/boardMath";

const out = (trips: number, cubicMeter: number, ton = 0) => ({ trips, cubicMeter, ton });

const veh = (id: string, model: string, m3: number, coalTon = 0): BoardVehicle => ({
  id,
  code: id,
  vehicleNumber: null,
  model,
  department: { code: "PXVT1", name: "PX Vận tải 1" },
  trips: 2,
  cubicMeter: m3,
  ton: coalTon,
  land: out(coalTon ? 0 : 2, coalTon ? 0 : m3),
  coal: out(coalTon ? 2 : 0, coalTon ? m3 : 0, coalTon),
});

const exc = (id: string, dept: string, deptName: string, vehicles: BoardVehicle[]): BoardExcavator => ({
  id,
  code: id,
  name: null,
  model: "KMS",
  department: { code: dept, name: deptName },
  locations: ["Bãi thải Đông"],
  fromLocations: ["KV1"],
  vehicleCount: vehicles.length,
  running: vehicles.length > 0,
  trips: vehicles.reduce((s, v) => s + v.trips, 0),
  cubicMeter: vehicles.reduce((s, v) => s + v.cubicMeter, 0),
  ton: vehicles.reduce((s, v) => s + v.ton, 0),
  land: vehicles.reduce((s, v) => ({ trips: s.trips + v.land.trips, cubicMeter: s.cubicMeter + v.land.cubicMeter, ton: s.ton + v.land.ton }), out(0, 0)),
  coal: vehicles.reduce((s, v) => ({ trips: s.trips + v.coal.trips, cubicMeter: s.cubicMeter + v.coal.cubicMeter, ton: s.ton + v.coal.ton }), out(0, 0)),
  vehicles,
});

describe("Bảng điều hành — gom số", () => {
  // xe X1 chở cho cả P30 và P27 → đếm một xe, sản lượng cộng cả hai cặp
  const p30 = exc("P30", "CTKT1", "Công trường Khai thác 1", [veh("X1", "HD785-7", 300), veh("X2", "CAT777E", 200)]);
  const p27 = exc("P27", "CTKT2", "Công trường Khai thác 2", [veh("X1", "HD785-7", 100, 180)]);
  const v6 = exc("V6", "STTT", "Công trường Sàng tuyển Tiêu thụ", []);
  const c3 = exc("C3", "CKCĐ", "Công trường Cơ khí Cầu đường", []);
  const all = [p30, p27, v6, c3];

  it("khối đơn vị: các CTKT gộp Khai thác, rồi Sàng tuyển, rồi đơn vị khác", () => {
    const groups = groupByUnit(all);
    expect(groups.map((g) => g.label)).toEqual(["Khai thác", "Công trường Sàng tuyển Tiêu thụ", "Công trường Cơ khí Cầu đường"]);
    expect(groups[0].excavators.map((e) => e.code)).toEqual(["P30", "P27"]);
    expect(subgroupByDepartment(groups[0].excavators).map((n) => n.code)).toEqual(["CTKT1", "CTKT2"]);
  });

  it("bảng chủng loại xe: mỗi xe một lần, sản lượng cộng theo cặp", () => {
    const rows = vehicleTypeRows(all);
    expect(rows.map((r) => [r.model, r.count])).toEqual([
      ["HD785-7", 1],
      ["CAT777E", 1],
    ]);
    expect(rows[0].land.cubicMeter).toBe(300);
    expect(rows[0].coal.ton).toBe(180);
  });

  it("tổng: xe đếm một lần, máy có chuyến, Đất / Than", () => {
    const t = boardTotals(all);
    expect(t.vehicles).toBe(2);
    expect(t.running).toBe(2);
    expect(t.land.cubicMeter).toBe(500);
    expect(t.coal.ton).toBe(180);
  });

  it("tìm kiếm theo xe, chủng loại, nơi đổ", () => {
    expect(searchText(p30)).toContain("cat777e");
    expect(searchText(p30)).toContain("bãi thải đông");
  });

  it("ngày sản xuất: trước 07:00 là hôm trước; cộng ngày qua tháng", () => {
    expect(productionDay(new Date(2026, 11, 19, 6, 59))).toBe("2026-12-18");
    expect(productionDay(new Date(2026, 11, 19, 7, 0))).toBe("2026-12-19");
    expect(shiftIsoDay("2026-12-31", 1)).toBe("2027-01-01");
    expect(shiftIsoDay("2026-03-01", -1)).toBe("2026-02-28");
  });
});
