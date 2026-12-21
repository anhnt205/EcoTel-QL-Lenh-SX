import { describe, expect, it } from "vitest";
import { boundCells, cleanSources, defaultSourcesFor, type SheetSource } from "../src/modules/report/sheet/sheetSources";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

const EMPTY_MODEL: SheetModel = { rows: 30, cols: 60, dataStart: 10, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [], styles: [], cells: [] };

describe("nguồn số liệu theo hàng (biểu nghiệm thu nhiên liệu máy xúc)", () => {
  it("số CẢ THÁNG của nguồn có row được cộng các ngày và đặt đúng hàng/cột; hằng số điền sẵn không cần máy chủ", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT1");
    const p10dat = cfg.items.find((s) => s.id === "nt1-15-dat")!;
    const values = { [p10dat.id]: { "1": 100.5, "2": 200, "30": 50 } };
    const out = boundCells(EMPTY_MODEL, cfg, values, 2026, 11);
    expect(out["15,6"]).toBe(350.5); // P10, Đất 9<F<20
    expect(out["15,26"]).toBe(1.07); // hằng số: hệ số thiết bị P10
    expect(out["23,26"]).toBe(0.93); // P30 loại A
    expect(out["11,19"]).toBe(205); // dòng nhóm PC1250: lít/1000 m3
    expect(out["17,19"]).toBe(246); // dòng nhóm PC2000
  });

  it("Đất = trừ bùn và TCN; Bùn = mã DBTron + B.TRON; TCN = sản phẩm Đất TCN; Than SX tấn", () => {
    const items = defaultSourcesFor("NTNL-CTR-KT1").items.filter((s) => s.row === 21 && s.value == null);
    const byCol = (col: number) => items.find((s) => s.col === col) as SheetSource;
    expect(byCol(6).filters).toMatchObject({ products: ["Dat_SX", "Dat_CN"], excavatorUnits: ["CTKT1"], excavators: ["P27", "P27."] });
    expect(byCol(6).filters.excludeCargoCodes).toContain("DBTron");
    expect(byCol(8).filters.cargoCodes).toEqual(expect.arrayContaining(["DBTron", "B.TRON"]));
    expect(byCol(7).filters.products).toEqual(["Dat_TCN"]);
    expect(byCol(11)).toMatchObject({ measure: "surveyTon" });
    expect(byCol(11).filters.products).toEqual(["Than_SX"]);
  });

  it("CT KT3 đặt cột theo mẫu: Bùn ở cột G, Đất 4<F<8 ở cột I, Than CN tấn ở L, m3 ở M", () => {
    const items = defaultSourcesFor("NTNL-CT-KT3").items.filter((s) => s.row === 22 && s.value == null);
    const cols = Object.fromEntries(items.map((s) => [s.id.split("-").slice(2).join("-"), s.col]));
    expect(cols).toMatchObject({ dat: 6, bun: 7, tcn: 9, "than-m3": 10, "than-t": 11, "cn-t": 12, "cn-m3": 13 });
    expect(items.every((s) => s.filters.excavatorUnits[0] === "CTKT3")).toBe(true);
  });

  it("đọc lại cấu hình đã lưu giữ nguyên row / value / bộ lọc mã chủng loại hàng", () => {
    const cfg = defaultSourcesFor("NTNL-CT-KT3");
    const back = cleanSources(JSON.parse(JSON.stringify(cfg)));
    expect(back.items).toHaveLength(cfg.items.length);
    const bun = back.items.find((s) => s.id === "nt3-11-bun")!;
    expect(bun.row).toBe(11);
    expect(bun.filters.cargoCodes).toContain("B.TRON");
    expect(back.items.find((s) => s.value === 1.07)?.row).toBeDefined();
  });
});

describe("Ctr KT2 (máy xúc điện CTKT2)", () => {
  it("mỗi máy một hàng: Đất ở cột D, Than NK tấn ở E, m3 ở F, đúng đơn vị CTKT2", () => {
    const cfg = defaultSourcesFor("NTNL-CTR-KT2");
    expect(cfg.items).toHaveLength(7 * 4); // + cột NLTH (8) lấy từ màn Nhiên liệu máy xúc
    const u9 = cfg.items.filter((s) => s.row === 21 && s.col !== 8);
    expect(u9.map((s) => `${s.col}:${s.measure}`).sort()).toEqual(["4:surveyM3", "5:surveyTon", "6:surveyM3"]);
    expect(u9.every((s) => s.filters.excavatorUnits[0] === "CTKT2" && s.filters.excavators.includes("U9."))).toBe(true);
    expect(u9.find((s) => s.col === 4)?.filters.classes).toEqual(["Đất"]);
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
