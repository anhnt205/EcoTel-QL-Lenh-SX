import { describe, it, expect } from "vitest";
import { groupLinesIntoYears, mudGroupOfCode, planLine, toLines, type MudSplitResponse } from "../src/modules/catalog/mudsplit/mudSplitTypes";

// 2026-12-04 — Hệ số tách bùn theo xe: theo năm, mỗi xe một dòng, 4 cột như sheet ĐẤT (gộp theo nhóm bùn)
describe("Hệ số tách bùn — gộp theo nhóm bùn", () => {
  const groupOf = (id: number | null) => (id === 1 || id === 2 ? "TRON" : id === 3 || id === 4 ? "CHAN" : null);
  const rec = (id: number, cargo: number, nk: number | null, kr: number | null, period = "01/2026 - 12/2026", vehicleId = 134): MudSplitResponse => ({
    id, period, vehicleId, vehicleName: String(vehicleId), cargoTypeId: cargo, cargoTypeName: null, mudBlock: nk, mudLoose: kr,
  });

  it("nhận nhóm theo mã chủng loại hàng", () => {
    expect(mudGroupOfCode("B.TRON")).toBe("TRON");
    expect(mudGroupOfCode("B.TRON.CN")).toBe("TRON");
    expect(mudGroupOfCode("B.chan")).toBe("CHAN");
    expect(mudGroupOfCode("B.Chan.CN")).toBe("CHAN");
    expect(mudGroupOfCode("DBChan")).toBeNull();
  });

  it("4 bản ghi phẳng của một xe + khoảng tháng → 1 dòng 4 cột (như xe 134 trong Book3)", () => {
    const lines = toLines([rec(1, 1, 11.1, null), rec(2, 2, 11.1, null), rec(3, 3, 16, 19), rec(4, 4, 16, 19), rec(5, 9, 1, 1)], groupOf);
    expect(lines).toHaveLength(1);
    expect(lines[0]).toMatchObject({ tronNk: 11.1, tronKr: null, chanNk: 16, chanKr: 19 });
    expect(lines[0].records.map((r) => r.id)).toEqual([1, 2, 3, 4]);
    const years = groupLinesIntoYears([...lines, ...toLines([rec(6, 1, 5, null, "01/2025 - 06/2025")], groupOf)]);
    expect(years.map((y) => y.year)).toEqual([2026, 2025]);
  });

  it("ghi một dòng xuống: sửa bản ghi có sẵn, thêm bản ghi thiếu, xoá nhóm để trống", () => {
    const cargos = [
      { id: 1, group: "TRON" as const },
      { id: 2, group: "TRON" as const },
      { id: 3, group: "CHAN" as const },
      { id: 4, group: "CHAN" as const },
    ];
    const ops = planLine(
      { vehicleId: 134, period: "01/2026 - 12/2026", tronNk: 12, tronKr: null, chanNk: null, chanKr: null, note: null },
      [rec(1, 1, 11.1, null), rec(3, 3, 16, 19)],
      cargos,
    );
    expect(ops).toEqual([
      { kind: "update", id: 1, payload: { period: "01/2026 - 12/2026", vehicleId: 134, cargoTypeId: 1, mudBlock: 12, mudLoose: null, note: null } },
      { kind: "create", payload: { period: "01/2026 - 12/2026", vehicleId: 134, cargoTypeId: 2, mudBlock: 12, mudLoose: null, note: null } },
      { kind: "delete", id: 3 },
    ]);
  });
});
