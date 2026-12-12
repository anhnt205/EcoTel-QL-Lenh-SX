import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildChiTieuSheet, DEFAULT_RULES, defaultChiTieuDoc, fold, matchesRule, mergeRules, type TargetRow } from "@/modules/report/conveyor/chiTieuLogic";
import { fillChiTieuSheet } from "@/modules/report/conveyor/chiTieuExcel";
import { normalizeDoc } from "@/modules/report/conveyor/conveyorLogic";

const r = (o: Partial<TargetRow>): TargetRow => ({
  excavatorUnit: "CTKT3", vehicleUnit: "PXVT1", acceptanceProduct: "Dat_SX", loadingPoint: "10.ĐCS", unloadingPoint: "Băng tải", area: "CS", cargo: "B.TRON",
  trips: 1, totalM3: 0, totalTon: 0, totalTkm: 0, ...o,
});
const rows: TargetRow[] = [
  r({ totalM3: 1000, totalTon: 2600, totalTkm: 10400 }),                                                   // đất SX, đổ băng tải, VT1, KT3
  r({ unloadingPoint: "Bãi +10", totalM3: 500, totalTon: 1300, totalTkm: 9100 }),                         // đất SX đổ bãi thải
  r({ loadingPoint: "11.ĐCS.PA", totalM3: 300, totalTon: 780, totalTkm: 3900, vehicleUnit: "PXVT3" }),   // đất PA
  r({ acceptanceProduct: "Than_SX", excavatorUnit: "CTKT2", totalM3: 0, totalTon: 800, totalTkm: 4000 }), // than
  r({ acceptanceProduct: "Dat_CN", excavatorUnit: "CKCĐ", totalM3: 200, totalTon: 520, totalTkm: 1000 }), // đất công nghệ
  r({ vehicleUnit: "PXVT2", totalM3: 50, totalTon: 130, totalTkm: 650 }),                                  // PXVT ngoài danh sách → "Khác"
];
const line = (s: ReturnType<typeof buildChiTieuSheet>, id: string) => s.lines.find((l) => l.id === id)!;

describe("báo cáo Các chỉ tiêu khối lượng thực hiện", () => {
  it("quy tắc đất PA / không PA theo đuôi .PA của nơi nhận tải, bóc xúc theo đơn vị xúc (CTKT3 → KT3)", () => {
    const s = buildChiTieuSheet(rows);
    expect(line(s, "datsx").values.KT3).toBe(1550);   // 1000 + 500 + 50, bỏ vỉa PA
    expect(line(s, "datpa").values.KT3).toBe(300);
    expect(line(s, "datcn").values["CKCD"]).toBe(200);
    expect(line(s, "than").values.KT2).toBe(800);     // tấn
    expect(line(s, "dat").total).toBe(1550 + 300 + 200); // II = 1 + 2 + 3
  });

  it("vận chuyển theo PXVT (PXVT1 → VT1), đổ băng tải / bãi thải, Tkm và cung độ = Tkm ÷ tấn", () => {
    const s = buildChiTieuSheet(rows);
    expect(line(s, "vc21a").values.VT1).toBe(1000);
    expect(line(s, "vc21b").values.VT1).toBe(500);
    expect(line(s, "vc21a-tkm").values.VT1).toBe(10400);
    expect(line(s, "vc21a-km").values.VT1).toBeCloseTo(10400 / 2600, 6);
    expect(line(s, "vc22").values.VT3).toBe(300);
    expect(line(s, "vc23").total).toBe(200);
    // 2 = 2.1 + 2.2 + 2.3 (Tkm); B = V/c than + 2
    expect(line(s, "vc2").total).toBe(line(s, "vc21-tkm").total! + line(s, "vc22-tkm").total! + line(s, "vc23-tkm").total!);
    expect(line(s, "B").total).toBe(line(s, "vc1-tkm").total! + line(s, "vc2").total!);
  });

  it("đơn vị ngoài cột mẫu gom vào cột Khác; không có thì không thêm cột", () => {
    const s = buildChiTieuSheet(rows);
    expect(s.columns.some((c) => c.label === "Khác" && c.group === "veh")).toBe(true);
    expect(line(s, "vc21").values["__khac"]).toBe(50);
    expect(buildChiTieuSheet(rows.filter((x) => x.vehicleUnit !== "PXVT2")).columns.some((c) => c.label === "Khác")).toBe(false);
  });

  it("dòng đất đá lẫn than mặc định tắt (chưa có quy tắc); bật lên rồi chọn chủng loại thì lấy được số", () => {
    expect(line(buildChiTieuSheet(rows), "vc21c").total).toBe(0);
    const rules = mergeRules({ "vc-lan": { products: ["Dat_SX"], pa: "except", unload: "any", cargos: ["B.TRON"], areas: [], unloadings: [] } });
    expect(line(buildChiTieuSheet(rows, undefined, rules), "vc21c").values.VT1).toBe(1500);
  });

  it("bộ lọc chung: tắt nơi dỡ tải thì các dòng chỉ tính phần còn lại", () => {
    const s = buildChiTieuSheet(rows, { areas: [], floors: [], excavators: ["Bãi +10"] });
    expect(line(s, "vc21").values.VT1).toBe(1000);
    expect(s.options.unloadings).toContain("Bãi +10");
  });

  it("khớp sản phẩm không phân biệt dấu/hoa thường/khoảng trắng; rule hỏng lùi về mặc định", () => {
    expect(fold("Dat SX")).toBe(fold("dat_sx"));
    expect(matchesRule(r({ acceptanceProduct: "Dat  SX" }), { ...DEFAULT_RULES.datsx })).toBe(true);
    expect(mergeRules(null)).toEqual(DEFAULT_RULES);
    expect(mergeRules({ than: 5 }).than).toEqual(DEFAULT_RULES.than);
  });

  it("bản lưu của báo cáo khác không bị thêm trường rules; báo cáo này mang rules mặc định", () => {
    expect(normalizeDoc(null, false)).not.toHaveProperty("rules");
    expect(normalizeDoc(null, false, defaultChiTieuDoc(2026, 10), 2026, 10).rules).toEqual(DEFAULT_RULES);
  });

  it("Excel: tiêu đề cột, cộng bằng công thức, ghi chú ghi quy tắc", () => {
    const s = buildChiTieuSheet(rows);
    const ws = fillChiTieuSheet(new ExcelJS.Workbook(), s, defaultChiTieuDoc(2026, 10), 2026, 10);
    expect(ws.getCell("B3").value).toBe("NỘI DUNG");
    expect(ws.getCell("E4").value).toBe("KT1");
    const rowDat = 5 + s.lines.findIndex((l) => l.id === "dat");
    expect((ws.getCell(`E${rowDat}`).value as { formula: string }).formula).toMatch(/^E\d+\+E\d+\+E\d+$/);
    expect((ws.getCell(`D${rowDat}`).value as { formula: string }).formula).toMatch(/^SUM\(E\d+:/);
    expect(String(ws.getCell(`${String.fromCharCode(64 + 5 + s.columns.length)}${5 + s.lines.findIndex((l) => l.id === "datpa")}`).value)).toContain("có chữ PA");
  });
});
