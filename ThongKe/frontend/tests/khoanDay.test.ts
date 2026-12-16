import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG, variantConfigOf, variantFilter } from "../src/modules/deptentry/entryConfigs";
import { applyFormulas, newRow } from "../src/modules/deptentry/entryLogic";
import { DEFAULT_COLS, calcMachine, calcShift, cellKey, loadDay, newColKey, parseCols, shiftData } from "../src/modules/deptentry/khoanDay";
import { applySheetPaste, dayBlocks, parseClipboardGrid, readSheetPaste } from "../src/modules/deptentry/sheetLogic";

/**
 * Công trường Khoan tách 2 loại nhập (2026-12-16): "Theo dõi sản lượng máy khoan" (bảng ca cũ, gồm cả bản ghi cũ chưa có entryType)
 * và "Chi tiết báo cáo năng suất sử dụng khoan" (bảng ngày theo file "báo cáo năng suất ngày T12" — số liệu dưới lấy từ sheet 01-12).
 */
const TRACK = "Theo dõi sản lượng máy khoan";
const PERF = "Chi tiết báo cáo năng suất sử dụng khoan";

describe("Khoan — 2 loại nhập", () => {
  it("tab Theo dõi giữ bảng ca cũ + bản ghi cũ; tab Năng suất là bảng ngày", () => {
    expect(KHOAN_CONFIG.variants?.map((v) => v.label)).toEqual([TRACK, PERF]);
    const track = variantConfigOf(KHOAN_CONFIG, TRACK);
    expect(track.sheet?.monthBook).toBe(true);
    expect(track.storeKey).toBe("khoan-sheet");
    expect(variantFilter(track)).toEqual({ entryType: ["", TRACK] });
    const perf = variantConfigOf(KHOAN_CONFIG, PERF);
    // 2026-12-16 lần 3: Thêm mới / Sửa mở lại bảng ngày 3 ca nằm ngang (dayGrid); sheet giữ cho trang xem danh sách ngày
    expect(perf.sheet).toMatchObject({ machineField: "drillName", allShifts: true, sideWidth: 8 });
    expect(perf.dayGrid).toBe(true);
    expect(track.sheet?.allShifts).toBe(true);
    expect(variantFilter(perf)).toEqual({ entryType: [PERF] });
  });

  it("công thức như file: Nguyên nhân khác = 8 − giờ; Tổng SL ngày; giờ hoạt động = SP + di chuyển", () => {
    // file R8 (Khoan số 11): ca1 E=6 F=0.5 J=61 → I=1.5; ca2 M=6 R=65 → Q=2; ca3 U=5 Z=40 → Y=3; AA=166; AB=17.5
    const m = "CBW 11 - Loại C";
    const cells = {
      [cellKey(m, "1", "startTime")]: "8h00",
      [cellKey(m, "1", "productHours")]: "6",
      [cellKey(m, "1", "moveHours")]: "0.5",
      [cellKey(m, "1", "meters")]: "61",
      [cellKey(m, "2", "productHours")]: "6",
      [cellKey(m, "2", "meters")]: "65",
      [cellKey(m, "3", "productHours")]: "5",
      [cellKey(m, "3", "meters")]: "40",
    };
    const c = calcMachine(cells, m);
    expect([c.shifts["1"].other, c.shifts["2"].other, c.shifts["3"].other]).toEqual([1.5, 2, 3]);
    expect(c.output).toBe(166);
    expect(c.work).toBe(17.5);
    // máy không nhập gì: Nguyên nhân khác = 8 như file, không lưu bản ghi
    const idle = calcMachine({}, "CBW 14 - Loại C");
    expect(idle.shifts["1"]).toMatchObject({ other: 8, has: false });
    expect(shiftData(PERF, "CBW 14 - Loại C", "Máy khoan điện", idle.shifts["1"])).toBeNull();
    expect(shiftData(PERF, m, "Máy khoan điện", c.shifts["1"])).toEqual({
      entryType: PERF, drillName: m, machineType: "Máy khoan điện", startTime: "8h00", productHours: 6, moveHours: 0.5, otherHours: 1.5, meters: 61, workHours: 6.5,
    });
  });

  it("đọc lại chỉ bản ghi đúng loại", () => {
    const l = loadDay(
      [
        { id: 1, reportDate: "2026-12-01", shiftName: "Ca 2", data: { entryType: PERF, drillName: "DML K04", productHours: 6, meters: 100, otherHours: 2 } },
        { id: 2, reportDate: "2026-12-01", shiftName: "1", data: { drillName: "DML K04", meters: 999 } },
      ],
      PERF,
    );
    expect(l.cells).toEqual({ [cellKey("DML K04", "2", "productHours")]: "6", [cellKey("DML K04", "2", "meters")]: "100", [cellKey("DML K04", "2", "otherHours")]: "2" });
    expect([...l.entries.keys()]).toEqual(["DML K04|2"]);
  });

  it("biểu Tải lên tính lại Nguyên nhân khác / Giờ hoạt động", () => {
    const perf = variantConfigOf(KHOAN_CONFIG, PERF);
    const r = applyFormulas(perf, newRow(perf, { repairHours: "1", productHours: "5.5", moveHours: "0.5" }), undefined);
    expect(r).toMatchObject({ otherHours: "1", workHours: "6" });
  });
});

