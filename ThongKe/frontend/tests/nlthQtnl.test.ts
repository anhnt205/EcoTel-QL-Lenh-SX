import { describe, expect, it } from "vitest";
import vt1 from "../src/modules/report/sheet/models/NLTH-QTNL-VT1.json";
import vt6 from "../src/modules/report/sheet/models/NLTH-QTNL-VT6.json";
import { evaluator, prepare, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { boundCells, cleanSources, defaultSourcesFor } from "../src/modules/report/sheet/sheetSources";
import { VT_ROWS, VT_TOTAL_ROW } from "../src/modules/report/sheet/vtRows";

const EMPTY_MODEL: SheetModel = { rows: 30, cols: 60, dataStart: 10, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [], styles: [], cells: [] };

describe("biểu QTNL-VTn: số trắc địa theo từng xe", () => {
  it("mỗi hàng xe khai đất / than theo SỐ TRẮC ĐỊA, ca xe, NLĐM hiện hành, nhiên liệu thực tế; lọc đúng PXVT và tên xe", () => {
    const cfg = defaultSourcesFor("NLTH-QTNL-VT1");
    const byId = (id: string) => cfg.items.find((s) => s.id === id)!;
    expect(byId("VT1-10-dat-m3")).toMatchObject({ row: 10, col: 6, measure: "surveyM3" });
    expect(byId("VT1-10-dat-m3").filters).toMatchObject({ units: ["PXVT1"], vehicles: ["CAT-103"], classes: ["Đất"] });
    expect(byId("VT1-10-than-t")).toMatchObject({ col: 9, measure: "surveyTon" });
    expect(byId("VT1-10-than-tkm")).toMatchObject({ col: 10, measure: "surveyTkm" });
    expect(byId("VT1-10-ca")).toMatchObject({ col: 26, measure: "reports" });
    expect(byId("VT1-10-nldm")).toMatchObject({ col: 29, measure: "fuelCurrentNorm" });
    expect(byId("VT1-10-nlsd")).toMatchObject({ col: 34, measure: "fuelUsed" });
  });

  it("số cả tháng cộng các ngày vào đúng hàng; cung độ, tổng Tkm, so sánh là công thức; hàng Cộng cộng các hàng xe", () => {
    const cfg = defaultSourcesFor("NLTH-QTNL-VT1");
    const bound = boundCells(vt1 as unknown as SheetModel, cfg, { "VT1-10-ca": { "1": 3, "2": 2 } }, 2026, 11);
    expect(bound["10,26"]).toBe(5);
    expect(bound["10,5"]).toBe("=IFERROR(G10/F10,0)");
    expect(bound["10,11"]).toBe("=G10+J10");
    expect(bound["10,37"]).toBe("=AH10-AJ10");
    expect(bound[`${VT_TOTAL_ROW.VT1},6`]).toBe(`=SUM(F10:F${VT_TOTAL_ROW.VT1 - 1})`);
  });

  it("đặt vào biểu: cung độ đất = Tkm ÷ m3, tổng Tkm = đất + than, NLĐM so với nhiên liệu thực tế, hàng Cộng", () => {
    const m = vt1 as unknown as SheetModel;
    const cfg = defaultSourcesFor("NLTH-QTNL-VT1");
    const values = {
      "VT1-10-dat-m3": { "1": 100 }, "VT1-10-dat-tkm": { "1": 500 }, "VT1-10-than-t": { "1": 40 }, "VT1-10-than-tkm": { "1": 200 },
      "VT1-10-nldm": { "1": 90 }, "VT1-10-nlsd": { "1": 99 }, "VT1-11-dat-m3": { "1": 50 }, "VT1-11-dat-tkm": { "1": 100 },
    };
    const o = boundCells(m, cfg, values, 2026, 11);
    const get = evaluator(prepare(m), o, 2026, 11);
    expect(get(10, 5)).toBe(5);
    expect(get(10, 8)).toBe(5);
    expect(get(10, 11)).toBe(700);
    expect(get(10, 21)).toBe(500); // TỔNG (U) = số nghiệm thu (G): Tkm đất
    expect(get(10, 25)).toBe(700); // TỔNG Tkm (Y) = K
    expect(get(10, 37)).toBe(9); // 99 - 90
    expect(get(10, 38)).toBe(10);
    expect(get(VT_TOTAL_ROW.VT1, 6)).toBe(150);
    expect(get(VT_TOTAL_ROW.VT1, 5)).toBeCloseTo(600 / 150);
  });

  it("danh sách xe của mẫu: VT6 là xe Scania; mọi hàng đúng tên xe ở cột B của mẫu", () => {
    const m = vt6 as unknown as SheetModel;
    const get = evaluator(prepare(m), {}, 2026, 11);
    for (const [row, name] of VT_ROWS.VT6) expect(String(get(row, 2)).trim()).toBe(name);
  });

  it("đọc lại cấu hình đã lưu giữ nguyên danh sách xe và công thức", () => {
    const cfg = defaultSourcesFor("NLTH-QTNL-VT9");
    const back = cleanSources(JSON.parse(JSON.stringify(cfg)));
    expect(back.items).toHaveLength(cfg.items.length);
    expect(back.items.find((s) => s.id === "VT9-10-dat-m3")?.filters.vehicles).toEqual(["HD-144"]);
    expect(back.items.some((s) => s.formula === "IFERROR(G10/F10,0)")).toBe(true);
  });
});

describe("Chênh lệch TĐ và HS ngày mưa theo PXVT", () => {
  it("chênh lệch: Tkm thống kê (cột C) và nghiệm thu (cột D) theo từng PXVT, E = D − C, hàng Cộng", () => {
    const cfg = defaultSourcesFor("NLTH-CHENH-LECH-TDIA");
    const tk = cfg.items.find((s) => s.id === "cl-13-tk")!;
    expect(tk).toMatchObject({ col: 3, row: 13, measure: "totalTkm" });
    expect(tk.filters.units).toEqual(["PXVT1"]);
    expect(cfg.items.find((s) => s.id === "cl-19-nt")).toMatchObject({ col: 4, row: 19, measure: "surveyTkm" });
    expect(cfg.items.find((s) => s.id === "cl-19-nt")!.filters.units).toEqual(["PXVT9"]);
    const o = boundCells(EMPTY_MODEL, cfg, { "cl-13-tk": { "1": 1000 }, "cl-13-nt": { "1": 900 } }, 2026, 11);
    expect(o["13,3"]).toBe(1000);
    expect(o["13,5"]).toBe("=D13-C13");
    expect(o["23,3"]).toBe("=SUM(C13:C19)");
  });

  it("HS ngày mưa: Tkm chuyến mưa / không mưa tách bằng bộ lọc ngày mưa, nguyên thủy = mưa + không mưa", () => {
    const cfg = defaultSourcesFor("NLTH-HS-NGAY-MUA");
    expect(cfg.items.find((s) => s.id === "hm-14-tk-mua")!.filters).toMatchObject({ units: ["PXVT1"], rainy: "yes" });
    expect(cfg.items.find((s) => s.id === "hm-14-td-khong")!.filters.rainy).toBe("no");
    expect(cfg.items.find((s) => s.id === "hm-20-tk-khong")!.filters.units).toEqual(["PXVT9"]);
    const o = boundCells(EMPTY_MODEL, cfg, {}, 2026, 11);
    expect(o["14,6"]).toBe("=D14+E14");
    expect(o["24,4"]).toBe("=SUM(D14:D20)");
    expect(cleanSources(JSON.parse(JSON.stringify(cfg))).items.find((s) => s.id === "hm-14-tk-mua")!.filters.rainy).toBe("yes");
  });
});
