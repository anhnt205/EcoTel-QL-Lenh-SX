import { describe, expect, it } from "vitest";
import { compileFormula, localFormula } from "../src/modules/report/sheet/sheetFormula";

/** Gõ công thức vào ô báo cáo (2026-12-24, chủ dự án gõ "=78701,406 - 0,2" mà Enter không ra số). */
describe("công thức người gõ — số kiểu Việt Nam", () => {
  const calc = (typed: string, cells: Record<string, number> = {}) =>
    compileFormula(localFormula(typed))((r, c) => cells[`${r}.${c}`] ?? null);

  it("dấu phẩy thập phân: =78701,406 - 0,2 → 78701,206", () => {
    expect(localFormula("78701,406 - 0,2")).toBe("78701.406 - 0.2");
    expect(calc("78701,406 - 0,2")).toBeCloseTo(78701.206, 6);
  });

  it("dấu chấm hàng nghìn + phẩy thập phân: 78.701,406*2", () => {
    expect(calc("78.701,406*2")).toBeCloseTo(157402.812, 6);
  });

  it("giữ dấu phẩy ngăn đối số giữa các ô: SUM(A1,B1)", () => {
    expect(localFormula("SUM(A1,B1)")).toBe("SUM(A1,B1)");
    expect(calc("SUM(A1,B1)", { "1.1": 2, "1.2": 3 })).toBe(5);
  });

  it("có dấu ; (Excel tiếng Việt): ; ngăn đối số, , là thập phân", () => {
    expect(localFormula("ROUND(A1*1,5;2)")).toBe("ROUND(A1*1.5,2)");
    expect(calc("ROUND(A1*1,5;2)", { "1.1": 3.333 })).toBe(5);
  });

  it("công thức kiểu Excel tiếng Anh vẫn chạy: =A1*1.5", () => {
    expect(calc("A1*1.5", { "1.1": 2 })).toBe(3);
  });
});
