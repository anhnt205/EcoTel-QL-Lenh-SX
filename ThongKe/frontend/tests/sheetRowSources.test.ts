import { describe, expect, it } from "vitest";
import { boundCells, cleanSources, defaultSourcesFor, type SheetSource } from "../src/modules/report/sheet/sheetSources";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

const EMPTY_MODEL: SheetModel = { rows: 30, cols: 60, dataStart: 10, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [], styles: [], cells: [] };

describe("nguồn số liệu theo hàng (biểu nghiệm thu nhiên liệu máy xúc)", () => {
  it("số CẢ THÁNG của nguồn có row được cộng các ngày và đặt đúng hàng/cột; hằng số điền sẵn không cần máy chủ", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT1");
    const p10 = cfg.items.find((s) => s.id === "nt1-15-sl")!;
    const values = { [p10.id]: { "1": 100.5, "2": 200, "30": 50 } };
    const out = boundCells(EMPTY_MODEL, cfg, values, 2026, 11);
    expect(out["15,5"]).toBe(350.5); // P10, TỔNG SL
    expect(out["15,26"]).toBe(1.07); // hằng số: hệ số thiết bị P10
    expect(out["23,26"]).toBe(0.93); // P30 loại A
    expect(out["11,19"]).toBe(205); // dòng nhóm PC1250: lít/1000 m3
    expect(out["17,19"]).toBe(246); // dòng nhóm PC2000
  });

  it("2026-12-23: mỗi máy chỉ còn TỔNG SL (toàn bộ TĐ.m3) và TỔNG NLTH tự động, còn lại gõ tay", () => {
    for (const [code, row, total, fuel, unit] of [["NTNL-CTR-KT1", 21, 5, 38, "CTKT1"], ["NTNL-CT-KT3", 22, 4, 22, "CTKT3"]] as const) {
      const items = defaultSourcesFor(code).items.filter((s) => s.row === row && s.value == null);
      expect(items.map((s) => `${s.col}:${s.measure}`).sort()).toEqual([`${fuel}:fuelExcavator`, `${total}:surveyM3`].sort());
      const sl = items.find((s) => s.col === total)!;
      expect(sl.filters).toMatchObject({ excavatorUnits: [unit], products: [], classes: [] });
    }
  });

  it("đọc lại cấu hình đã lưu giữ nguyên row / value / bộ lọc mã chủng loại hàng", () => {
    const cfg = defaultSourcesFor("NTNL-CT-KT3");
    const back = cleanSources(JSON.parse(JSON.stringify(cfg)));
    expect(back.items).toHaveLength(cfg.items.length);
    const sl = back.items.find((s) => s.id === "nt3-11-sl")!;
    expect(sl.row).toBe(11);
    expect(sl.filters.excavators).toEqual(["P11", "P11."]);
    expect(back.items.find((s) => s.value === 1.07)?.row).toBeDefined();
  });
});

describe("Ctr KT2 (máy xúc điện CTKT2)", () => {
  it("mỗi máy một hàng: TỔNG SL (cột C) theo số trắc địa, đúng đơn vị CTKT2; không có số nào khác", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT2");
    expect(cfg.items).toHaveLength(7);
    const u9 = cfg.items.filter((s) => s.row === 21);
    expect(u9.map((s) => `${s.col}:${s.measure}`)).toEqual(["3:surveyM3"]);
    expect(u9[0].filters).toMatchObject({ excavatorUnits: ["CTKT2"], excavators: ["U9", "U9."] });
  });
});

describe("TỔNG HỢP + DNMM: cột Sản lượng từng máy và nhóm", () => {
  it("máy xúc và dòng nhóm cùng nhận TĐ.m3 cả tháng ở cột D; dòng 18 có công thức sẵn nên không điền", () => {
    const cfg = { items: defaultSourcesFor("NTNL-TONG-HOP-DNMM").items.filter((s) => s.col === 4) }; // cột I (NLTH) kiểm ở nlthExcavator.test.ts
    expect(cfg.items.every((s) => s.col === 4 && s.measure === "surveyM3" && s.row != null)).toBe(true);
    const rows = cfg.items.map((s) => s.row);
    expect(new Set(rows).size).toBe(rows.length); // mỗi hàng đúng một nguồn
    expect(rows).not.toContain(18);
    expect(cfg.items.find((s) => s.row === 22)?.filters.excavators).toEqual(["P10", "P10."]);
    expect(cfg.items.find((s) => s.row === 47)?.filters).toMatchObject({ excavatorUnits: ["CTKT3"], excavators: [] });
  });
});
