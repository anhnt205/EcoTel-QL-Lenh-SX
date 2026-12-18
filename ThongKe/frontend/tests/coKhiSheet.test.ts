import { describe, expect, it } from "vitest";
import { CO_KHI_CONFIG, ENTRY_CONFIGS } from "../src/modules/deptentry/entryConfigs";
import { coKhiMachineItems, lineName } from "../src/modules/deptentry/coKhiLogic";
import { applyFormulas, configProblems, newRow, type DeptEntry } from "../src/modules/deptentry/entryLogic";
import { applyCarry, carryMark, hasEntered, monthRows } from "../src/modules/deptentry/sheetLogic";

/** Số lấy từ file "GIỜ GẠT TH11-2026" sheet "Chi tiết giờ gạt" (chủ dự án gửi 2026-12-15). Toàn file đã so khớp 3.441 dòng-ca. */
const calc = (v: Record<string, string>) => applyFormulas(CO_KHI_CONFIG, newRow(CO_KHI_CONFIG, v), undefined);

describe("Cơ khí cầu đường — công thức như Excel", () => {
  it("cấu hình hợp lệ, vẫn đủ 4 màn", () => {
    expect(configProblems(CO_KHI_CONFIG)).toEqual([]);
    expect(ENTRY_CONFIGS.map((c) => c.slug)).toEqual(["sang-tuyen", "khoan", "co-khi", "the-kho", "nhien-lieu"]);
  });

  it("D155A: sửa chữa ×17, cơi cạp ×27, × hệ số loại; tiêu thụ = tồn đầu + lĩnh − tồn cuối (155.12 ngày 3 và ngày 6 ca 1)", () => {
    const d3 = calc({ machine: "155.12", kFactor: "1.06", hours: "2", suaChua: "2", fuelBegin: "440", fuelEnd: "420" });
    expect(d3).toMatchObject({ duyTu: "0", fuelNorm: "36.04", fuelUsed: "20", fuelNormAdj: "36.04", fuelDiff: "-16.04" });
    const d6 = calc({ machine: "155.12", kFactor: "1.06", hours: "7", coiCap: "7", fuelBegin: "420", fuelEnd: "230" });
    expect(d6).toMatchObject({ fuelNorm: "200.34", fuelUsed: "190", fuelDiff: "-10.34" });
  });

  it("giờ không chia công việc tính là duy tu (×17); di chuyển không tính định mức máy gạt", () => {
    expect(calc({ machine: "D8R.4", kFactor: "1", hours: "6", diChuyen: "1" })).toMatchObject({ duyTu: "5", fuelNorm: "85" });
    expect(calc({ machine: "D8R.4", kFactor: "1", hours: "6", kt1: "2", baiThai: "1", coiCap: "1" })).toMatchObject({ duyTu: "2", fuelNorm: String(2 * 19 + 23 + 28 + 2 * 17) });
  });

  it("máy san: (giờ − di chuyển) × 15 / 16; H6, C3, V1: cả giờ di chuyển", () => {
    expect(calc({ machine: "14M.8", kFactor: "1.06", hours: "7", diChuyen: "1" }).fuelNorm).toBe("95.4");
    expect(calc({ machine: "14.10", kFactor: "1.04", hours: "7", diChuyen: "1" }).fuelNorm).toBe("99.84");
    expect(calc({ machine: "H6", kFactor: "1.07", hours: "7", diChuyen: "1" }).fuelNorm).toBe("97.37");
    expect(calc({ machine: "C3", kFactor: "1", hours: "2" }).fuelNorm).toBe("21");
  });

  it("thiếu hệ số loại / tồn → để trống, không đoán; HS cty trống = 1", () => {
    expect(calc({ machine: "155.13", hours: "7" }).fuelNorm).toBe("");
    expect(calc({ machine: "155.13", kFactor: "1", hours: "1", fuelBegin: "100" }).fuelUsed).toBe("");
    expect(calc({ machine: "155.13", kFactor: "1", hours: "1", coFactor: "0.9" }).fuelNormAdj).toBe("15.3");
  });

  it("danh sách máy: chỉ đơn vị Cơ khí cầu đường, chia nhóm, xếp như file", () => {
    const ck = (code: string, id: number) => ({ id, code, departmentName: "Công trường Cơ khí Cầu đường" });
    const items = coKhiMachineItems([
      ck("V1", 1), ck("D8R.11", 2), ck("14.10", 3), ck("155.12", 4), ck("H6", 5), ck("D8R.10", 6), ck("14M.11", 7),
      { id: 8, code: "P19", departmentName: "Công trường Khai thác 1" },
      ck("14M.5", 9), ck("D8.13", 10), ck("C3", 11), ck("D8R.2", 12), ck("G.GD705-4-03.", 13),
    ]);
    // thứ tự sheet "Chi tiết giờ gạt": D8R.2…D8R.10, D8R.11, D8.13; 14M.5, 14.10, 14M.11 (xen theo số); H6, C3, V1
    expect(items.map((i) => i.code)).toEqual(["155.12", "D8R.2", "D8R.10", "D8R.11", "D8.13", "14M.5", "14.10", "14M.11", "H6", "C3", "V1", "G.GD705-4-03."]);
    expect(items.map((i) => i.machineTypeName)).toEqual([
      "Máy gạt D155A", "Máy gạt CAT D8", "Máy gạt CAT D8", "Máy gạt CAT D8", "Máy gạt CAT D8",
      "Máy san CAT 14M / 14", "Máy san CAT 14M / 14", "Máy san CAT 14M / 14", "Máy H6, C3, V1", "Máy H6, C3, V1", "Máy H6, C3, V1", "Máy khác",
    ]);
    expect(lineName("G.GD705-4-03.")).toBe("Máy khác");
  });
});

