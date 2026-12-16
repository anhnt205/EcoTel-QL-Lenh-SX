import { describe, expect, it } from "vitest";
import { vehicleKeysFor, type SettlementOption, buildTree, groupManual, grandWithManual, manualTotalsOf, metricsOf, parseLiters, UNASSIGNED_DEPT, vehicleLabel, type ManualRow, type SettlementServerRow } from "../src/modules/production/fuelSettlement";

const row = (o: Partial<SettlementServerRow>): SettlementServerRow => ({
  deptCode: "VT1", deptName: "Phân xưởng VT1", vehicleKey: "CAT773E_C", vehicleName: "CAT773E", rankGroup: "C",
  earthM3: 0, earthTon: 0, earthTkm: 0, coalM3: 0, coalTon: 0, coalTkm: 0, fuelNorm: 0, shiftVehicles: 0, actualLiters: null, ...o,
});

describe("Báo cáo quyết toán nhiên liệu (2026-12-16)", () => {
  it("cột dẫn xuất khớp báo cáo mẫu tháng 11/2026 (Phân xưởng VT1)", () => {
    // số của dòng VT1 trong báo cáo mẫu: đất 1.917.000 tấn × 4,384 km → 8.404.826 tkm; than 975 tấn, 4.228 tkm; NLĐM 1.018.824; TH 1.025.807
    const t = buildTree([row({ earthTon: 8404826 / 4.384, earthTkm: 8404826, coalTon: 975, coalTkm: 4228, fuelNorm: 1018824, shiftVehicles: 2118, actualLiters: 1025807 })]);
    const m = metricsOf(t.grand);
    expect(m.earthKmBq).toBeCloseTo(4.384, 6);
    expect(m.coalKmBq).toBeCloseTo(4.336, 3);
    expect(m.totalTkm).toBe(8409054);
    expect(m.normPer1000).toBeCloseTo(121.16, 1); // báo cáo mẫu: 121
    expect(m.actualPer1000).toBeCloseTo(121.99, 1); // 122
    expect(m.diff).toBe(6983);
    expect(m.diffPct).toBeCloseTo(0.685, 2); // 0,69
    expect(m.shiftVehicles).toBe(2118);
  });

  it("dòng tổng của đơn vị cộng các loại xe; thực hiện chỉ cộng các dòng đã nhập", () => {
    const t = buildTree([
      row({ vehicleKey: "A_C", earthTkm: 100, earthTon: 50, fuelNorm: 10, shiftVehicles: 3, actualLiters: 12 }),
      row({ vehicleKey: "B_C", earthTkm: 300, earthTon: 150, fuelNorm: 30, shiftVehicles: 4, actualLiters: null }),
      row({ deptCode: "VT4", deptName: "Phân xưởng VT4", vehicleKey: "C_C", coalTkm: 40, coalTon: 10, fuelNorm: 5, shiftVehicles: 1, actualLiters: 6 }),
    ]);
    expect(t.depts.map((d) => d.label)).toEqual(["Phân xưởng VT1", "Phân xưởng VT4"]);
    expect(t.depts[0].totals).toMatchObject({ earthTkm: 400, fuelNorm: 40, shiftVehicles: 7, actual: 12 });
    expect(t.grand).toMatchObject({ earthTkm: 400, coalTkm: 40, fuelNorm: 45, shiftVehicles: 8, actual: 18 });
  });

  it("chưa nhập thực hiện: các cột Thực hiện / So sánh / % ĐM để trống, không ra 0", () => {
    const m = metricsOf(buildTree([row({ earthTkm: 1000, earthTon: 100, fuelNorm: 50 })]).grand);
    expect(m.actual).toBeNull();
    expect(m.actualPer1000).toBeNull();
    expect(m.diff).toBeNull();
    expect(m.diffPct).toBeNull();
    expect(m.normPer1000).toBe(50);
  });

  it("không chia cho 0: không có tkm / tấn thì cột tỷ lệ trống", () => {
    const m = metricsOf(buildTree([row({ fuelNorm: 10, actualLiters: 5 })]).grand);
    expect(m.earthKmBq).toBeNull();
    expect(m.coalKmBq).toBeNull();
    expect(m.normPer1000).toBeNull();
    expect(m.actualPer1000).toBeNull();
    expect(m.diff).toBe(-5);
  });

  it("đơn vị / loại xe chưa khai có nhãn riêng", () => {
    const t = buildTree([row({ deptCode: "", deptName: "", vehicleKey: "", vehicleName: "", rankGroup: "" })]);
    expect(t.depts[0].label).toBe(UNASSIGNED_DEPT);
    expect(t.depts[0].lines[0].label).toBe("(Chưa khai chủng loại xe)");
    expect(vehicleLabel("HD785-7", "B", "HD785-7_B")).toBe("HD785-7 (loại B)");
  });

  it("đọc số nhập tay kiểu Việt Nam", () => {
    expect(parseLiters("1.025.807")).toBe(1025807);
    expect(parseLiters("1025807,5")).toBe(1025807.5);
    expect(parseLiters(" 92 363 ")).toBe(92363);
    expect(parseLiters("")).toBeNull();
    expect(parseLiters("abc")).toBeNaN();
    expect(parseLiters("-5")).toBeNaN();
  });
});

