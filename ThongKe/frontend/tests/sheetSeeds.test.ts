import { describe, expect, it } from "vitest";
import kt1 from "../src/modules/report/sheet/models/NTNL-CTR-KT1.json";
import { compileFormula } from "../src/modules/report/sheet/sheetFormula";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";
import { defaultSourcesFor } from "../src/modules/report/sheet/sheetSources";
import { seedCells } from "../src/modules/report/sheet/sheetSeeds";

const model = kt1 as unknown as SheetModel;
const cfg = defaultSourcesFor("NTNL-CTR-KT1");

describe("nạp sẵn số nhập tay từ Excel tháng 11", () => {
  it("chỉ nạp cho tháng 11/2026, tháng khác không có số nạp sẵn", () => {
    expect(Object.keys(seedCells("NTNL-CTR-KT1", "2026-11", model, cfg)).length).toBeGreaterThan(50);
    expect(seedCells("NTNL-CTR-KT1", "2026-12", model, cfg)).toEqual({});
    expect(seedCells("KHONG-CO", "2026-11", model, cfg)).toEqual({});
  });

  it("không đè số tự động / hằng số khai sẵn và không nạp vào ô công thức", () => {
    const seeds = seedCells("NTNL-CTR-KT1", "2026-11", model, cfg);
    expect(seeds["15,5"]).toBeUndefined(); // TỔNG SL của P10: số tự động
    expect(seeds["15,6"]).toBe(80942); // từ 2026-12-23 cột Đất gõ tay → nạp số Excel tháng 11
    expect(seeds["15,26"]).toBeUndefined(); // hệ số thiết bị: hằng số khai sẵn
    expect(seeds["15,27"]).toBeUndefined(); // ô công thức NLĐM
    expect(seeds["15,18"]).toBe(26.5); // giờ xúc tải của P10 trong file Excel
  });

  it("Excel có thêm dòng '(trong đó PV KC2)' → dòng máy phát 100KVA và các dòng sau lùi lên 1 dòng cho khớp mẫu", () => {
    const seeds = seedCells("NTNL-CTR-KT1", "2026-11", model, cfg);
    expect(Object.keys(seeds).some((k) => Number(k.split(",")[0]) === 29)).toBe(false); // mẫu chỉ có tới dòng 28 trong vùng máy
  });
});

describe("công thức Excel có đối số trống", () => {
  it("SUM(E11,E17,,E24) bỏ qua đối số trống thay vì báo #NAME?", () => {
    const values: Record<string, number> = { "11,5": 10, "17,5": 20, "24,5": 5 };
    expect(compileFormula("SUM(E11,E17,,E24)")((r, c) => values[`${r},${c}`] ?? null)).toBe(35);
  });
});
