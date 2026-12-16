import { describe, expect, it } from "vitest";
import { calcMachine, dayKey, loadMonth, sameData, shiftData, shiftKey, sumDays } from "../src/modules/deptentry/coKhiMonth";
import type { DeptEntry } from "../src/modules/deptentry/entryLogic";

/**
 * Bảng nhập theo tháng của Cơ khí cầu đường (2026-12-16). Công thức đã so với toàn bộ sheet "Chi tiết giờ gạt" tháng 11
 * (34 máy × 31 ngày, 18.972 ô): khớp trừ 2 ô "so sánh" gõ đè tay trong file và 1 ô lệch làm tròn 0,015.
 */
const prior = { kFactor: 1.06, coFactor: 1, fuelEnd: 440 };

describe("Cơ khí — bảng tháng", () => {
  it("tồn đầu nối từ tồn cuối ca trước, tồn cuối trống = tồn đầu + lĩnh", () => {
    const cells = { [shiftKey(1, "1", "hours")]: "7", [shiftKey(1, "1", "coiCap")]: "7", [shiftKey(1, "1", "fuelEnd")]: "230", [shiftKey(1, "3", "fuelIssued")]: "100" };
    const [d1, d2] = calcMachine("155.12", 30, cells, prior);
    expect(d1.shifts["1"]).toMatchObject({ begin: 440, end: 230, used: 210, norm: 200.34, duyTu: 0, caHd: 1, has: true });
    expect(d1.shifts["2"]).toMatchObject({ begin: 230, end: 230, used: 0, has: false });
    expect(d1.shifts["3"]).toMatchObject({ begin: 230, issued: 100, end: 330, used: 0, has: true });
    expect(d2.shifts["1"].begin).toBe(330);
    expect(d1.sum).toMatchObject({ hours: 7, coiCap: 7, used: 210, norm: 200.34, caHd: 1, issued: 100 });
    expect(d1).toMatchObject({ normAdj: 200.34, diff: 9.66, diffAdj: 9.66 });
  });

  it("hệ số gõ một ngày áp cho các ngày sau", () => {
    const calc = calcMachine("155.12", 30, { [dayKey(3, "kFactor")]: "1", [dayKey(5, "coFactor")]: "0.9" }, prior);
    expect(calc.map((d) => d.kFactor).slice(0, 4)).toEqual([1.06, 1.06, 1, 1]);
    expect(calc[2].kTyped).toBe(true);
    expect(calc[3].kTyped).toBe(false);
    expect(calc.map((d) => d.coFactor).slice(3, 6)).toEqual([1, 0.9, 0.9]);
  });

  it("ca chỉ có số 0 (như file) không tạo bản ghi; ca có giờ thì lưu đủ khoá", () => {
    const calc = calcMachine("155.12", 30, { [shiftKey(2, "1", "hours")]: "0", [shiftKey(2, "2", "hours")]: "5", [shiftKey(2, "2", "fuelEnd")]: "400" }, prior);
    expect(shiftData("155.12", "Máy gạt D155A", calc[1], "1")).toBeNull();
    expect(shiftData("155.12", "Máy gạt D155A", calc[1], "2")).toEqual({
      machine: "155.12", machineLine: "Máy gạt D155A", kFactor: 1.06, hours: 5, duyTu: 5, fuelBegin: 440, fuelEnd: 400, fuelUsed: 40,
      fuelNorm: 90.1, coFactor: 1, fuelNormAdj: 90.1, fuelDiff: -50.1, fuelDiffAdj: -50.1,
    });
    expect(sumDays(calc).lastEnd).toBe(400);
  });

  it("đọc lại bản ghi: số tự lấy được không thành ô gõ; tháng trước cho số đầu tháng", () => {
    const e = (id: number, date: string, shift: string, data: Record<string, unknown>): DeptEntry => ({ id, reportDate: date, shiftName: shift, data });
    const l = loadMonth("2026-11", 30, [
      e(1, "2026-10-31", "3", { machine: "155.12", kFactor: 1.06, coFactor: 1, fuelEnd: 440 }),
      e(2, "2026-11-01", "1", { machine: "155.12", kFactor: 1.06, coFactor: 1, fuelBegin: 440, hours: 7, coiCap: 7, fuelEnd: 230 }),
      e(3, "2026-11-02", "Ca 1", { machine: "155.12", kFactor: 1.06, hours: 5, fuelBegin: 230, fuelEnd: 230 }),
    ]);
    expect(l.prior["155.12"]).toEqual(prior);
    expect(l.cells["155.12"]).toEqual({ [shiftKey(1, "1", "hours")]: "7", [shiftKey(1, "1", "coiCap")]: "7", [shiftKey(1, "1", "fuelEnd")]: "230", [shiftKey(2, "1", "hours")]: "5" });
    expect([...l.entries.keys()]).toEqual(["155.12|1|1", "155.12|2|1"]);
  });

  it("so dữ liệu lưu không phân biệt chữ / số", () => {
    expect(sameData({ machine: "155.12", hours: 7 }, { hours: "7.0", machine: "155.12", fuelIssued: null })).toBe(true);
    expect(sameData({ machine: "155.12", hours: 7 }, { machine: "155.12", hours: 6 })).toBe(false);
  });
});
