import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { evalAst, parseFormula, type Env } from "@/modules/report/conveyor/chiTieuFormula";
import { buildChiTieuSheet, defaultChiTieuDoc, defaultLayout, fold, type TargetRow } from "@/modules/report/conveyor/chiTieuLogic";
import { fillChiTieuSheet } from "@/modules/report/conveyor/chiTieuExcel";

const vals: Record<string, number | null> = { a: 10, b: 5, c: null, d: 0 };
const env: Env = {
  cell: (n) => (n in vals ? vals[n] : (() => { throw new Error("no " + n); })()),
  span: (x, y) => { const k = Object.keys(vals); return k.slice(k.indexOf(x), k.indexOf(y) + 1).map((n) => vals[n]); },
  group: () => [1, 2, 3],
};
const calc = (s: string) => { const p = parseFormula(s); if (!("ast" in p)) throw new Error(p.error); return evalAst(p.ast, env); };

describe("công thức kiểu Excel", () => {
  it("phép tính, ưu tiên, dấu trừ, so sánh, IF, chia 0 → 0", () => {
    expect(calc("[a]+[b]*2")).toBe(20);
    expect(calc("([a]+[b])*2")).toBe(30);
    expect(calc("-[a]+3")).toBe(-7);
    expect(calc("IF([a]>[b],1,2)")).toBe(1);
    expect(calc("IF([a]<=[b],1,2)")).toBe(2);
    expect(calc("[a]/0")).toBe(0);
    expect(calc("ROUND(2.5,0)")).toBe(3);
    expect(calc("ROUND(2.345,2)")).toBe(2.35);
    expect(calc("ABS(0-4)")).toBe(4);
    expect(calc("1.5+1")).toBe(2.5);
  });
  it("chia cột này cho cột khác; gõ × ÷ − ; vẫn hiểu; chia cho cột trống/0 ra 0", () => {
    expect(calc("[a]/[b]")).toBe(2);
    expect(calc("[a] ÷ [b]")).toBe(2);
    expect(calc("[a] × 3 − [b]")).toBe(25);
    expect(calc("ROUND([b]/[a]*100;1)")).toBe(50);
    expect(calc("[a]/[c]")).toBe(0);
    expect(calc("[a]/[d]")).toBe(0);
  });
  it("hàm dải cột bỏ qua ô trống như Excel", () => {
    expect(calc("SUM([a]:[d])")).toBe(15);
    expect(calc("AVERAGE([a]:[d])")).toBe(5); // a, b, d (c trống bị bỏ)
    expect(calc("MIN([a]:[d])")).toBe(0);
    expect(calc("MAX([a]:[d])")).toBe(10);
    expect(calc("SUM({nhóm})")).toBe(6);
  });
  it("hai cột đứng liền nhau không dấu → báo thiếu dấu phẩy/phép tính, không báo 'thiếu )'", () => {
    for (const bad of ["SUM([a][b])", "[a][b]", "SUM([a] [b])"]) {
      const p = parseFormula(bad);
      expect("error" in p && p.error).toContain("Thiếu dấu phẩy");
    }
    expect("error" in parseFormula("SUM([a],[b]")).toBe(true);
  });
  it("báo lỗi dễ hiểu", () => {
    for (const bad of ["", "1+", "SUM(", "FOO(1)", "[a", "1 $ 2", "IF(1,2)", "[a]:[b]"]) {
      const p = parseFormula(bad);
      if (bad === "[a]:[b]") expect(() => evalAst((p as { ast: never }).ast, env)).toThrow();
      else expect("error" in p).toBe(true);
    }
  });
});

const r = (o: Partial<TargetRow>): TargetRow => ({
  excavatorUnit: "CTKT1", vehicleUnit: "PXVT1", acceptanceProduct: "Dat_SX", loadingPoint: "10.ĐCS", unloadingPoint: "Băng tải", area: "CS", cargo: "B.TRON",
  trips: 1, totalM3: 0, totalTon: 0, totalTkm: 0, ...o,
});
const rows = [r({ totalM3: 100 }), r({ excavatorUnit: "CTKT2", totalM3: 40 }), r({ excavatorUnit: "CKCĐ", totalM3: 10 })];
const line = (s: ReturnType<typeof buildChiTieuSheet>, id: string) => s.lines.find((l) => l.id === id)!;

