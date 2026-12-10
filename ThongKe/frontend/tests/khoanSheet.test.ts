import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG } from "@/modules/deptentry/entryConfigs";
import { missingCatalogValues } from "@/modules/deptentry/missingCatalog";
import { applyFormulas, buildColumns, headerSegments, newRow, type DeptEntry } from "@/modules/deptentry/entryLogic";
import { applySheetPaste, machineKey, parseClipboardGrid, positionalLines, readSheetPaste, drillMachineItems, factorsOf, latestSheet, moveRow, sheetOrders, sheetRows, totalsOf } from "@/modules/deptentry/sheetLogic";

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

  it("dán nguyên bảng Excel: khớp theo tên máy, bỏ dòng nhóm / tổng, không đẻ dòng", () => {
    const rows = sheetRows(KHOAN_CONFIG, [], machines, { year: "2026", month: "12", day: "11" }, types);
    const text = [
      "Ca 1, Ngày 01 tháng 12 năm 2026",
      "STT\tTên TB\tVị trí Khoan\tĐộ cứng (f)",
      "A\tKhoan điện",
      "1\tCat- MD (C)-01\t+35/NCS\t12,0\t112\t100\t89\t530\t\t459\t-71\t6,5\t",
      '2\tCBW 9 - Loại C\t\t\t60\t0\t0\t\t\t-\t\t\t"Trung\ntu"',
      "3\tCBW 99 (Loại C)\t\t\t60",
      "\tTỔNG\t\t\t172\t100",
    ].join("\r\n");
    const paste = readSheetPaste(parseClipboardGrid(text), machines)!;
    expect(paste.lines.map((l) => l.machine.value)).toEqual(["Cat- MD (C)-01 - Loại C", "CBW 9 - Loại C"]);
    expect(paste.unknown).toEqual(["CBW 99 (Loại C)"]);
    const out = applySheetPaste(KHOAN_CONFIG, rows, paste, (key, v) => ({ [key]: v }), {});
    expect(out).toHaveLength(rows.length);
    const cat = out.find((r) => r.drillName.startsWith("Cat"))!;
    expect([cat.drillingPoint, cat.hardness, cat.planMeters, cat.meters, cat.fuelActual, cat.hours]).toEqual(["+35/NCS", "12,0", "112", "100", "459", "6,5"]);
    expect([cat.day, cat.month, cat.shift]).toEqual(["1", "12", "1"]);
    expect(out.find((r) => r.drillName.startsWith("CBW 9"))!.note).toBe("Trung tu");
    expect(readSheetPaste(parseClipboardGrid("60\t118\n\n60\t0"), machines)).toBeNull();
    expect(positionalLines(parseClipboardGrid("60\t118\t1\n\t\t\n60\t0\t2"), [])).toHaveLength(2);
    // một cột: chỉ cắt hàng trống ở chỗ đổi nhóm, ô trống của máy nghỉ thì giữ
    const groups = ["điện", "điện", "cat"];
    expect(positionalLines([["", ""], ["6"], [""], [""], ["7"]], groups)).toEqual([["6"], [""], ["7"]]);
    expect(positionalLines([["6"], [""], [""], ["7"]], groups)).toEqual([["6"], [""], ["7"]]);
    expect(positionalLines([[""], ["5"], ["7"]], groups)).toEqual([[""], ["5"], ["7"]]);
    expect(machineKey("DML K04 (Loại C)")).toBe(machineKey("dml k4"));
    expect(machineKey("Cat- MD (C)-01")).toBe(machineKey("Cat-MD-1 - Loại C"));
    expect(machineKey("CBW 9")).not.toBe(machineKey("CBW 19"));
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