describe("Khoan — biểu bảng ca 3 ca / ngày", () => {
  const perf = variantConfigOf(KHOAN_CONFIG, PERF);
  const machines = [
    { value: "CBW 11 - Loại C", group: "Máy khoan điện" },
    { value: "DML K04 - Loại C", group: "Máy khoan DML" },
  ];

  it("dán dòng file năng suất (Ca 1 | Ca 2 | Ca 3 cạnh nhau) → tách thành từng ca", () => {
    const text = [
      "TT\tTên Thiết bị\tCa 1 ngày 01 Tháng 12 năm 2026\t\t\t\t\t\t\t\tCa 2 ngày 01 Tháng 12 năm 2026",
      "1\tCBW 11 - Loại C\t8h00\t\t6\t0.5\t\t\t1.5\t61\t16h00\t\t6\t\t\t\t2\t65\t0h00\t\t5\t\t\t\t3\t40\t166\t17.5",
    ].join("\n");
    const p = readSheetPaste(parseClipboardGrid(text), machines, 8)!;
    expect(p.lines.map((l) => [l.when?.shift, l.when?.day, l.cells[0], l.cells[7]])).toEqual([
      ["1", "1", "8h00", "61"],
      ["2", "1", "16h00", "65"],
      ["3", "1", "0h00", "40"],
    ]);
    const rows = applySheetPaste(perf, [], p, (k, v) => ({ [k]: v }), {});
    const byShift = Object.fromEntries(rows.map((r) => [r.shift, r]));
    expect(byShift["1"]).toMatchObject({ drillName: "CBW 11 - Loại C", startTime: "8h00", productHours: "6", moveHours: "0.5", meters: "61" });
    expect(byShift["3"]).toMatchObject({ startTime: "0h00", productHours: "5", meters: "40" });
  });

  it("xem theo ngày: Ca 1 → 3, trong ca theo thứ tự đã nhập, có Cộng ca", () => {
    const e = (id: number, shift: string, order: number, drillName: string, meters: number) => ({ id, reportDate: "2026-12-01", shiftName: `Ca ${shift}`, data: { drillName, meters, sheetOrder: order } });
    const blocks = dayBlocks(KHOAN_CONFIG, [e(1, "2", 1, "A", 5), e(2, "1", 2, "B", 3), e(3, "1", 1, "C", 4)]);
    expect(blocks.map((b) => [b.shift, b.rows.map((r) => r.drillName), b.totals.meters])).toEqual([
      ["1", ["C", "B"], 7],
      ["2", ["A"], 5],
    ]);
  });
});

import { daysBetween } from "@/modules/deptentry/khoanDay";
describe("Năng suất khoan — Thời gian chọn nhiều ngày (2026-12-16)", () => {
  it("liệt kê đủ ngày, qua tháng / năm; đến < từ → một ngày", () => {
    expect(daysBetween("2026-11-29", "2026-12-02")).toEqual(["2026-11-29", "2026-11-30", "2026-12-01", "2026-12-02"]);
    expect(daysBetween("2026-12-31", "2027-01-01")).toEqual(["2026-12-31", "2027-01-01"]);
    expect(daysBetween("2026-12-05", "2026-12-01")).toEqual(["2026-12-05"]);
  });
});