describe("công thức trong bảng chỉ tiêu", () => {
  it("Tổng cộng mặc định = cộng các cột số liệu; công thức tự đặt thay thế được", () => {
    const lay = defaultLayout();
    expect(line(buildChiTieuSheet(rows, undefined, lay), "datsx").calc.total).toBe(150);
    lay.cols.find((c) => c.id === "total")!.formula = "[CTKT1]+[CTKT2]";
    const s = buildChiTieuSheet(rows, undefined, lay);
    expect(line(s, "datsx").calc.total).toBe(140);
    expect(s.formulaErrors.total).toBeUndefined();
  });
  it("cột công thức mới tham chiếu cột Tổng cộng và nhóm cột; công thức riêng của dòng đè công thức cột", () => {
    const lay = defaultLayout();
    lay.cols.push({ id: "f1", kind: "formula", label: "Tỉ lệ %", formula: "ROUND([CTKT1]/[Tổng cộng]*100,1)" });
    lay.cols.push({ id: "f2", kind: "formula", label: "Cộng nhóm", formula: "SUM({Bốc xúc})" });
    lay.rows.find((x) => x.id === "datsx")!.formulas = { f1: "[CTKT2]" };
    const s = buildChiTieuSheet(rows, undefined, lay);
    expect(line(s, "datsx").calc.f1).toBe(40);        // công thức riêng của dòng
    expect(line(s, "datpa").calc.f1).toBe(0);          // chia 0 → 0
    expect(line(s, "datsx").calc.f2).toBe(150);
    expect(line(s, "dat").calc.f2).toBe(150);          // dòng cộng cũng tính được
  });
  it("tên cột sai / vòng lặp → báo lỗi ở cột, ô hiện lỗi, không treo", () => {
    const lay = defaultLayout();
    lay.cols.push({ id: "f1", kind: "formula", label: "X", formula: "[Không có]+1" });
    lay.cols.push({ id: "f2", kind: "formula", label: "Y", formula: "[Z]" });
    lay.cols.push({ id: "f3", kind: "formula", label: "Z", formula: "[Y]" });
    lay.cols.push({ id: "f4", kind: "formula", label: "Rỗng", formula: "" });
    const s = buildChiTieuSheet(rows, undefined, lay);
    expect(line(s, "datsx").calc.f1).toBe("ERR");
    expect(s.formulaErrors.f1).toContain("Không có cột");
    expect(line(s, "datsx").calc.f2).toBe("ERR");
    expect(s.formulaErrors.f4).toBe("Chưa có công thức");
    expect(line(s, "datsx").calc.total).toBe(150); // cột khác không bị ảnh hưởng
  });
  it("Excel: công thức được ghi thành công thức THẬT (địa chỉ cột đúng chỗ, hàm SUM dải)", () => {
    const lay = defaultLayout();
    lay.cols.find((c) => c.id === "total")!.formula = "SUM([CTKT1]:[STTT])";
    lay.cols.push({ id: "f1", kind: "formula", label: "Nửa", formula: "[Tổng cộng]/2" });
    const s = buildChiTieuSheet(rows, undefined, lay);
    const ws = fillChiTieuSheet(new ExcelJS.Workbook(), s, defaultChiTieuDoc(2026, 12), 2026, 12);
    const row = 5 + s.lines.findIndex((l) => l.id === "datsx");
    const lastCol = ws.columnCount;
    const f = (c: number) => (ws.getCell(row, c).value as { formula?: string } | null)?.formula;
    expect(f(4)).toBe(`SUM(E${row}:I${row})`);
    const half = [...Array(lastCol)].map((_, i) => f(i + 1)).find((x) => x === `D${row}/2`);
    expect(half).toBe(`D${row}/2`);
    expect(fold("Tổng cộng")).toBe("tong_cong");
  });
});
