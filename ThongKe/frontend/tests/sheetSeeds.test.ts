import { describe, expect, it } from "vitest";
import kt1 from "../src/modules/report/sheet/models/NTNL-CTR-KT1.json";
import tongHop from "../src/modules/report/sheet/models/NTNL-TONG-HOP-DNMM.json";
import { excelModel, excelMonth, insertRow } from "../src/modules/report/sheet/excelMonth";
import { compileFormula } from "../src/modules/report/sheet/sheetFormula";
import { evaluator, pasteBlock, prepare, type SheetModel } from "../src/modules/report/sheet/sheetModel";

const month = (code: string, tpl: unknown) => {
  const x = excelMonth(code, "2026-11")!;
  const model = excelModel(tpl as SheetModel, x);
  return { x, model, get: evaluator(prepare(model), x.cells, 2026, 11) };
};

describe("tháng 11/2026 hiện đúng số file Excel", () => {
  it("chỉ tháng 11 có số Excel", () => {
    expect(excelMonth("NTNL-CTR-KT1", "2026-12")).toBeNull();
    expect(excelMonth("KHONG-CO", "2026-11")).toBeNull();
    for (const code of ["NTNL-TONG-HOP-DNMM", "NTNL-CT-KHOAN", "NTNL-CT-KT3", "NTNL-CTR-KT1", "NTNL-CTR-KT2", "NTNL-CTR-STTT", "NTNL-CKCD"])
      expect(excelMonth(code, "2026-11"), code).not.toBeNull();
  });

  it("Ctr KT-1: chèn dòng '(trong đó PV KC2)' và ô tổng khớp Excel", () => {
    const { x, model, get } = month("NTNL-CTR-KT1", kt1);
    expect(x.insertRow).toBe(27);
    expect(model.rows).toBe((kt1 as unknown as SheetModel).rows + 1);
    expect(get(27, 2)).toBe("(trong đó PV KC2)");
    expect(get(10, 50)).toBeCloseTo(1040, 6); // cột AX dòng tổng của file Excel
  });

  it("bản tổng hợp: ô Excel cộng tay thêm 0,2 giữ đúng số Excel; hàng Excel ẩn thì ẩn", () => {
    const { model, get } = month("NTNL-TONG-HOP-DNMM", tongHop);
    expect(get(185, 6)).toBe(343.5);
    expect(model.hiddenRows).toContain(19);
  });

  it("chèn dòng: công thức và ô gộp từ dòng đó trở xuống dời một dòng", () => {
    const m = { rows: 3, cols: 2, dataStart: 1, cells: [[1, 1, 1], [3, 1, 0, "f", "SUM(A1:A2)+B3"]], merges: [[3, 1, 3, 2]], heights: { "3": 20 }, hiddenRows: [3], hiddenCols: [], styles: [], widths: [9, 9] } as unknown as SheetModel;
    const out = insertRow(m, 2);
    expect(out.cells).toContainEqual([4, 1, 0, "f", "SUM(A1:A3)+B4"]);
    expect(out.cells).toContainEqual([2, 1, 1]);
    expect(out.merges).toEqual([[4, 1, 4, 2]]);
    expect(out.hiddenRows).toEqual([4]);
  });
});

describe("dán cả khối ô chép từ Excel", () => {
  it("tách theo dòng và tab; một ô thì để trình duyệt dán như thường", () => {
    expect(pasteBlock("1\t2,5\r\n\t1.207.872\r\n")).toEqual([["1", "2,5"], ["", "1.207.872"]]);
    expect(pasteBlock("123")).toBeNull();
    expect(pasteBlock("123\n")).toBeNull();
  });
});

describe("công thức Excel có đối số trống", () => {
  it("SUM(E11,E17,,E24) bỏ qua đối số trống thay vì báo #NAME?", () => {
    const values: Record<string, number> = { "11,5": 10, "17,5": 20, "24,5": 5 };
    expect(compileFormula("SUM(E11,E17,,E24)")((r, c) => values[`${r},${c}`] ?? null)).toBe(35);
  });
});