describe("Khối gõ tay PXVT6 / Đội xe VP", () => {
  const manual = (o: Partial<ManualRow>): ManualRow => ({
    id: 1, section: "PXVT6", sortNo: 1, name: "Xe nước", note: null, kmPv: null, pumpHours: null, engineHours: null, fuelNorm: null, actualLiters: null, shiftVehicles: null, petrol: false, ...o,
  });

  it("nhóm mặc định luôn có (kể cả chưa có dòng) và đứng trước nhóm tự đặt", () => {
    const s = groupManual([manual({ id: 9, section: "Xe thuê" })]);
    expect(s.map((x) => x.section)).toEqual(["PXVT6", "Đội xe VP", "Xe thuê"]);
    expect(s[0].rows).toHaveLength(0);
  });

  it("cộng từng nhóm = NLĐM + Thực hiện (chỉ dòng đã nhập) + Ca xe; số liệu mẫu PXVT6 tháng 11/2026", () => {
    // báo cáo mẫu: Xe nước 91.510 / 91.233 / 496 ca; Xe phục vụ 1 20.174 / 23.579 / 649 ca
    const s = groupManual([
      manual({ id: 1, name: "Xe nước", fuelNorm: 91510, actualLiters: 91233, shiftVehicles: 496 }),
      manual({ id: 2, sortNo: 2, name: "Xe phục vụ 1, cứu thương", fuelNorm: 20174, actualLiters: 23579, shiftVehicles: 649 }),
      manual({ id: 3, sortNo: 3, name: "Xe cầu, melo", fuelNorm: 15752, actualLiters: null, shiftVehicles: 439 }),
    ])[0];
    expect(s.totals).toMatchObject({ fuelNorm: 127436, actual: 114812, shiftVehicles: 1584 });
    const m = metricsOf(manualTotalsOf(s.rows[0]));
    expect(m.diff).toBe(-277); // báo cáo mẫu: -277
    expect(m.diffPct).toBeCloseTo(-0.303, 2);
  });

  it("CỘNG cuối = đơn vị chính + khối gõ tay; không đổi số của cây gốc", () => {
    const tree = buildTree([row({ earthTkm: 1000, earthTon: 100, fuelNorm: 500, shiftVehicles: 10, actualLiters: 520 })]);
    const sections = groupManual([manual({ fuelNorm: 100, actualLiters: 90, shiftVehicles: 5 })]);
    const g = grandWithManual(tree.grand, sections);
    expect(g).toMatchObject({ earthTkm: 1000, fuelNorm: 600, shiftVehicles: 15, actual: 610 });
    expect(tree.grand).toMatchObject({ fuelNorm: 500, shiftVehicles: 10, actual: 520 });
  });

  it("dòng gõ tay chưa nhập Thực hiện: không cộng 0 vào tổng Thực hiện", () => {
    const g = grandWithManual(buildTree([row({ fuelNorm: 5 })]).grand, groupManual([manual({ fuelNorm: 7 })]));
    expect(g.actual).toBeNull();
    expect(g.fuelNorm).toBe(12);
  });
});

