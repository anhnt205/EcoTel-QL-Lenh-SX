import { describe, expect, it } from "vitest";
import { buildCross, crossDims, headerRows, toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { codeNorm, pxvtName } from "../src/modules/report/stat/pxvt56";

const shape = (rows: { kind: string; no: string; label: string }[]) => rows.map((r) => `${r.kind}|${r.no}|${r.label}`);

describe("Mẫu 5A / 6A đúng Excel: STK + TĐ, nhóm theo cột 5a, xe theo khoá Chủng loại xe + Nhóm hạng (Roda)", () => {
  it("4 biểu: 5A / 6A số thống kê, 5A-TD / 6A-TD số trắc địa; lọc PXVT, đúng độ đo", () => {
    expect(KT_SPECS["5A"].measures).toEqual(["tripCount", "totalM3", "totalTkm"]);
    expect(KT_SPECS["5A-TD"].measures).toEqual(["tripCount", "surveyM3", "surveyTkm"]);
    expect(KT_SPECS["6A"].measures).toEqual(["tripCount", "totalTon", "totalTkm"]);
    expect(KT_SPECS["6A-TD"].measures).toEqual(["tripCount", "surveyTon", "surveyTkm"]);
    for (const id of ["5A", "5A-TD", "6A", "6A-TD"]) {
      const s = KT_SPECS[id];
      expect(s.unitDim).toBe("vehicleUnitCode");
      expect(s.colDim).toBe("vehicleTypeRankGroupRodaKey");
      expect(crossDims(s)).toEqual(["excavator", "vehicleTypeRankGroupRodaKey", "clh5a", "clh4a", "cargoTypeCode", "excavatorUnitCode", "vehicleUnitCode"]);
      expect(s.sideColumns).toBeUndefined(); // bỏ cột QLTB và Mã hàng (2026-12-28)
    }
    expect(KT_SPECS["5A"].fixedFilters).toEqual({ class: ["Đất"] });
    expect(KT_SPECS["6A"].fixedFilters).toEqual({ class: ["Than"] });
    expect(KT_SPECS["5A-TD"].title).toBe("BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN ĐẤT ĐÁ (SỐ TRẮC ĐỊA)");
    expect(KT_SPECS["6A"].title).toBe("BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN THAN (SỐ THỐNG KÊ)");
    expect(KT_SPECS["5A"].formCode).toBe("Mẫu 5A");
  });

  it("tên PXVT và khoá so mã như Excel", () => {
    expect([pxvtName("PXVT1"), codeNorm("SPNT.BC")]).toEqual(["PXVT1", "spntbc"]);
  });

  it("chuyến bùn đổ PA.BUN (4a Bun.dbtb) là đất đổ bồi trộn bùn, không phải bùn trộn CN — vẫn đếm chuyến ở dòng máy (cột Bùn CN 5a của Excel)", () => {
    const s = KT_SPECS["5A"];
    const table = buildCross(s, toLines(s, [
      { keys: ["P9.", "CAT777E_C", "DatCN", "Bun CN", "B.TRON.CN", "CTKT1", "PXVT1"], values: [3, 90, 270] },
      { keys: ["P9.", "CAT777E_C", "DatCN", "Bun.dbtb", "B.TRON.CN", "CTKT1", "PXVT1"], values: [2, 60, 180] },
      { keys: ["P9.", "CAT777E_C", "DatCN", "DU.dbtb", "D.UOT.CN", "CTKT1", "PXVT1"], values: [1, 30, 90] },
      { keys: ["P9.", "CAT777E_C", "DatCN", "Dat.dbtb", "Nomin.CN", "CTKT1", "PXVT1"], values: [4, 120, 360] },
    ]).lines);
    const trips = table.columns.findIndex((c) => c.h1 === "CAT777E_C" && c.h3 === "Chuyến");
    const of = (kind: string, label: string) => table.rows.find((r) => r.kind === kind && r.label === label)!.cells;
    expect(of("note", "Trong đó: Bùn trộn CN")[trips]).toBe(3);
    expect(of("note", "Trong đó đất đổ bồi trộn bùn")[trips]).toBe(7);
    // dòng máy đếm mọi chuyến trừ 3 chuyến bùn trộn CN; m3 cộng đủ
    expect([of("row", "P9.")[trips], of("row", "P9.")[trips + 1]]).toEqual([7, 300]);
  });

  // keys: excavator, xe_khoá, clh5a, clh4a, cargoTypeCode, excavatorUnitCode, vehicleUnitCode — values: tripCount, totalM3, totalTkm
  const raw = [
    { keys: ["P9.", "CAT777E_C", "SPNT", "Dat HSB", "", "CTKT1", "PXVT1"], values: [10, 300, 900] },
    { keys: ["P9.", "CAT777E_C", "DatSX", "Dat HSB", "DBTron", "CTKT1", "PXVT1"], values: [20, 600, 1800] },
    // cùng chuyến bùn trộn ghi 2 dòng: đất trộn (tính) và bùn (chỉ ở "Trong đó")
    { keys: ["P9.", "CAT777E_C_Roda", "DatSX", "Bun SX", "B.TRON", "CTKT1", "PXVT1"], values: [2, 40, 100] },
    { keys: ["HT7.", "HD785-7_B", "DatSX", "D.uot", "D.UOT", "CKCĐ", "PXVT4"], values: [3, 90, 270] },
    { keys: ["HT7.", "HD785-7_B", "DatCN", "Dat.dbtb", "", "CKCĐ", "PXVT4"], values: [4, 120, 360] },
    { keys: ["HT7.", "HD785-7_B", "xitSPNT", "daxit", "", "CKCĐ", "PXVT4"], values: [5, 150, 450] },
    { keys: ["HT7.", "HD785-7_B", "", "Dat HSB", "", "CKCĐ", "PXVT4"], values: [1, 5, 5] }, // chưa gán 5a: không được mất
  ];
  const spec = KT_SPECS["5A"];
  const t = buildCross(spec, toLines(spec, raw).lines);
  const at = (h1: string, h3: string) => t.columns.findIndex((c) => c.h1 === h1 && c.h3 === h3);
  const row = (label: string, after?: string) => t.rows.find((r) => r.label === label && (after === undefined || r.after === after))!;

  it("cột theo từng PXVT: chủng loại xe rồi TỔNG PXVTx, cuối là TỔNG CỘNG CTY", () => {
    const hr = headerRows(t.columns);
    expect(hr[0].map((c) => c.text)).toEqual(["CAT777E_C", "CAT777E_C_Roda", "TỔNG PXVT1", "HD785-7_B", "TỔNG PXVT4", "TỔNG CỘNG CTY"]);
    expect(t.columns.slice(0, 3).map((c) => [c.h2, c.h3])).toEqual([["PXVT1", "Chuyến"], ["PXVT1", "m3"], ["PXVT1", "Tkm"]]);
  });

  it("một PXVT thì không có TỔNG CỘNG CTY", () => {
    const one = buildCross(spec, toLines(spec, raw.slice(0, 3)).lines);
    expect([...new Set(one.columns.map((c) => c.h1))]).toEqual(["CAT777E_C", "CAT777E_C_Roda", "TỔNG PXVT1"]);
  });

  it("dòng cố định theo mẫu; bùn trộn không đếm lặp chuyến nhưng m3 cộng đủ; số chưa gán 5a không mất", () => {
    expect(shape(t.rows.filter((r) => r.kind === "total" || r.kind === "section" || r.kind === "group"))).toEqual([
      "total||Tổng Cộng",
      "section|A|Vận chuyển đất",
      "group|1|ĐĐLT từ vỉa", "group|2|Đất CBSX", "group|3|Đất CN", "group|4|Đất PA", "group|5|Đất CN gia cố đường do sụt lún", "group|6|Đất KPMB",
      "section|B|Vận chuyển đá xít",
      "group|1|Đá loại từ NK", "group|2|Đá loại từ SPNT",
      "section|C|Chưa gán CLH (5a) của chủng loại hàng",
    ]);
    // 10 + 20 (đất trộn) + 3 + 4 + 5 + 1 = 43; 2 chuyến dòng bùn trộn không cộng
    expect(t.rows[0].cells[at("TỔNG CỘNG CTY", "Chuyến")]).toBe(43);
    expect(row("Đất CBSX").cells[at("TỔNG PXVT1", "m3")]).toBe(640);
    expect(row("Đất CBSX").cells[at("TỔNG PXVT1", "Chuyến")]).toBe(20);
    expect(t.rows[0].cells[at("TỔNG CỘNG CTY", "m3")]).toBe(1305);
    const note = row("Trong đó: Bùn trộn");
    expect([note.no, note.before, note.after, note.cells[at("CAT777E_C_Roda", "m3")]]).toEqual(["*", "P9.", "B.TRON", 40]);
    expect(row("Kiểm tra tổng Bùn trộn").cells[at("TỔNG PXVT1", "Chuyến")]).toBe(2);
    // dòng máy: đơn vị xúc và mã hàng vẫn giữ trong dữ liệu dòng (không còn là cột)
    const machine = row("P9.", "DatSX");
    expect([machine.before, machine.cells[at("TỔNG PXVT1", "Chuyến")]]).toEqual(["CTKT1", 20]);
    // Bùn ướt theo mã chủng loại hàng B.Duot như Excel, không theo cột 4a
    expect(t.rows.some((r) => r.label === "Trong đó: Bùn ướt")).toBe(false);
    expect(row("Trong đó đất đổ bồi trộn bùn").cells[at("TỔNG PXVT4", "Chuyến")]).toBe(4);
  });

  it('5a "GCĐ" (nơi nhận tải "…Gia cố đường") cộng cùng khối đất gia cố đường với PCMB', () => {
    const g = buildCross(spec, toLines(spec, [
      { keys: ["P9.", "CAT777E_C", "PCMB", "PCMB", "", "CTKT1", "PXVT1"], values: [1, 30, 90] },
      { keys: ["P9.", "CAT777E_C", "GCĐ", "GCĐ", "", "CTKT1", "PXVT1"], values: [2, 60, 180] },
    ]).lines);
    const col = g.columns.findIndex((c) => c.h1 === "TỔNG PXVT1" && c.h3 === "m3");
    expect(g.rows.find((r) => r.label === "Đất CN gia cố đường do sụt lún")!.cells[col]).toBe(90);
    expect(g.rows.some((r) => r.label.startsWith("Chưa gán"))).toBe(false);
  });

  it("6A: mục I (dòng a-d + máy), II đủ 10 nhóm như mẫu; cám từng mã; NKCN đánh a, b…", () => {
    const s = KT_SPECS["6A-TD"];
    // keys như trên — values: tripCount, surveyTon, surveyTkm
    const r6 = [
      { keys: ["P20.", "CAT777E_C", "ThanNK", "ThanSX", "", "CTKT3", "PXVT1"], values: [5, 150, 400] },
      { keys: ["P12.", "HD785-7_C", "NKCN", "ThanCN", "", "CTKT3", "PXVT1"], values: [2, 80, 200] },
      { keys: ["P12.", "HD785-7_C", "cam7_8", "ThanCN", "", "CTKT3", "PXVT1"], values: [4, 160, 90] },
      { keys: ["P12.", "HD785-7_C", "cam3_4", "ThanCN", "", "CTKT3", "PXVT1"], values: [1, 40, 20] },
      { keys: ["P12.", "HD785-7_C", "NKST", "ThanCN", "", "CTKT3", "PXVT1"], values: [1, 30, 50] },
      { keys: ["DS1.", "HD785-7_C", "SPNT.BC", "ThanCN", "", "STTT", "PXVT1"], values: [3, 90, 100] },
      { keys: ["DS1.", "HD785-7_C", "BSNK", "ThanCN", "", "STTT", "PXVT1"], values: [1, 20, 30] },
    ];
    const t6 = buildCross(s, toLines(s, r6).lines);
    expect(shape(t6.rows.filter((r) => r.kind !== "row"))).toEqual([
      "total||Tổng than",
      "section|I|Than Nguyên Khai Sản Xuất",
      "section|II|Chuyển tải công nghệ",
      "group|1|Than Nguyên Khai Công Nghệ",
      "group|2|Cám sạch chuyển tải công nghệ",
      "group|3|Nguyên khai sơ tuyển",
      "group|4|Bã sàng",
      "group|5|Cục don",
      "group|6|ĐĐLT Bãi chứa",
      "group|7|NK CB cục nhặt tay",
      "group|8|Cục xô",
      "group|9|Đất đá lẫn than xúc dọn sơ tuyển",
      "group|10|Bùn 3b",
    ]);
    expect(shape(t6.rows.slice(2, 7))).toEqual(["row|a|CTKT1", "row|b|CTKT2", "row|c|CTKT3", "row|d|CKCĐ", "row||P20."]);
    expect(t6.rows.find((r) => r.after === "NKCN")!.no).toBe("a");
    expect(t6.rows.find((r) => r.label === "Cám 7+Cám 8")!.cells.slice(-3)).toEqual([4, 160, 90]);
    expect(t6.rows[0].cells.slice(-3)).toEqual([17, 570, 890]);
  });
});
