import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG } from "@/modules/deptentry/entryConfigs";
import { missingCatalogValues } from "@/modules/deptentry/missingCatalog";
import { applyFormulas, buildColumns, headerSegments, newRow, type DeptEntry } from "@/modules/deptentry/entryLogic";
import { drillMachineItems, factorsOf, latestSheet, moveRow, sheetOrders, sheetRows, totalsOf } from "@/modules/deptentry/sheetLogic";

const types = factorsOf([{ name: "Máy khoan CAT MD", fuelNormFactor: 5.3 }, { name: "Máy khoan điện", fuelNormFactor: null }]);
const items = drillMachineItems([
  { code: "Cat- MD (C)-01", machineTypeName: "Máy khoan CAT MD", vehicleRankName: "C" },
  { code: "CBW 10", machineTypeName: "Máy khoan điện", vehicleRankName: "C" },
  { code: "CBW 9", machineTypeName: "Máy khoan điện", vehicleRankName: "C" },
  { code: "P28", machineTypeName: "Máy xúc", vehicleRankName: "A" },
]);
const machines = items.map((i) => ({ value: i.code, group: i.machineTypeName }));

describe("bảng ca Công trường Khoan", () => {
  it("chỉ máy khoan, đúng thứ tự nhóm rồi mã, kèm hạng", () => {
    expect(items.map((i) => i.code)).toEqual(["CBW 9 - Loại C", "CBW 10 - Loại C", "Cat- MD (C)-01 - Loại C"]);
  });

  it("so sánh %, NL ĐM = SL TH × hệ số, CL = TH − ĐM (số mẫu Cat-MD 01)", () => {
    const r = applyFormulas(KHOAN_CONFIG, newRow(KHOAN_CONFIG, { machineType: "Máy khoan CAT MD", planMeters: "112", meters: "100", fuelActual: "459" }), types);
    expect([r.ratio, r.fuelPlan, r.fuelDiff]).toEqual(["89", "530", "-71"]);
    const none = applyFormulas(KHOAN_CONFIG, newRow(KHOAN_CONFIG, { machineType: "Máy khoan điện", planMeters: "60", meters: "118" }), types);
    expect([none.ratio, none.fuelPlan, none.fuelDiff]).toEqual(["197", "", ""]);
  });

  it("đổ theo bảng gần nhất (thứ tự + ô lấy lại); chưa có thì đủ máy", () => {
    const e = (id: number, drillName: string, sheetOrder: number): DeptEntry =>
      ({ id, reportDate: "2026-12-01", shiftName: "1", data: { drillName, sheetOrder, planMeters: 60, meters: 50 } }) as unknown as DeptEntry;
    const rows = sheetRows(KHOAN_CONFIG, [e(1, "CBW 10 - Loại C", 2), e(2, "Cat- MD (C)-01 - Loại B", 1)], machines, {}, types);
    expect(rows.map((r) => r.drillName)).toEqual(["Cat- MD (C)-01 - Loại C", "CBW 10 - Loại C"]);
    expect([rows[0].planMeters, rows[0].meters]).toEqual(["60", ""]);
    expect(sheetRows(KHOAN_CONFIG, [], machines, {}, types)).toHaveLength(3);
  });

  it("bảng gần nhất = ca vừa nhập của ngày mới nhất", () => {
    const e = (id: number, reportDate: string, shiftName: string): DeptEntry => ({ id, reportDate, shiftName, data: {} }) as unknown as DeptEntry;
    const list = [e(1, "2026-12-02", "1"), e(7, "2026-12-02", "2"), e(8, "2026-12-02", "2"), e(9, "2026-12-01", "3")];
    expect(latestSheet(list).map((x) => x.id)).toEqual([7, 8]);
    expect(latestSheet([])).toEqual([]);
  });

  it("tiêu đề hai tầng: Sản lượng và Nhiên liệu gom đúng cột", () => {
    const segs = headerSegments(buildColumns(KHOAN_CONFIG)).filter((s) => s.group);
    expect(segs.map((s) => [s.group, s.cols.map((c) => c.short ?? c.label)])).toEqual([
      ["Sản lượng", ["ĐM", "TH", "So sánh (%)"]],
      ["Nhiên liệu", ["ĐM", "Di chuyển", "TH", "CL (TH-ĐM)"]],
    ]);
  });

  it("chữ chưa có trong danh mục Vị trí khoan: gom để tạo ngay, chỉ khi có quyền Thêm", () => {
    const rows = ["+80/ĐCS", "+35/NCS", "+80/đcs", ""].map((drillingPoint) => newRow(KHOAN_CONFIG, { drillingPoint, drillName: "máy lạ" }));
    const opts = { drillingPoint: [{ value: "+35/NCS", label: "+35/NCS - +35/NCS" }] };
    expect(missingCatalogValues(KHOAN_CONFIG, rows, opts, () => true).map((m) => [m.resource, m.values])).toEqual([["drilling-points", ["+80/ĐCS"]]]);
    expect(missingCatalogValues(KHOAN_CONFIG, rows, opts, () => false)).toEqual([]);
  });

  it("kéo đổi dòng, đánh lại thứ tự, tổng", () => {
    const rows = sheetRows(KHOAN_CONFIG, [], machines, {}, types);
    const moved = moveRow(rows, rows[2]._id, rows[0]._id);
    expect(moved.map((r) => r._id)).toEqual([rows[2]._id, rows[0]._id, rows[1]._id]);
    expect([...sheetOrders(moved, false).values()]).toEqual([1, 2, 3]);
    expect([...sheetOrders([{ ...rows[0], _order: "7" }, { ...rows[1], _order: "3" }], true).values()]).toEqual([3, 7]);
    expect(totalsOf([{ ...rows[0], meters: "118" }, { ...rows[1], meters: "61,5" }], ["meters"])).toEqual({ meters: 179.5 });
  });
});