describe("Xe chạy xăng trong khối PXVT6 (khớp báo cáo mẫu tháng 11/2026)", () => {
  const m = (o: Partial<ManualRow>): ManualRow => ({
    id: 1, section: "PXVT6", sortNo: 1, name: "x", note: null, kmPv: null, pumpHours: null, engineHours: null, fuelNorm: null, actualLiters: null, shiftVehicles: null, petrol: false, ...o,
  });
  const rows = [
    m({ id: 1, fuelNorm: 91510, actualLiters: 91233, shiftVehicles: 496 }),
    m({ id: 2, fuelNorm: 20174, actualLiters: 23579, shiftVehicles: 649 }),
    m({ id: 3, fuelNorm: 15752, actualLiters: 15069, shiftVehicles: 439 }),
    m({ id: 4, fuelNorm: 359, actualLiters: 361, shiftVehicles: 22 }),
    m({ id: 5, fuelNorm: 3148, actualLiters: 3127, shiftVehicles: 187, petrol: true }),
  ];

  it("tổng nhóm PXVT6 không cộng lít xe xăng nhưng cộng Ca xe (127.795 lít / 130.242 / 1.793 ca; mẫu in 127.794 do làm tròn)", () => {
    const s = groupManual(rows)[0];
    expect(s.totals).toMatchObject({ fuelNorm: 127795, actual: 130242, shiftVehicles: 1793 });
    expect(s.petrolTotals).toMatchObject({ fuelNorm: 3148, actual: 3127, shiftVehicles: 0 });
    const sm = metricsOf(s.totals);
    expect(sm.diff).toBe(2447); // mẫu 2.448 (cùng lý do làm tròn NLĐM từng xe)
  });

  it("CỘNG cuối vẫn cộng lít xe xăng", () => {
    const g = grandWithManual(emptyTotalsForTest(), groupManual(rows));
    expect(g).toMatchObject({ fuelNorm: 127795 + 3148, actual: 130242 + 3127, shiftVehicles: 1793 });
  });
});

const emptyTotalsForTest = () => buildTree([]).grand;

describe("Bộ lọc: khu vực xúc, chủng loại xe, hạng xe", () => {
  it("fetchSettlement chỉ gửi bộ lọc có chọn (khu vực xúc)", async () => {
    const { fetchSettlement } = await import("../src/modules/production/fuelSettlement");
    const api = (await import("@/config/api.config")).default;
    const calls: Record<string, unknown>[] = [];
    const orig = api.get;
    (api as { get: unknown }).get = async (_u: string, cfg: { params: Record<string, unknown> }) => { calls.push(cfg.params); return { data: { data: { rows: [], options: [], manualRows: [] } } }; };
    try {
      await fetchSettlement({ year: 2026, month: 11, departments: [], vehicles: [], classification: "", areaIds: [1, 2] });
    } finally {
      (api as { get: unknown }).get = orig;
    }
    expect(calls[0]).toEqual({ year: 2026, month: 11, areaIds: "1,2" });
  });
});

describe("Lọc Chủng loại xe × Hạng xe", () => {
  const opt = (vehicleKey: string, vehicleName: string, rankGroup: string): SettlementOption => ({ deptCode: "VT1", deptName: "PX VT1", vehicleKey, vehicleName, rankGroup });
  const options = [opt("CAT773E_C", "CAT773E", "C"), opt("CAT777_A", "CAT777", "A"), opt("CAT777_B", "CAT777", "B"), opt("", "", "")];

  it("không chọn gì = không lọc", () => {
    expect(vehicleKeysFor(options, [], [])).toEqual([]);
  });
  it("chỉ chọn chủng loại: lấy mọi hạng của chủng loại đó", () => {
    expect(vehicleKeysFor(options, ["CAT777"], []).sort()).toEqual(["CAT777_A", "CAT777_B"]);
  });
  it("chỉ chọn hạng: lấy mọi chủng loại có hạng đó", () => {
    expect(vehicleKeysFor(options, [], ["C"])).toEqual(["CAT773E_C"]);
  });
  it("chọn cả hai: giao của hai chiều", () => {
    expect(vehicleKeysFor(options, ["CAT777"], ["B"])).toEqual(["CAT777_B"]);
  });
  it("không khớp dòng nào: trả mã không tồn tại (rỗng sẽ bị hiểu là không lọc)", () => {
    const k = vehicleKeysFor(options, ["CAT773E"], ["A"]);
    expect(k).toHaveLength(1);
    expect(options.map((o) => o.vehicleKey)).not.toContain(k[0]);
  });
  it("xe chưa khai chủng loại vẫn chọn được bằng nhãn riêng", () => {
    expect(vehicleKeysFor(options, ["(Chưa khai chủng loại xe)"], [])).toEqual([""]);
  });
});
