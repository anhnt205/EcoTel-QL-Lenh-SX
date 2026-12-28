import { describe, expect, it } from "vitest";
import vt4 from "../src/modules/report/sheet/models/NLTH-QTNL-VT4.json";
import thnl from "../src/modules/report/sheet/models/NLTH-THNL-NGTHU.json";
import { vtExcelCells } from "../src/modules/report/sheet/excelVt";
import { buildRowDynModel, ROW_DYN_SPECS, rowDynSources } from "../src/modules/report/sheet/rowDynamic";
import { evaluator, prepare, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { boundCells } from "../src/modules/report/sheet/sheetSources";
import { thnlBound } from "../src/modules/report/sheet/thnl";
import { VT_SERVICE_COL, VT_TRIPS_COL, vtCellsFromNames, vtInputsByName } from "../src/modules/report/sheet/vtDynamic";

/** "ca xe phục vụ" gõ tay trên biên bản từng xe (file Excel: cột BA). */
describe("ca xe phục vụ của biên bản nhiên liệu PXVT", () => {
  const spec = ROW_DYN_SPECS["NLTH-QTNL-VT4"];
  const groups = [{ name: "Xe", machines: ["Volvo-01", "Volvo-02"] }];
  const model = buildRowDynModel(vt4 as unknown as SheetModel, spec, groups);
  const values = { "ca|PXVT4|Volvo-01": { "1": 40 }, "ca|PXVT4|Volvo-02": { "1": 30 }, "dat-tkm|PXVT4|Volvo-01": { "1": 900 }, "dat-tan|PXVT4|Volvo-01": { "1": 300 } };
  const bound = boundCells(model, rowDynSources(spec, groups), values, 2026, 11);

  it("Ca xe = ca có chuyến + ca phục vụ; dòng Cộng và ghi chú cộng theo số nhập", () => {
    const get = evaluator(prepare(model), { ...bound, [`10,${VT_SERVICE_COL}`]: 1 }, 2026, 11);
    expect(get(10, VT_TRIPS_COL)).toBe(40);
    expect([get(10, 26), get(11, 26), get(12, 26)]).toEqual([41, 30, 71]);
    expect(get(12, VT_SERVICE_COL)).toBe(1);
    expect(get(12, 5)).toBe(3); // cung độ đất dòng Cộng = Tkm ÷ tấn
    const note = model.cells.find((c) => c[3] === "f" && String(c[4]).includes("ca xe phục vụ"))!;
    expect(get(note[0], note[1])).toBe("Ghi chú: Trong tháng có: 01 ca xe phục vụ");
  });

  it("cột nhập chỉ hiện khi nhập liệu, không in", () => {
    expect(model.hiddenCols).toContain(VT_SERVICE_COL);
    expect(model.inputCols).toContain(VT_SERVICE_COL);
    expect(model.inputCols).not.toContain(VT_TRIPS_COL);
  });

  it("tháng 11 nạp sẵn số ca phục vụ của file Excel", () => {
    expect(vtExcelCells("NLTH-QTNL-VT4", "2026-11", ["Volvo-05"], 10)).toMatchObject({ [`10,${VT_SERVICE_COL}`]: 5 });
  });

  it("số đã lưu đi theo tên xe khi danh sách xe đổi", () => {
    const saved = { "10,46": 1, "11,31": 25, "60,1": "ghi chú" };
    const inputs = vtInputsByName(saved, ["Volvo-01", "Volvo-02"], 10);
    expect(inputs).toEqual({ "Volvo-01": { "46": 1 }, "Volvo-02": { "31": 25 } });
    expect(vtCellsFromNames(saved, inputs, ["Volvo-00", "Volvo-01", "Volvo-02"], 2, 10)).toEqual({ "11,46": 1, "12,31": 25, "60,1": "ghi chú" });
  });

  it("biểu tổng hợp cộng ca phục vụ: bản đã lưu của phân xưởng, chưa lưu thì số Excel", () => {
    const data = { values: { "thnl-ca|PXVT4|Volvo-05": { "1": 60 } }, vehicleClasses: { "PXVT4|Volvo-05": "VOLVOA40F_C" } };
    const sheet = thnl as unknown as SheetModel;
    expect(thnlBound(sheet, data, "2026-11").cells["27,38"]).toBe(65);
    expect(thnlBound(sheet, data, "2026-11", () => 2).cells["27,38"]).toBe(62);
    expect(thnlBound(sheet, data, "2026-12").cells["27,38"]).toBe(60);
  });
});
