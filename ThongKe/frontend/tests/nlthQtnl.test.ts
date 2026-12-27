import { describe, expect, it } from "vitest";
import vt1 from "../src/modules/report/sheet/models/NLTH-QTNL-VT1.json";
import vt4 from "../src/modules/report/sheet/models/NLTH-QTNL-VT4.json";
import vt5 from "../src/modules/report/sheet/models/NLTH-QTNL-VT5.json";
import vt6 from "../src/modules/report/sheet/models/NLTH-QTNL-VT6.json";
import vt9 from "../src/modules/report/sheet/models/NLTH-QTNL-VT9.json";
import { buildRowDynModel, cleanRowLayout, ROW_DYN_SPECS, rowDynLayout, rowDynRequest, rowDynSources } from "../src/modules/report/sheet/rowDynamic";
import { evaluator, prepare, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { boundCells, cleanSources, defaultSourcesFor } from "../src/modules/report/sheet/sheetSources";
import { VT_LIST_ID } from "../src/modules/report/sheet/vtDynamic";

const EMPTY_MODEL: SheetModel = { rows: 30, cols: 60, dataStart: 10, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [], styles: [], cells: [] };

/** Nguồn tách theo xe trả về như máy chủ: khoá "id|PXVT1|tên xe" → số cả tháng đặt ở ngày 1. */
const vtValues = (unit: string, per: Record<string, Record<string, number>>) => {
  const out: Record<string, Record<string, number>> = {};
  for (const [veh, ms] of Object.entries(per)) for (const [id, v] of Object.entries(ms)) out[`${id}|${unit}|${veh}`] = { "1": v };
  return out;
};

describe("biên bản nghiệm thu nhiên liệu từng xe QTNL-VTn (dựng theo QTNL.xlsx, hàng tự sinh theo xe có chuyến)", () => {
  const spec = ROW_DYN_SPECS["NLTH-QTNL-VT1"];
  const tpl = vt1 as unknown as SheetModel;

  it("danh sách xe lấy từ nguồn xe có chuyến của đơn vị, xếp theo chữ như hàm SORT của Excel, kèm Phân loại xe", () => {
    const values = { ...vtValues("PXVT1", { "CAT-94": { [VT_LIST_ID]: 3 }, "CAT-931": { [VT_LIST_ID]: 1 }, "CAT-945": { [VT_LIST_ID]: 2 }, "CAT-106": { [VT_LIST_ID]: 4 } }), ...vtValues("PXVT4", { "HD-1": { [VT_LIST_ID]: 9 } }) };
    const g = rowDynLayout(spec, [], { values, vehicleClasses: { "PXVT1|CAT-106": "CAT773E_C" } });
    expect(g).toHaveLength(1);
    expect(g[0].machines).toEqual(["CAT-106", "CAT-931", "CAT-94", "CAT-945"]); // "CAT-931" < "CAT-94" < "CAT-945": so từng ký tự
    expect(g[0].info).toEqual({ "CAT-106": "CAT773E_C" });
    expect(rowDynLayout(spec, [], { values: {} })).toEqual([]);
  });

  it("yêu cầu máy chủ: mọi nguồn tách theo xe, lọc đơn vị; số nghiệm thu = số trắc địa, đất / than riêng", () => {
    const req = rowDynRequest(spec) as { id: string; measure: string; filters: { units: string[]; classes: string[] }; splitBy?: string }[];
    expect(req.every((r) => r.splitBy === "vehicle" && r.filters.units[0] === "PXVT1")).toBe(true);
    const by = (id: string) => req.find((r) => r.id === id)!;
    expect(by(VT_LIST_ID).measure).toBe("reports");
    expect(by("dat-m3")).toMatchObject({ measure: "surveyM3", filters: { classes: ["Đất"] } });
    expect(by("than-tkm")).toMatchObject({ measure: "surveyTkm", filters: { classes: ["Than"] } });
    expect(by("eb").measure).toBe("fuelQdSurvey");
    expect(by("eg").measure).toBe("fuelCurSurvey");
    expect(by("qd").measure).toBe("fuelQd");
    expect(by("ei").measure).toBe("fuelInitial");
    expect(by("nlsd").measure).toBe("fuelUsed");
    expect(by("ca").measure).toBe("reports");
  });

  it("dựng hàng: mỗi xe một dòng, Cộng + ghi chú + khối ký dời xuống, công thức Cộng theo số xe", () => {
    const g = [{ name: "Xe", machines: ["CAT-106", "CAT-107", "CAT-108"], info: { "CAT-106": "CAT773E_C" } }];
    const m = buildRowDynModel(tpl, spec, g);
    expect(m.rows).toBe(tpl.rows - (52 - 13));
    const get = evaluator(prepare(m), {}, 2026, 11);
    expect([get(10, 2), get(11, 2), get(12, 2)]).toEqual(["CAT-106", "CAT-107", "CAT-108"]);
    expect([get(10, 1), get(12, 1)]).toEqual([1, 3]);
    expect(get(10, 3)).toBe("CAT773E_C");
    expect(get(10, 4)).toBe("CAT-106_VT1"); // D = số xe + "_" + VT (công thức của mẫu, đổi hàng)
    expect(get(12, 4)).toBe("CAT-108_VT1");
    expect(String(get(13, 1)).trim()).toBe("Cộng:");
    expect(m.merges.some(([r1, c1, , c2]) => r1 === 13 && c1 === 1 && c2 === 4)).toBe(true);
    expect(m.cells.some(([r, c, , k, v]) => r === 13 && c === 6 && k === "f" && v === "SUM(F10:F12)")).toBe(true);
    // khối ký dời theo: mẫu ở hàng 55 (Người lập biểu) → 55 - 39
    expect(String(get(55 - 39, 1)).trim()).toBe("Người lập biểu");
    expect(m.hiddenCols).toEqual(expect.arrayContaining([12, 44, 45]));
  });

  it("số đặt vào bảng: E = cung độ đất (TĐ.Tkm ÷ TĐ.tấn), AC = AD + dầu giải trình, Cộng cộng các xe, không hiện lỗi chia 0", () => {
    const g = [{ name: "Xe", machines: ["CAT-106", "CAT-107"] }];
    const m = buildRowDynModel(tpl, spec, g);
    const cfg = rowDynSources(spec, g);
    const values = vtValues("PXVT1", {
      "CAT-106": { "dat-m3": 100, "dat-tkm": 500, "dat-tan": 200, "than-tan": 40, "than-tkm": 200, "ca": 33, qd: 1000, eb: 900, eg: 800, ei: 980, nlsd: 850 },
      "CAT-107": { "dat-m3": 50, "dat-tkm": 100, "dat-tan": 100 }, // không có than, không có nhiên liệu
    });
    const o = boundCells(m, cfg, values, 2026, 11);
    o["10,31"] = 25; // AE: dầu giải trình gõ tay
    const get = evaluator(prepare(m), o, 2026, 11);
    expect(get(10, 6)).toBe(100);
    expect(get(10, 5)).toBe(2.5); // 500 ÷ 200 tấn (không phải ÷ m3 = 5)
    expect(get(10, 8)).toBe(5); // cung độ than = 200 ÷ 40
    expect(get(10, 11)).toBe(700); // tổng Tkm = đất + than
    expect(get(10, 26)).toBe(33);
    expect(get(10, 27)).toBe(1000);
    expect(get(10, 28)).toBe(900);
    expect(get(10, 30)).toBe(800);
    expect(get(10, 29)).toBe(825); // AC = AD + AE
    expect(get(10, 34)).toBe(850);
    expect(get(10, 37)).toBe(25); // AK = AH − AJ = 850 − 825
    expect(get(10, 40)).toBe(980);
    expect(get(11, 11)).toBe(100);
    expect(get(11, 5)).toBe(1);
    expect(get(11, 8)).toBe(""); // không có than: ô trống như Excel
    expect(get(12, 6)).toBe(150); // Cộng
    expect(get(12, 11)).toBe(800);
    expect(get(12, 34)).toBe(850);
    expect(get(11, 38)).not.toBeUndefined();
  });

  it("bản lưu giữ bố cục xe và Phân loại xe để mở lại đúng như lúc lưu", () => {
    const g = [{ name: "Xe", machines: ["CAT-106"], info: { "CAT-106": "CAT773E_C" } }];
    expect(cleanRowLayout(JSON.parse(JSON.stringify(g)))).toEqual(g);
    expect(cleanRowLayout([{ name: "Xe", machines: ["A"], info: { A: 1 } }])).toEqual([{ name: "Xe", machines: ["A"] }]);
  });

  it("mỗi sheet của QTNL.xlsx: dòng Cộng của mẫu đúng vị trí đã khai, đơn vị đúng, chưa có xe cố định trong mẫu mới", () => {
    const models: [string, unknown, string][] = [["NLTH-QTNL-VT1", vt1, "PXVT1"], ["NLTH-QTNL-VT4", vt4, "PXVT4"], ["NLTH-QTNL-VT5", vt5, "PXVT5"], ["NLTH-QTNL-VT6", vt6, "PXVT6"], ["NLTH-QTNL-VT9", vt9, "PXVT9"]];
    for (const [code, model, unit] of models) {
      const s = ROW_DYN_SPECS[code];
      expect(s.vt?.unit).toBe(unit);
      const get = evaluator(prepare(model as SheetModel), {}, 2026, 11);
      expect(String(get(s.vt!.totalRow, 1)).trim()).toBe("Cộng:");
      const built = buildRowDynModel(model as SheetModel, s, [{ name: "Xe", machines: ["X-1", "X-2"] }]);
      const g2 = evaluator(prepare(built), {}, 2026, 11);
      expect(String(g2(12, 1)).trim()).toBe("Cộng:");
      expect(g2(11, 2)).toBe("X-2");
    }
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
