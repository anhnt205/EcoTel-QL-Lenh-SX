import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG } from "@/modules/deptentry/entryConfigs";
import { missingCatalogValues } from "@/modules/deptentry/missingCatalog";
import { applyFormulas, buildColumns, headerSegments, newRow, type DeptEntry } from "@/modules/deptentry/entryLogic";
import { allShiftRows, onlyShiftRows, applySheetPaste, machineKey, parseClipboardGrid, positionalLines, readSheetPaste, drillMachineItems, factorsOf, latestSheet, moveRow, sheetOrders, sheetRows, totalsOf } from "@/modules/deptentry/sheetLogic";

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

  it("so sánh %, NL ĐM = SL TH × hệ số + di chuyển, CL = TH − ĐM (số mẫu Cat-MD 01)", () => {
    const r = applyFormulas(KHOAN_CONFIG, newRow(KHOAN_CONFIG, { machineType: "Máy khoan CAT MD", planMeters: "112", meters: "100", fuelActual: "459" }), types);
    expect([r.ratio, r.fuelPlan, r.fuelDiff]).toEqual(["89", "530", "-71"]);
    const none = applyFormulas(KHOAN_CONFIG, newRow(KHOAN_CONFIG, { machineType: "Máy khoan điện", planMeters: "60", meters: "118" }), types);
    expect([none.ratio, none.fuelPlan, none.fuelDiff]).toEqual(["197", "", ""]);
    const moved = applyFormulas(KHOAN_CONFIG, { ...r, fuelMove: "30,5" }, types);
    expect([moved.fuelPlan, moved.fuelDiff]).toEqual(["560.5", "-101.5"]);
    expect(applyFormulas(KHOAN_CONFIG, { ...r, meters: "", fuelMove: "40" }, types).fuelPlan).toBe("40");
  });

  it("đổ theo bảng gần nhất (thứ tự + ô lấy lại); chưa có thì đủ máy", () => {
    const e = (id: number, drillName: string, sheetOrder: number): DeptEntry =>
      ({ id, reportDate: "2026-12-01", shiftName: "1", data: { drillName, sheetOrder, planMeters: 60, meters: 50 } }) as unknown as DeptEntry;
    const rows = sheetRows(KHOAN_CONFIG, [e(1, "CBW 10 - Loại C", 2), e(2, "Cat- MD (C)-01 - Loại B", 1)], machines, {}, types);
    expect(rows.map((r) => r.drillName)).toEqual(["Cat- MD (C)-01 - Loại C", "CBW 10 - Loại C"]);
    expect([rows[0].planMeters, rows[0].meters]).toEqual(["", ""]); // chỉ để sẵn tên máy, ô số tự nhập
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

  it("dán cả ngày 3 ca: mỗi khối một ca, không lẫn dòng", () => {
    const rows = sheetRows(KHOAN_CONFIG, [], machines, { year: "2026", month: "12", day: "11" }, types);
    const block = (ca: number) => [`Ca ${ca}, Ngày 01 tháng 12 năm 2026`, "A\tKhoan điện", `1\tCBW 9\t\t\t60\t${ca}0`, `2\tCBW 10\t\t\t60\t${ca}1`];
    const day = [1, 2, 3].flatMap(block).join("\n");
    const out = applySheetPaste(KHOAN_CONFIG, rows, readSheetPaste(parseClipboardGrid(day), machines)!, (key, v) => ({ [key]: v }), {});
    const pick = (ca: string) => out.filter((r) => r.shift === ca && r.meters).map((r) => [r.drillName.split(" - ")[0], r.meters, r.day]);
    expect(pick("1")).toEqual([["CBW 9", "10", "1"], ["CBW 10", "11", "1"]]);
    expect(pick("2")).toEqual([["CBW 9", "20", "1"], ["CBW 10", "21", "1"]]);
    expect(pick("3")).toEqual([["CBW 9", "30", "1"], ["CBW 10", "31", "1"]]);
    expect(out).toHaveLength(rows.length + 4);
    // không kèm tiêu đề: lặp lại cả danh sách → lần thứ k là Ca k
    const bare = readSheetPaste(parseClipboardGrid("CBW 9\t1\nCBW 10\t2\nCBW 9\t3\nCBW 10\t4"), machines)!;
    expect(bare.lines.map((l) => l.when?.shift)).toEqual(["1", "1", "2", "2"]);
  });

  it("chọn Tất cả 3 ca: mỗi ca đủ máy; chọn lại một ca không mất số đã nhập", () => {
    const rows = sheetRows(KHOAN_CONFIG, [], machines, { year: "2026", month: "12", day: "11" }, types);
    rows[0] = { ...rows[0], hardness: "12", meters: "50" };
    const all = allShiftRows(KHOAN_CONFIG, rows, ["1", "2", "3"]);
    expect(all).toHaveLength(rows.length * 3);
    expect(all.map((r) => r.shift)).toEqual(["1", "2", "3"].flatMap((s) => rows.map(() => s)));
    expect([all[rows.length].hardness, all[rows.length].meters, all[rows.length].day]).toEqual(["", "", "11"]);
    expect(allShiftRows(KHOAN_CONFIG, all, ["1", "2", "3"])).toHaveLength(all.length);
    const back = onlyShiftRows(KHOAN_CONFIG, all, "2");
    expect(back).toHaveLength(rows.length + 1);
    expect(back.filter((r) => r.shift === "1").map((r) => r.meters)).toEqual(["50"]);
  });

  it("tô khối Vị trí khoan → Giờ HĐ rồi dán: hàng nhóm (kể cả có số 0 tự tính) bị cắt, máy nào đúng số máy nấy", () => {
    // như ảnh chủ dự án: 4 hàng nhóm A–D, hàng C và D còn số 0 ở NL ĐM / CL
    const sizes = [12, 3, 6, 2];
    const groups = sizes.flatMap((n, g) => Array.from({ length: n }, () => `1|g${g}`));
    const computed = [false, false, false, false, true, true, false, false, true, false];
    const header = (g: number) => ["", "", "", "", "", g === 3 ? "0" : "", "", "", g >= 2 ? "0" : "", ""];
    let id = 0;
    const machine = () => ["", "12,0", "60", String(++id), "0", "", "", "", "", ""];
    const grid = sizes.flatMap((n, g) => [header(g), ...Array.from({ length: n }, machine)]);
    const out = positionalLines(grid, groups, computed);
    expect(out.map((l) => l[3])).toEqual(groups.map((_, i) => String(i + 1)));
    // bảng 3 ca: dán khối ca 1 vào đầu bảng vẫn đúng
    const three = ["1", "2", "3"].flatMap((s) => groups.map((g) => g.replace("1|", `${s}|`)));
    expect(positionalLines(grid, three, computed)).toHaveLength(23);
    // máy đầu chưa có số, chỉ chép cột TH: không được cắt mất dòng máy
    const th = [[""], ...Array.from({ length: 11 }, () => ["5"]), [""], ["7"], ["8"], ["9"]];
    expect(positionalLines(th, groups)).toHaveLength(15);
    expect(positionalLines(th, groups)[0]).toEqual([""]);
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

describe("Khoan — Số máy theo danh mục (2026-12-16)", () => {
  it("lấy Số máy (vehicleNumber), trống thì lấy mã", () => {
    const r = drillMachineItems([
      { code: "DML-K04-OLD", vehicleNumber: "DML K04", machineTypeName: "Máy khoan DML", vehicleRankName: "B" },
      { code: "CBW 9", vehicleNumber: "", machineTypeName: "Máy khoan điện" },
    ]);
    expect(r.map((i) => i.code).sort()).toEqual(["CBW 9", "DML K04 - Loại B"]);
  });
});

import { headerLookup } from "@/modules/deptentry/entryLogic";
describe("Excel Khoan nhận cả tên cột cũ", () => {
  it("'Tên thiết bị' và 'Số máy' đều vào drillName", () => {
    const cfg = KHOAN_CONFIG;
    const m = headerLookup(cfg);
    expect(m.get("so may")).toBe("drillName");
    expect(m.get("ten thiet bi")).toBe("drillName");
  });
});

import { daySummary } from "@/modules/deptentry/sheetLogic";
describe("bảng tổng hợp ngày Khoan (2026-12-16)", () => {
  it("cộng các ca theo máy, nhóm theo chủng loại, % tính lại, TỔNG", () => {
    const mk = (shift: string, m: string, g: string, d: Record<string, string>) => ({ ...newRow(KHOAN_CONFIG), shift, drillName: m, machineType: g, ...d }) as never;
    const rows = [
      mk("1", "CBW 9 - Loại C", "Máy khoan điện", { planMeters: "100", meters: "60", hours: "6", drillingPoint: "V1", hardness: "8" }),
      mk("2", "CBW 9 - Loại C", "Máy khoan điện", { planMeters: "100", meters: "58", hours: "0.5", drillingPoint: "V1", hardness: "8" }),
      mk("1", "CBW 10 - Loại C", "Máy khoan điện", {}),
      mk("1", "DML K04 - Loại C", "Máy khoan DML", { planMeters: "200", meters: "260", fuelActual: "1298" }),
    ];
    const s = daySummary(KHOAN_CONFIG, rows, (r) => !!(r as Record<string, string>).meters || !!(r as Record<string, string>).planMeters);
    expect(s.groups.map((g) => g.title)).toEqual(["A. Máy khoan điện", "B. Máy khoan DML"]);
    const cbw9 = s.groups[0].lines[0];
    expect(cbw9.values.meters).toBe(118);
    expect(cbw9.values.hours).toBe(6.5);
    expect(cbw9.values.ratio).toBe(59);
    expect(cbw9.values.drillingPoint).toBe("V1");
    expect(cbw9.values.hardness).toBe("8"); // độ cứng không cộng dồn
    expect(s.groups[0].lines[1].entered).toBe(false);
    expect(s.total.meters).toBe(378);
    expect(s.total.fuelActual).toBe(1298);
    expect(s.total.ratio).toBe(94.5);
  });
});
