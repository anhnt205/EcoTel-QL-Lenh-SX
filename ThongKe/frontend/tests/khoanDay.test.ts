import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG, variantConfigOf, variantFilter } from "../src/modules/deptentry/entryConfigs";
import { applyFormulas, newRow } from "../src/modules/deptentry/entryLogic";
import { calcMachine, cellKey, loadDay, shiftData } from "../src/modules/deptentry/khoanDay";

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
    expect(perf.sheet).toBeUndefined();
    expect(perf.dayGrid).toBe(true);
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
    expect(l.cells).toEqual({ [cellKey("DML K04", "2", "productHours")]: "6", [cellKey("DML K04", "2", "meters")]: "100" });
    expect([...l.entries.keys()]).toEqual(["DML K04|2"]);
  });

  it("biểu Tải lên tính lại Nguyên nhân khác / Giờ hoạt động", () => {
    const perf = variantConfigOf(KHOAN_CONFIG, PERF);
    const r = applyFormulas(perf, newRow(perf, { repairHours: "1", productHours: "5.5", moveHours: "0.5" }), undefined);
    expect(r).toMatchObject({ otherHours: "1", workHours: "6" });
  });
});
