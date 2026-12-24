import { describe, expect, it } from "vitest";
import { boundCells, cleanSources, defaultSourcesFor, type SheetSource } from "../src/modules/report/sheet/sheetSources";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

const EMPTY_MODEL: SheetModel = { rows: 30, cols: 60, dataStart: 10, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [], styles: [], cells: [] };

describe("nguồn số liệu theo hàng (biểu nghiệm thu nhiên liệu máy xúc)", () => {
  it("số CẢ THÁNG của nguồn có row được cộng các ngày và đặt đúng hàng/cột; hằng số điền sẵn không cần máy chủ", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT1");
    const p10 = cfg.items.find((s) => s.id === "nt1-15-nlth")!;
    const values = { [p10.id]: { "1": 100.5, "2": 200, "30": 50 } };
    const out = boundCells(EMPTY_MODEL, cfg, values, 2026, 11);
    expect(out["15,38"]).toBe(350.5); // P10, TỔNG NLTH
    expect(out["15,5"]).toBeUndefined(); // TỔNG SL = công thức của mẫu (2026-12-24)
    expect(out["15,26"]).toBe(1.07); // hằng số: hệ số thiết bị P10
    expect(out["23,26"]).toBe(0.93); // P30 loại A
    expect(out["11,19"]).toBe(205); // dòng nhóm PC1250: lít/1000 m3
    expect(out["17,19"]).toBe(246); // dòng nhóm PC2000
  });

  it("2026-12-24: TỔNG SL = công thức cộng các cột m3 của mẫu (không lấy TĐ.m3); chỉ TỔNG NLTH tự động", () => {
    for (const [code, row, fuel, unit] of [["NTNL-CTR-KT1", 21, 38, "CTKT1"], ["NTNL-CT-KT3", 22, 22, "CTKT3"]] as const) {
      const items = defaultSourcesFor(code).items.filter((s) => s.row === row && s.value == null);
      expect(items.map((s) => `${s.col}:${s.measure}`)).toEqual([`${fuel}:fuelExcavator`]);
      expect(items[0].filters).toMatchObject({ excavatorUnits: [unit], products: [], classes: [] });
    }
  });

  it("đọc lại cấu hình đã lưu giữ nguyên row / value / bộ lọc mã chủng loại hàng", () => {
    const cfg = defaultSourcesFor("NTNL-CT-KT3");
    const back = cleanSources(JSON.parse(JSON.stringify(cfg)));
    expect(back.items).toHaveLength(cfg.items.length);
    const sl = back.items.find((s) => s.id === "nt3-11-nlth")!;
    expect(sl.row).toBe(11);
    expect(sl.filters.excavators).toEqual(["P11", "P11."]);
    expect(back.items.find((s) => s.value === 1.07)?.row).toBeDefined();
  });
});

describe("Ctr KT2 (máy xúc điện CTKT2)", () => {
  it("2026-12-24: TỔNG SL (cột C) = Đất (D) + Than NK m3 (F) mỗi máy; không có số tự động nào khác", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT2");
    expect(cfg.items).toHaveLength(7);
    const u9 = cfg.items.filter((s) => s.row === 21);
    expect(u9.map((s) => `${s.col}:${s.formula}`)).toEqual(["3:D21+F21"]);
    const out = boundCells(EMPTY_MODEL, cfg, {}, 2026, 11);
    expect(out["21,3"]).toBe("=D21+F21"); // Đất + Than NK (m3), không cộng Than NK (tấn) — 2026-12-24 "kt2 không cộng cột than nk tấn nhá, cột đất chứ"

  });
});