import { dayPasteLines } from "@/modules/deptentry/khoanDay";
describe("Năng suất khoan — dán khối như file (2026-12-16)", () => {
  const T = "\t";
  it("bỏ dòng tiêu đề nhóm trống, giữ dòng máy (luôn có 8,0)", () => {
    const grid = [
      ["8h00", "", "6,0", "0,5", "", "", "1,5", "118,0", "16h00"],
      ["", "", "", "", "", "", "8,0", "", "16h00"],
      ["", "", "", "", "", "", "", "", ""], // Khoan thủy lực CAT MD (chỉ có tên ở cột không chép)
      ["8h00", "", "4,5", "1,5", "", "", "2,0", "100,0", "16h00"],
    ];
    const r = dayPasteLines(grid);
    expect(r.lines.length).toBe(3);
    expect(r.skipped).toBe(1);
    expect(r.droppedCols).toBe(0);
    expect(r.lines[2][7]).toBe("100,0");
  });
  it("chép kèm TT + Tên thiết bị → bỏ 2 cột đầu; dòng nhóm chỉ có tên cũng bỏ", () => {
    const grid = ["1\tKhoan CBW (số 9)\t8h00\t\t6,0", "\tKhoan thủy lực CAT MD\t\t\t", "1\tKhoan CAT-MD1\t8h00\t\t4,5"].map((s) => s.split(T));
    const r = dayPasteLines(grid);
    expect(r.droppedCols).toBe(2);
    expect(r.lines).toEqual([["8h00", "", "6,0"], ["8h00", "", "4,5"]]);
  });
});

describe("Khoan năng suất — bố cục dòng tự sắp (tiêu đề gõ chữ, máy chọn được; 2026-12-16)", () => {
  it("lưu vị trí + tiêu đề nhóm rồi đọc lại đúng bố cục", async () => {
    const { layoutPlaces, layoutFromDay, calcMachine: calc, shiftData: sd, loadDay: ld, cellKey: ck } = await import("../src/modules/deptentry/khoanDay");
    const layout = [
      { k: "title" as const, id: "a", text: "A. Khoan điện" },
      { k: "m" as const, id: "b", machine: "CBW 9" },
      { k: "m" as const, id: "c", machine: "" }, // dòng chưa chọn máy: bỏ qua
      { k: "title" as const, id: "d", text: "Khoan thủy lực CAT MD" },
      { k: "m" as const, id: "e", machine: "CAT-MD1" },
    ];
    const places = layoutPlaces(layout);
    expect([...places]).toEqual([["CBW 9", { rowNo: 1, groupTitle: "A. Khoan điện" }], ["CAT-MD1", { rowNo: 2, groupTitle: "Khoan thủy lực CAT MD" }]]);
    const cells = { [ck("CBW 9", "1", "meters")]: "10", [ck("CAT-MD1", "2", "meters")]: "20" };
    const recs = [
      { id: 1, reportDate: "2026-12-16", shiftName: "2", data: sd("P", "CAT-MD1", "", calc(cells, "CAT-MD1").shifts["2"], places.get("CAT-MD1"))! },
      { id: 2, reportDate: "2026-12-16", shiftName: "1", data: sd("P", "CBW 9", "", calc(cells, "CBW 9").shifts["1"], places.get("CBW 9"))! },
    ];
    expect(recs[0].data).toMatchObject({ rowNo: 2, groupTitle: "Khoan thủy lực CAT MD" });
    const back = layoutFromDay(ld(recs, "P"))!;
    expect(back.map((r) => (r.k === "title" ? `T:${r.text}` : r.machine))).toEqual(["T:A. Khoan điện", "CBW 9", "T:Khoan thủy lực CAT MD", "CAT-MD1"]);
  });

  it("ngày chưa có bản ghi mang vị trí → null (dùng bố cục mặc định)", async () => {
    const { layoutFromDay, loadDay: ld } = await import("../src/modules/deptentry/khoanDay");
    expect(layoutFromDay(ld([{ id: 1, reportDate: "2026-12-01", shiftName: "1", data: { entryType: "P", drillName: "X", meters: 5 } }], "P"))).toBeNull();
  });

  it("đổi máy của dòng chuyển ô sang máy mới; xoá dòng bỏ ô", async () => {
    const { renameCells, dropCells } = await import("../src/modules/deptentry/khoanDay");
    const cells = { "2026-12-16": { "A|1|meters": "5", "AB|1|meters": "7" } };
    expect(renameCells(cells, "A", "Z")).toEqual({ "2026-12-16": { "Z|1|meters": "5", "AB|1|meters": "7" } });
    expect(dropCells(cells, "A")).toEqual({ "2026-12-16": { "AB|1|meters": "7" } });
  });
});

