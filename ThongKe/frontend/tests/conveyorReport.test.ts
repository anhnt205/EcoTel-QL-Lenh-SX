import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillConveyorSheet } from "@/modules/report/conveyor/conveyorExcel";
import { areaLabel, autoMergeName, blankDoc, buildConveyorSheet, defaultDoc, fillText, normalizeDoc, parseQuantity, type ConveyorRow } from "@/modules/report/conveyor/conveyorLogic";

const row = (seamGroup: string, floor: number, excavator: string, density: number, m3: number, extra: Partial<ConveyorRow> = {}): ConveyorRow => ({
  seamGroup, floor, excavator, density, m3, ton: m3 * density, m3Td: m3, tonTd: m3 * density, pending: 0, ...extra,
});
const rows = [row("11.", -15, "P15.", 2.638, 100), row("10.", -105, "HT7.", 2.635, 20), row("10.", -90, "E12.", 2.635, 10), row("10.", -105, "E12.", 2.635, 30)];

describe("báo cáo Băng tải – Bản kê", () => {
  it("nhóm vỉa → tầng cao trước → máy xúc; cộng tầng, cộng vỉa, tổng", () => {
    const sheet = buildConveyorSheet([...rows, row("10.", -90, "X", 2.6, 0, { m3: null, ton: null, pending: 3 })]);
    expect(sheet.lines.map((l) => [l.kind, l.area, l.floor, l.excavator || l.label, l.m3])).toEqual([
      ["item", "VỈA 10", "-90", "E12.", 10],
      ["floor", "", "-90 Cộng:", "", 10],
      ["item", "", "-105", "E12.", 30],
      ["item", "", "", "HT7.", 20],
      ["floor", "", "-105 Cộng:", "", 50],
      ["seam", "", "", "Σ VỈA 10", 60],
      ["item", "VỈA 11", "-15", "P15.", 100],
      ["floor", "", "-15 Cộng:", "", 100],
      ["seam", "", "", "Σ VỈA 11", 100],
    ]);
    expect(sheet.total.m3).toBe(160);
    expect(sheet.total.density).toBe(2.637);
    expect(sheet.pending).toBe(3);
  });

  it("2026-12-22: lấy V theo m3 TRẮC ĐỊA (m3Td); chuyến chưa có số TĐ không vào bảng", () => {
    const sheet = buildConveyorSheet([row("11.", -15, "P15.", 2.5, 100, { m3Td: 80, tonTd: 200 }), row("11.", -15, "P16.", 2.5, 50, { m3Td: null, tonTd: null })]);
    expect(sheet.total.m3).toBe(80);
    expect(sheet.lines.filter((l) => l.kind === "item").map((l) => l.excavator)).toEqual(["P15."]);
  });

  it("chữ theo tháng, số gõ tay, và mang chữ sang tháng mới thì bỏ số nhập tay", () => {
    expect(fillText("tháng {thang}-{nam}", 2026, 1)).toBe("tháng 01-2026");
    expect([parseQuantity("8.472"), parseQuantity("3213,5"), parseQuantity("3213"), parseQuantity("")]).toEqual([8472, 3213.5, 3213, null]);
    const saved = { texts: { title: "KHÁC" } as never, outM3: "5", signers: [] };
    expect([normalizeDoc(saved, false).outM3, normalizeDoc(saved, true).outM3]).toEqual(["5", ""]);
    expect(normalizeDoc(saved, true).texts.title).toBe("KHÁC");
    expect(normalizeDoc(saved, true).texts.motto).toBe("Độc lập - Tự do - Hạnh phúc");
    expect(normalizeDoc(null, false, blankDoc("Báo cáo than", 2026, 1)).texts.title).toBe("BÁO CÁO THAN");
    // mặc định tách riêng từng vỉa
    expect([areaLabel("10."), areaLabel("13-1+13-2."), areaLabel("13-2."), areaLabel("14-5."), areaLabel("Ngoài Ktr"), areaLabel(null)]).toEqual([
      "VỈA 10", "VỈA 13-1+13-2", "VỈA 13-2", "VỈA 14-5", "Ngoài Ktr", "CHƯA CÓ NHÓM VỈA",
    ]);
    expect([autoMergeName(["VỈA 13-2", "VỈA 13-1"]), autoMergeName(["Ngoài Ktr", "VỈA 10"])]).toEqual(["CỤM VỈA 13-2, 13-1", "CỤM Ngoài Ktr, VỈA 10"]);
  });

  it("hiện mọi nhóm vỉa tách riêng theo thứ tự quen thuộc, bật Gộp nhóm vỉa thì 13-1/13-2 thành cụm; ẩn theo bộ lọc thì bỏ khỏi bảng và tổng", () => {
    const data = [
      row("14-5.", -15, "P28.", 2.641, 10),
      row("Ngoài Ktr", 55, "P16.", 2.617, 1848),
      row("13-1+13-2.", 45, "HT6.", 2.637, 20),
      row("13-1.", 45, "HT6.", 2.637, 5),
      row("12.", 90, "P16.", 2.639, 30),
    ];
    // mặc định: tách riêng từng vỉa
    const split = buildConveyorSheet(data);
    expect(split.options.areas).toEqual(["VỈA 12", "VỈA 13-1", "VỈA 13-1+13-2", "VỈA 14-5", "Ngoài Ktr"]);
    // người dùng chọn gộp 3 vỉa 13 thành một dòng
    const merges = [{ name: "", members: ["VỈA 13-1", "VỈA 13-1+13-2"] }];
    const all = buildConveyorSheet(data, undefined, merges);
    expect(all.options.areas).toEqual(["VỈA 12", "CỤM VỈA 13-1, 13-1+13-2", "VỈA 14-5", "Ngoài Ktr"]);
    // gộp chưa đủ 2 vỉa thì không có tác dụng; đặt tên riêng thì dùng tên đó
    expect(buildConveyorSheet(data, undefined, [{ name: "", members: ["VỈA 12"] }]).options.areas).toEqual(split.options.areas);
    expect(buildConveyorSheet(data, undefined, [{ name: "Cụm 13", members: ["VỈA 13-1", "VỈA 13-1+13-2"] }]).options.areas[1]).toBe("Cụm 13");
    expect(all.options.floors).toEqual(["90", "55", "45", "-15"]);
    expect(all.options.excavators).toEqual(["HT6.", "P16.", "P28."]);
    expect(all.lines.filter((l) => l.kind === "seam").map((l) => [l.label, l.m3])).toEqual([
      ["Σ VỈA 12", 30], ["Σ CỤM VỈA 13-1, 13-1+13-2", 25], ["Σ VỈA 14-5", 10], ["Σ Ngoài Ktr", 1848],
    ]);
    const filtered = buildConveyorSheet(data, { areas: ["Ngoài Ktr", "VỈA 12"], floors: [], excavators: [] }, merges);
    expect(filtered.total.m3).toBe(35);
    expect(filtered.options).toEqual(all.options); // bộ lọc vẫn thấy đủ giá trị để bật lại
    // lọc theo tầng và máy xúc
    expect(buildConveyorSheet(data, { areas: [], floors: ["-15", "55"], excavators: [] }).total.m3).toBe(55);
    expect(buildConveyorSheet(data, { areas: [], floors: [], excavators: ["P16."] }).total.m3).toBe(35);
  });

  it("chữ mặc định ghi thẳng tháng/năm, không còn cú pháp {thang}/{nam}; bản lưu cũ còn {thang} được đổi thành chữ", () => {
    const d = defaultDoc(2026, 1);
    expect(d.texts.subtitle).toContain("tháng 01-2026");
    expect(Object.values(d.texts).some((t) => t.includes("{"))).toBe(false);
    expect(normalizeDoc({ texts: { subtitle: "tháng {thang}-{nam}" } as never }, false, defaultDoc(2026, 3), 2026, 3).texts.subtitle).toBe("tháng 03-2026");
  });

  it("file Excel: công thức cộng đúng ô, J = G − I, người ký ở dưới bảng", () => {
    const doc = normalizeDoc({ outTon: "100", signers: [{ org: "A", title: "GĐ", name: "Ông A" }, { org: "B", title: "PGĐ", name: "Bà B" }], reviewers: [{ title: "2. TP", name: "C" }] }, false, defaultDoc(2026, 1));
    const ws = fillConveyorSheet(new ExcelJS.Workbook(), buildConveyorSheet(rows), doc, 2026, 1);
    expect(ws.name).toBe("T01 2026");
    const formula = (a: string) => (ws.getCell(a).value as { formula: string }).formula;
    expect([ws.getCell("B14").value, ws.getCell("C14").value, ws.getCell("D14").value, ws.getCell("E14").value]).toEqual(["VỈA 10", -90, "E12.", 10]);
    expect(formula("E15")).toBe("SUM(E14:E14)");
    expect(formula("E18")).toBe("SUM(E16:E17)");
    expect(formula("E19")).toBe("E15+E18"); // Σ vỉa 10
    expect(formula("E21")).toBe("SUM(E20:E20)");
    expect(formula("G22")).toBe("G21"); // Σ vỉa 11
    expect(ws.getCell("A23").value).toBe("TỔNG SỐ");
    expect([formula("E23"), formula("J23"), ws.getCell("I23").value]).toEqual(["E19+E22", "G23-N(I23)", 100]);
    expect([ws.getCell("A25").value, ws.getCell("G25").value, ws.getCell("A32").value, ws.getCell("G32").value]).toEqual(["A", "B", "Ông A", "Bà B"]);
    expect(ws.getCell("A33").value).toBe("2. TP:......................C");
    // cỡ chữ chung mọi báo cáo (2026-12-22): Công ty 14, Đơn vị 12, Quốc hiệu 16, Tiêu ngữ 14, Tiêu đề 16, Nội dung 14, Đính kèm 12, tiêu đề cột 14, còn lại 12
    const sz = (a: string) => ws.getCell(a).font.size;
    expect([sz("A2"), sz("A3"), sz("F2"), sz("F3"), sz("F4"), sz("A6"), sz("A7"), sz("A8")]).toEqual([14, 12, 16, 14, 12, 16, 14, 12]);
    expect([sz("E11"), sz("E12"), sz("E14"), sz("A23")]).toEqual([14, 14, 12, 12]);
    expect(ws.getCell("A7").value).toContain("tháng 01-2026");
  });
});

describe("versionLabel", () => {
  it("tên báo cáo - tháng/năm - ngày tạo - Ver.NN", async () => {
    const { versionLabel } = await import("../src/modules/report/conveyor/versionLabel");
    const at = new Date(2026, 11, 31, 9, 0).toISOString();
    expect(versionLabel("Khối lượng đất đá đổ vào bunke băng tải", { period: "2026-12", createdAt: at, version: 1 }))
      .toBe("Báo cáo Khối lượng đất đá đổ vào bunke băng tải - 12/2026 - Tạo ngày 31/12/2026 - Ver.01");
    expect(versionLabel("Báo cáo than sạch", { period: "2027-01", createdAt: at, version: 12 })).toBe("Báo cáo than sạch - 01/2027 - Tạo ngày 31/12/2026 - Ver.12");
  });
});
