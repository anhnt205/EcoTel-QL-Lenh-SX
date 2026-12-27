import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { b4Rows, defaultHolidays, parseDays } from "../src/modules/report/stat/b4";
import { buildCross, headerRows, toLines } from "../src/modules/report/stat/crossForm";
import { writeCrossTable } from "../src/modules/report/stat/CrossFormPaper";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { KT_REPORTS } from "../src/modules/report/stat/ktReports";

// khoá: mã hàng TTL, Đất/Than, chủng loại xe, hạng, tải trọng, ngày — số: trắc địa m3, tấn, Tkm
const line = (code: string, cls: string, m3: number, ton: number, tkm: number, day = "3", load = "Đủ tải") => ({ keys: [code, cls, "CAT777E", "C1", load, day], values: [m3, ton, tkm] });
const raw = [
  line("DAT_NK", "Đất", 100, 250, 1000),
  line("Cám 7_8", "Than", 0, 40, 20),
  line("ĐĐLT.Baichua", "Than", 0, 60, 30),
  line("DBTron", "Đất", 10, 25, 100),
  line("xitSPNT", "Đất", 4, 8, 16),
  line("DAT thai", "Đất", 6, 12, 24, "3", "RODA_2_3"),
  line("cucxo", "Than", 0, 5, 2, "24"),
];
const spec = (unit: string, holidays: number[] = []) => KT_SPECS["KT-B4"].configure!({ unit, holidays });
const build = (unit: string, holidays: number[] = []) => {
  const s = spec(unit, holidays);
  return buildCross(s, toLines(s, raw).lines);
};
const row = (t: ReturnType<typeof build>, label: string) => t.rows.find((r) => r.label === label)!.cells;

describe("B4: tờ bản thanh toán đúng mẫu lương", () => {
  const t = build("PXVT1");
  it("khối Tổng rồi từng loại xe, Roda cột riêng ghi _Roda", () => {
    expect(headerRows(t.columns)[0].map((c) => c.text)).toEqual(["Tổng", "CAT777E_C", "CAT777E_C_Roda"]);
    expect(t.columns.slice(0, 3).map((c) => c.h3)).toEqual(["(Km)", "M3,Tấn", "TKm"]);
  });
  it("dòng theo mã hàng; đất ghi m3, than ghi tấn; C.độ = Tkm ÷ tấn", () => {
    expect(row(t, "I/ V/c đất nguyên khối :").slice(0, 3)).toEqual([4, 100, 1000]);
    expect(row(t, "II/ V/c Than").slice(1, 3)).toEqual([105, 52]);
    expect(row(t, "+ Cám 7+8").slice(1, 3)).toEqual([40, 20]);
    expect(row(t, "- ĐĐLT (bãi chứa)").slice(1, 3)).toEqual([60, 30]);
    expect(row(t, "IV/ Bùn + Đất xử lý bùn").slice(1, 3)).toEqual([10, 100]);
    expect(row(t, "Đá loại từ ĐĐLT").slice(1, 3)).toEqual([4, 16]);
    expect(row(t, "Cộng").slice(0, 4)).toEqual([null, null, 1192, null]);
  });
  it("số La Mã cuối biểu theo phân xưởng", () => {
    const names = (u: string) => build(u).rows.map((r) => r.label);
    expect(names("PXVT1")).toEqual(expect.arrayContaining(["VI/ Đá loại nhà sàng (xít loại từ NK)", "V/ Đá xít", "VII/ Đất thải"]));
    expect(names("PXVT9")).toEqual(expect.arrayContaining(["V/ Đá loại nhà sàng (xít loại từ NK)", "VI/ Đá xít", "VIII/ Đất thải"]));
  });
  it("ngày lễ tách khối: ngày thường / ngày lễ / tổng cộng", () => {
    const h = build("PXVT6", [24]);
    const sums = h.rows.filter((r) => r.label === "Cộng").map((r) => r.cells[2]);
    expect(sums).toEqual([1190, 2, 1192]);
    expect(h.rows.filter((r) => r.kind === "total" && r.label !== "Cộng").map((r) => r.label)).toEqual(["NGÀY LỄ (ngày 24)", "TỔNG CỘNG (ngày thường + ngày lễ)"]);
  });
  it("mã ngoài mẫu vẫn hiện và vẫn vào Cộng", () => {
    const s = spec("PXVT1");
    const { lines } = toLines(s, [line("MaMoi", "Đất", 1, 2, 9)]);
    const rows = b4Rows(lines, (sub) => [null, null, sub.reduce((a, l) => a + (l.v.surveyTkm ?? 0), 0)]);
    expect(rows.find((r) => r.label === "Chưa xếp dòng — mã hàng: MaMoi")!.cells[2]).toBe(9);
    expect(rows.at(-1)!.cells[2]).toBe(9);
  });
  it("Excel: không có cột TT, ô 0 ghi '-', dòng Cộng chỉ một ô", () => {
    const ws = new ExcelJS.Workbook().addWorksheet("b4");
    writeCrossTable(ws, t, "Các chỉ tiêu", 1 + t.columns.length, undefined, true, true);
    expect([ws.getCell(1, 1).value, ws.getCell(1, 2).value, ws.getCell(3, 4).value]).toEqual(["Các chỉ tiêu", "Tổng", "TKm"]);
    const find = (label: string) => ws.getColumn(1).values.indexOf(label);
    expect(ws.getCell(find("- Cục xô"), 2).value).toBeDefined();
    expect(ws.getCell(find("III/ Đất ướt"), 3).value).toBe("-");
    expect(ws.getCell(find("Cộng"), 2).value).toBeNull();
  });
  it("ô Ngày lễ", () => {
    expect([defaultHolidays(11), defaultHolidays(3), parseDays("1, 2 và 40")]).toEqual([[24], [], [1, 2]]);
  });
});

describe("Trang B4", () => {
  it("mở mặc định ở mẫu Bản thanh toán (có ô Ngày lễ)", () => {
    const b4 = KT_REPORTS.find((r) => r.forms.some((f) => f.kind === "cross" && f.spec === "KT-B4"))!;
    expect(b4.forms[0]).toMatchObject({ spec: "KT-B4" });
  });
});
