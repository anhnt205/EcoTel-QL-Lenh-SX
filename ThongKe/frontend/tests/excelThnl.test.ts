import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { excelModel, excelMonth } from "../src/modules/report/sheet/excelMonth";
import { evaluator, prepare, type Overrides, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { thnlBound, thnlRequest, thnlRows } from "../src/modules/report/sheet/thnl";

const model = JSON.parse(readFileSync("src/modules/report/sheet/models/NLTH-THNL-NGTHU.json", "utf8")) as SheetModel;

describe("báo cáo quyết toán nhiên liệu Vận tải (cột có nguồn lấy từ phần mềm)", () => {
  it("đọc được phân xưởng và chủng loại xe của từng dòng", () => {
    const rows = thnlRows(model);
    expect(rows.find((r) => r.row === 12)).toEqual({ row: 12, unit: "PXVT1", cls: "CAT773E_C" });
    expect(rows.find((r) => r.row === 36)).toEqual({ row: 36, unit: "PXVT6", cls: "SCANIAP340_C" });
    expect(rows.find((r) => r.row === 11)).toEqual({ row: 11, unit: "PXVT1", cls: null });
    expect(rows.find((r) => r.row === 27)?.cls).toBe("VOLVOA40F_C");
    expect(thnlRequest().every((s) => s.splitBy === "vehicle")).toBe(true);
  });

  const day = (v: number) => ({ "1": v });
  const bound = (period: string) =>
    thnlBound(
      model,
      {
        values: {
          "thnl-dat-tkm|PXVT1|CAT-106": day(300),
          "thnl-dat-tan|PXVT1|CAT-106": day(100),
          "thnl-dat-tkm|PXVT1|CAT-107": day(100),
          "thnl-dat-tan|PXVT1|CAT-107": day(100),
          "thnl-eg|PXVT1|CAT-106": day(50),
          "thnl-ca|PXVT1|CAT-106": day(3),
          "thnl-nl|PXVT1|CAT-106": day(10),
          "thnl-eg|PXVT1|LA-01": day(5),
        },
        vehicleClasses: { "PXVT1|CAT-106": "CAT773E_C", "PXVT1|CAT-107": "CAT773E_C", "PXVT1|LA-01": "XE_LA" },
      },
      period,
    );

  it("cộng theo chủng loại; nhiên liệu thực hiện lấy theo biên bản từng xe của tháng", () => {
    const { cells, missing } = bound("2026-11");
    expect(cells["12,7"]).toBe(400);
    expect(cells["12,4"]).toBe(2); // 400 tkm / 200 tấn
    expect(cells["12,27"]).toBe(50);
    expect(cells["12,30"]).toBe(9766 + 9400);
    expect(cells["12,38"]).toBe(3);
    expect(missing).toEqual(["PXVT1 · XE_LA (LA-01)"]);
  });

  it("loại xe ghi khác trong danh mục vẫn vào đúng dòng", () => {
    const got = thnlBound(model, { values: { "thnl-eg|PXVT4|HD-1": day(7), "thnl-eg|PXVT4|HD-2": day(2) }, vehicleClasses: { "PXVT4|HD-1": "VOLVOA40-F_C", "PXVT4|HD-2": "VOLVOA40-Gcoi_B" } }, "2026-12");
    expect(got.cells["27,27"]).toBe(7);
    expect(got.cells["28,27"]).toBe(2);
    expect(got.missing).toEqual([]);
  });

  it("tháng không có file Excel thì lấy nhiên liệu trên phiếu", () => {
    expect(bound("2026-12").cells["12,30"]).toBe(10);
  });

  it("công thức của mẫu cộng ra đúng số Excel khi đủ số tháng 11", () => {
    const month = excelMonth("NLTH-THNL-NGTHU", "2026-11")!;
    const excel = JSON.parse(readFileSync("tests/fixtures/thnlSourced.json", "utf8")) as Overrides;
    const get = evaluator(prepare(excelModel(model, month)), { ...excel, ...month.cells }, 2026, 11);
    expect(get(23, 30)).toBeCloseTo(1109746, 0); // nhiên liệu thực hiện VT4
    expect(get(11, 30)).toBeCloseTo(1025807, 0); // VT1
    expect(get(11, 7)).toBeCloseTo(Number(excel["12,7"]) + Number(excel["13,7"]) + Number(excel["14,7"]) + Number(excel["15,7"]) + Number(excel["16,7"] ?? 0), 3);
  });
});
