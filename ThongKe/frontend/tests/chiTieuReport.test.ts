import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { buildChiTieuSheet, DEFAULT_LAYOUT, defaultChiTieuDoc, defaultLayout, fold, matchesRule, mergeLayout, type Layout, type TargetRow } from "@/modules/report/conveyor/chiTieuLogic";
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
const K = (g: string, c: string) => `${g}:c-${fold(c)}`; // khóa cột mặc định

describe("báo cáo Các chỉ tiêu khối lượng thực hiện", () => {
  it("quy tắc đất PA / không PA theo đuôi .PA của nơi nhận tải, bóc xúc theo đơn vị xúc (CTKT3)", () => {
    const s = buildChiTieuSheet(rows);
    expect(line(s, "datsx").values[K("exc", "CTKT3")]).toBe(1550);   // 1000 + 500 + 50, bỏ vỉa PA
    expect(line(s, "datpa").values[K("exc", "CTKT3")]).toBe(300);
    expect(line(s, "datcn").values[K("exc", "CKCĐ")]).toBe(200);
    expect(line(s, "than").values[K("exc", "CTKT2")]).toBe(800);     // tấn
    expect(line(s, "dat").total).toBe(1550 + 300 + 200); // II = 1 + 2 + 3
  });

  it("vận chuyển theo PXVT (PXVT1), đổ băng tải / bãi thải, Tkm và cung độ = Tkm ÷ tấn", () => {
    const s = buildChiTieuSheet(rows);
    expect(line(s, "vc21a").values[K("veh", "PXVT1")]).toBe(1000);
    expect(line(s, "vc21b").values[K("veh", "PXVT1")]).toBe(500);
    expect(line(s, "vc21a-tkm").values[K("veh", "PXVT1")]).toBe(10400);
    expect(line(s, "vc21a-km").values[K("veh", "PXVT1")]).toBeCloseTo(10400 / 2600, 6);
    expect(line(s, "vc22").values[K("veh", "PXVT3")]).toBe(300);
    expect(line(s, "vc23").total).toBe(200);
    // 2 = 2.1 + 2.2 + 2.3 (Tkm); B = V/c than + 2
    expect(line(s, "vc2").total).toBe(line(s, "vc21-tkm").total! + line(s, "vc22-tkm").total! + line(s, "vc23-tkm").total!);
    expect(line(s, "B").total).toBe(line(s, "vc1-tkm").total! + line(s, "vc2").total!);
  });

  it("đơn vị ngoài cột mẫu gom vào cột Khác; không có thì không thêm cột", () => {
    const s = buildChiTieuSheet(rows);
    expect(s.columns.some((c) => c.label === "Khác" && c.group === "veh")).toBe(true);
    expect(line(s, "vc21").values["veh:__khac"]).toBe(50);
    expect(buildChiTieuSheet(rows.filter((x) => x.vehicleUnit !== "PXVT2")).columns.some((c) => c.label === "Khác")).toBe(false);
  });

  it("dòng đất đá lẫn than mặc định tắt (chưa có quy tắc); bật lên rồi chọn chủng loại thì lấy được số", () => {
    expect(line(buildChiTieuSheet(rows), "vc21c").total).toBe(0);
    const lay = defaultLayout();
    lay.rows.find((r) => r.id === "vc21c")!.rule = { products: ["Dat_SX"], pa: "except", unload: "any", cargos: ["B.TRON"], areas: [], unloadings: [] };
    lay.rows.find((r) => r.id === "vc21c-tkm")!.rule = lay.rows.find((r) => r.id === "vc21c")!.rule;
    expect(line(buildChiTieuSheet(rows, undefined, lay), "vc21c").values[K("veh", "PXVT1")]).toBe(1500);
  });

  it("bộ lọc chung: tắt nơi dỡ tải thì các dòng chỉ tính phần còn lại", () => {
    const s = buildChiTieuSheet(rows, { areas: [], floors: [], excavators: ["Bãi +10"] });
    expect(line(s, "vc21").values[K("veh", "PXVT1")]).toBe(1000);
    expect(s.options.unloadings).toContain("Bãi +10");
  });

  it("khớp sản phẩm không phân biệt dấu/hoa thường/khoảng trắng; cấu trúc hỏng lùi về mặc định", () => {
    expect(fold("Dat SX")).toBe(fold("dat_sx"));
    expect(matchesRule(r({ acceptanceProduct: "Dat  SX" }), DEFAULT_LAYOUT.rows.find((x) => x.id === "datsx")!.rule!)).toBe(true);
    expect(mergeLayout(null)).toEqual(DEFAULT_LAYOUT);
    expect(mergeLayout({ groups: 5, rows: [] })).toEqual(DEFAULT_LAYOUT);
    expect(mergeLayout(defaultLayout())).toEqual(DEFAULT_LAYOUT);
  });

  it("quy tắc lưu đợt trước (doc.rules) vẫn được áp lên dòng tương ứng", () => {
    const old = { "vc-lan": { products: ["Dat_SX"], pa: "except", unload: "any", cargos: ["B.TRON"], areas: [], unloadings: [] } };
    expect(line(buildChiTieuSheet(rows, undefined, undefined, old), "vc21c").values[K("veh", "PXVT1")]).toBe(1500);
  });

  it("cấu trúc động: thêm nhóm cột theo khu vực, thêm dòng, đổi tên cột, cột mã khớp nhiều mã, dòng cộng tùy chọn", () => {
    const lay: Layout = {
      groups: [
        { id: "a", label: "Theo khu vực", by: "area", other: false, cols: [{ id: "cs", label: "Cắt sâu", match: "CS" }, { id: "kc", label: "Khác KV", match: "KC, XX" }] },
        { id: "v", label: "PXVT", by: "veh", other: true, cols: [{ id: "x", label: "Xe 1", match: "PXVT1, PXVT2" }] },
      ],
      rows: [
        { id: "t", tt: "", label: "Tổng đất", unit: "M3", level: 0, kind: "data", group: "a", rule: { products: ["Dat_SX"], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] }, measure: "m3" },
        { id: "u", tt: "", label: "Đất PXVT", unit: "M3", level: 1, kind: "data", group: "v", rule: { products: ["Dat_SX"], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] }, measure: "m3" },
        { id: "s", tt: "", label: "Cộng", unit: "M3", level: 0, kind: "sum", group: "a", of: ["t", "ghost"] },
      ],
    };
    const s = buildChiTieuSheet(rows, undefined, lay);
    expect(s.tops.filter((t) => t.kind === "group").map((g) => [g.label, g.span])).toEqual([["Theo khu vực", 2], ["PXVT", 2]]); // PXVT có thêm cột Khác (PXVT3)
    expect(line(s, "t").values["a:cs"]).toBe(1000 + 500 + 300 + 50);
    expect(line(s, "u").values["v:x"]).toBe(1000 + 500 + 50); // PXVT1 + PXVT2
    expect(line(s, "s").total).toBe(1850); // dòng "ghost" đã xóa bị bỏ qua
    expect(s.lines.find((l) => l.id === "s")!.of).toEqual(["t"]);
  });

  it("cột của tờ động: đổi thứ tự, bỏ Ghi chú/ĐVT, thêm cột chữ tự nhập; nhóm thêm sau tự có cột", () => {
    const lay = defaultLayout();
    lay.cols = lay.cols.filter((c) => c.kind !== "note" && c.kind !== "unit");
    lay.cols.unshift({ id: "tx", kind: "text", label: "Mã" });
    const [first, ...rest] = lay.cols; lay.cols = [...rest, first]; // đưa cột chữ ra cuối
    lay.rows.find((r) => r.id === "than")!.texts = { tx: "M-01" };
    const s = buildChiTieuSheet(rows, undefined, lay);
    expect(s.tops.map((t) => t.kind)).toEqual(["tt", "label", "total", "group", "group", "text"]);
    expect(line(s, "than").texts.tx).toBe("M-01");
    const ws = fillChiTieuSheet(new ExcelJS.Workbook(), s, defaultChiTieuDoc(2026, 10), 2026, 10);
    expect(ws.getCell("C3").value).toBe("Tổng cộng");
    expect(ws.getCell("D4").value).toBe("CTKT1");
    const lastCol = 3 + s.columns.length + 1;
    expect(ws.getCell(3, lastCol).value).toBe("Mã");
    expect(ws.getCell(5 + s.lines.findIndex((l) => l.id === "than"), lastCol).value).toBe("M-01");
    // nhóm có trong groups nhưng thiếu trong cols được thêm lại; cột trỏ tới nhóm đã xóa bị bỏ
    const bad = { ...defaultLayout(), cols: [{ id: "tt", kind: "tt", label: "TT" }, { id: "gx", kind: "group", label: "", group: "ghost" }] };
    const merged = mergeLayout(bad);
    expect(merged.cols.filter((c) => c.kind === "group").map((c) => c.group)).toEqual(["exc", "veh"]);
  });

  it("vòng lặp tham chiếu giữa các dòng cộng không làm treo", () => {
    const lay = defaultLayout();
    lay.rows.find((x) => x.id === "dat")!.of = ["dat"];
    expect(() => buildChiTieuSheet(rows, undefined, lay)).not.toThrow();
  });

  it("bản lưu của báo cáo khác không bị thêm trường layout; báo cáo này mang cấu trúc mặc định", () => {
    expect(normalizeDoc(null, false)).not.toHaveProperty("layout");
    expect(normalizeDoc(null, false, defaultChiTieuDoc(2026, 10), 2026, 10).layout).toEqual(DEFAULT_LAYOUT);
  });

  it("Excel: tiêu đề cột, cộng bằng công thức, ghi chú để trống", () => {
    const s = buildChiTieuSheet(rows);
    const ws = fillChiTieuSheet(new ExcelJS.Workbook(), s, defaultChiTieuDoc(2026, 10), 2026, 10);
    expect(ws.getCell("B3").value).toBe("NỘI DUNG");
    expect(ws.getCell("E4").value).toBe("CTKT1");
    const rowDat = 5 + s.lines.findIndex((l) => l.id === "dat");
    expect((ws.getCell(`E${rowDat}`).value as { formula: string }).formula).toMatch(/^E\d+\+E\d+\+E\d+$/);
    expect((ws.getCell(`D${rowDat}`).value as { formula: string }).formula).toMatch(/^SUM\(E\d+:/);
    // Ghi chú không còn tự ghi quy tắc (2026-12-17): ô để trống
    expect(ws.getCell(`${String.fromCharCode(64 + 5 + s.columns.length)}${5 + s.lines.findIndex((l) => l.id === "datpa")}`).value ?? "").toBe("");
  });
});