describe("Cơ khí cầu đường — lấy từ ca trước", () => {
  const row = (v: Record<string, string>) => newRow(CO_KHI_CONFIG, { year: "2026", month: "11", day: "5", ...v });
  const saved = (id: number, date: string, shift: string, data: Record<string, unknown>): DeptEntry => ({ id, reportDate: date, shiftName: `Ca ${shift}`, data });

  it("tồn đầu = tồn cuối lần gần nhất đã lưu của cùng máy; hệ số loại lấy lại", () => {
    const prior = [
      saved(1, "2026-11-04", "3", { machine: "155.12", fuelEnd: 420, kFactor: 1.06 }),
      saved(2, "2026-11-04", "2", { machine: "155.12", fuelEnd: 500, kFactor: 1.06 }),
      saved(3, "2026-11-04", "3", { machine: "D8R.4", fuelEnd: 77 }),
    ];
    const out = applyCarry(CO_KHI_CONFIG, [row({ machine: "155.12", shift: "1" })], prior)!;
    expect(out[0]).toMatchObject({ fuelBegin: "420", kFactor: "1.06" });
  });

  it("nhập nhiều ca một lúc: ca 2 lấy tồn cuối ca 1 vừa gõ, gõ lại ca 1 thì ca 2 theo; người dùng sửa tay thì giữ", () => {
    let rows = [row({ machine: "155.12", shift: "1", fuelEnd: "300" }), row({ machine: "155.12", shift: "2" })];
    rows = applyCarry(CO_KHI_CONFIG, rows, [])!;
    expect(rows[1].fuelBegin).toBe("300");
    rows = applyCarry(CO_KHI_CONFIG, [{ ...rows[0], fuelEnd: "250" }, rows[1]], [])!;
    expect(rows[1].fuelBegin).toBe("250");
    const typed = { ...rows[1], fuelBegin: "260" };
    expect(applyCarry(CO_KHI_CONFIG, [rows[0], typed], [])).toBeNull();
    expect(typed[carryMark("fuelBegin")]).toBe("250");
  });

  it("đổ đủ tháng: mỗi máy đủ 30/31 ngày × ca, giữ dòng đã nhập", () => {
    const ms = [{ value: "155.12", group: "Máy gạt D155A" }, { value: "D8R.2", group: "Máy gạt CAT D8" }];
    const empty = monthRows(CO_KHI_CONFIG, [], ms, 2026, 11, []);
    expect(empty).toHaveLength(60);
    expect(empty.slice(0, 2).map((r) => [r.machine, r.day, r.shift])).toEqual([["155.12", "1", ""], ["155.12", "2", ""]]);
    expect(empty[30].machine).toBe("D8R.2");
    const typed = { ...empty[4], hours: "7" }; // 155.12 ngày 5, chưa chọn ca
    const other = row({ machine: "155.12", month: "10", day: "31", shift: "3", hours: "5" });
    const all = monthRows(CO_KHI_CONFIG, [typed, ...empty.slice(5), other], ms, 2026, 11, ["1", "2", "3"]);
    expect(all).toHaveLength(181);
    expect(all[12]).toMatchObject({ machine: "155.12", day: "5", shift: "1", hours: "7" });
    expect(all[13]).toMatchObject({ day: "5", shift: "2" });
    expect(all[180]).toBe(other);
    expect(monthRows(CO_KHI_CONFIG, [], ms, 2026, 12, ["1"])).toHaveLength(62);
  });

  it("ô lấy từ ca trước không làm dòng thành 'đã nhập'", () => {
    expect(hasEntered(CO_KHI_CONFIG, row({ machine: "155.12", shift: "1", fuelBegin: "420", kFactor: "1.06" }))).toBe(false);
    expect(hasEntered(CO_KHI_CONFIG, row({ machine: "155.12", shift: "1", hours: "7" }))).toBe(true);
  });
});