describe("Khoan năng suất — máy nghỉ theo công thức = 8 (file năng suất T12, sheet 01-12, cột Ca 1)", () => {
  // C..J của dòng 6–17 (12 máy khoan điện) đúng như file: bắt đầu | sửa chữa | giờ SP | di chuyển | mất điện | chờ điện | NN khác | SL
  const FILE: string[][] = [
    ["8h00", "", "6", "0.5", "", "", "1.5", "118"],
    ["8h00", "", "", "", "", "", "8", ""],
    ["8h00", "", "6", "0.5", "", "", "1.5", "61"],
    ["", "", "6", "", "", "", "2", "60"],
    ["8h00", "", "", "", "", "", "8", ""],
    ["8h00", "", "", "", "", "", "8", ""],
    ["", "", "6", "0.5", "", "", "1.5", "60"],
    ["", "", "", "", "", "", "8", ""],
    ["", "", "", "", "", "", "8", ""],
    ["", "", "6", "0.5", "", "", "1.5", "70"],
    ["8h00", "", "6", "0.5", "", "", "1.5", "61"],
    ["", "", "", "2", "", "", "6", ""],
  ];
  const KEYS = ["startTime", "repairHours", "productHours", "moveHours", "powerOutHours", "powerWaitHours", null, "meters"];

  it("ngày đã có số: 12 máy khoan điện: Nguyên nhân khác Ca 1 cộng = 55,5 như file (máy nghỉ = 8)", async () => {
    const { calcMachine: calc, cellKey: ck, dayActive: active, shiftData: sd } = await import("../src/modules/deptentry/khoanDay");
    const cells: Record<string, string> = {};
    FILE.forEach((line, i) => line.forEach((v, j) => KEYS[j] && v && (cells[ck(`M${i}`, "1", KEYS[j]!)] = v)));
    const on = active(cells);
    const calcs = FILE.map((_, i) => calc(cells, `M${i}`, on));
    expect(calcs.reduce((a, c) => a + c.shifts["1"].other, 0)).toBe(55.5);
    expect(calcs.reduce((a, c) => a + (c.shifts["1"].output ?? 0), 0)).toBe(430);
    // máy nghỉ cả ca (dòng 13 của file) vẫn lưu bản ghi Nguyên nhân khác = 8
    expect(sd("P", "M7", "", calcs[7].shifts["1"])).toEqual({ entryType: "P", drillName: "M7", otherHours: 8 });
  });

  it("ngày chưa nhập gì: không hiện / không lưu số nào", async () => {
    const { calcMachine: calc, dayActive: active, shiftData: sd } = await import("../src/modules/deptentry/khoanDay");
    const c = calc({}, "M0", active({}));
    expect(c.shifts["1"].has).toBe(false);
    expect(sd("P", "M0", "", c.shifts["1"])).toBeNull();
  });
});

describe("Năng suất — mẫu cột dùng chung (2026-12-17: tiêu đề gõ được, thêm / xoá cột, 3 ca giống nhau)", () => {
  it("mẫu hỏng / thiếu cột bắt buộc → mẫu mặc định", () => {
    expect(parseCols(null)).toBe(DEFAULT_COLS);
    expect(parseCols("không phải json")).toBe(DEFAULT_COLS);
    expect(parseCols(JSON.stringify(DEFAULT_COLS.filter((c) => c.kind !== "output")))).toBe(DEFAULT_COLS);
    // khoá hệ thống (drillName…) không làm cột được → bị bỏ
    expect(parseCols(JSON.stringify([...DEFAULT_COLS, { key: "drillName", label: "x", kind: "num" }]))).toEqual(DEFAULT_COLS);
  });

  it("cột số mới trước Nguyên nhân khác được trừ vào 8 giờ, lưu và đọc lại được", () => {
    const at = DEFAULT_COLS.findIndex((c) => c.kind === "other");
    const key = newColKey(DEFAULT_COLS);
    const spec = [...DEFAULT_COLS.slice(0, at), { key, label: "Chờ nổ mìn (giờ)", kind: "num" as const }, ...DEFAULT_COLS.slice(at)];
    expect(parseCols(JSON.stringify(spec))).toEqual(spec);
    const cells = { [cellKey("M1", "1", "productHours")]: "5", [cellKey("M1", "1", key)]: "1,5" };
    const sc = calcShift(cells, "M1", "1", false, spec);
    expect(sc.other).toBe(1.5);
    const data = shiftData("P", "M1", "Khoan", sc, undefined, spec)!;
    expect(data[key]).toBe(1.5);
    const back = loadDay([{ id: 1, reportDate: "2026-12-01", shiftName: "Ca 1", data } as never], "P");
    expect(back.cells[cellKey("M1", "1", key)]).toBe("1.5");
  });

  it("đổi tên cột không đổi công thức (theo khoá, không theo tiêu đề)", () => {
    const spec = DEFAULT_COLS.map((c) => ({ ...c, label: `${c.label} đã sửa` }));
    const cells = { [cellKey("M1", "1", "repairHours")]: "2" };
    expect(calcMachine(cells, "M1", false, spec).shifts["1"].other).toBe(6);
  });
});
