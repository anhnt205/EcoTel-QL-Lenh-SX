import { describe, expect, it } from "vitest";
import { buildCross, crossDims, headerRows, toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { codeNorm, vehicleHead } from "../src/modules/report/stat/pxvt56";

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
      expect(crossDims(s)).toEqual(["excavator", "vehicleTypeRankGroupRodaKey", "clh5a", "clh4a", "cargoTtlCode", "excavatorUnitCode"]);
    }
    expect(KT_SPECS["5A"].fixedFilters).toEqual({ class: ["Đất"] });
    expect(KT_SPECS["6A"].fixedFilters).toEqual({ class: ["Than"] });
    expect(KT_SPECS["5A-TD"].title).toBe("BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN ĐẤT ĐÁ (SỐ TRẮC ĐỊA)");
    expect(KT_SPECS["6A"].title).toBe("BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN THAN (SỐ THỐNG KÊ)");
    expect(KT_SPECS["5A"].formCode).toBe("Mẫu 5A");
  });

  it("tiêu đề xe 2 tầng như Excel: CAT777E › Loại C, Roda riêng", () => {
    expect(vehicleHead("CAT777E_C")).toEqual(["CAT777E", "Loại C"]);
    expect(vehicleHead("HD785-7_C_Roda")).toEqual(["HD785-7", "Loại C (Roda)"]);
    expect(codeNorm("SPNT.BC")).toBe(codeNorm("spnt bc"));
  });

  // keys: excavator, xe_khoá, clh5a, clh4a, cargoTtlCode, excavatorUnitCode — values: tripCount, totalM3, totalTkm
  const raw = [
    { keys: ["P9.", "CAT777E_C", "SPNT", "Dat HSB", "", "CTKT1"], values: [10, 300, 900] },
    { keys: ["P9.", "CAT777E_C", "DatSX", "Dat HSB", "", "CTKT1"], values: [20, 600, 1800] },
    { keys: ["P9.", "CAT777E_C_Roda", "DatSX", "Bun SX", "buntron", "CTKT1"], values: [2, 40, 100] },
    { keys: ["P9.", "CAT777E_C", "DatSX", "Bun SX", "B.chan", "CTKT1"], values: [1, 10, 20] },
    { keys: ["HT7.", "HD785-7_B", "DatSX", "D.uot", "Dat uot", "CKCĐ"], values: [3, 90, 270] },
    { keys: ["HT7.", "HD785-7_B", "DatCN", "Dat.dbtb", "", "CKCĐ"], values: [4, 120, 360] },
    { keys: ["HT7.", "HD785-7_B", "xitSPNT", "daxit", "", "CKCĐ"], values: [5, 150, 450] },
    { keys: ["HT7.", "HD785-7_B", "", "Dat HSB", "", "CKCĐ"], values: [1, 5, 5] }, // chưa gán 5a: không được mất
  ];
  const spec = KT_SPECS["5A"];
  const t = buildCross(spec, toLines(spec, raw).lines);

  it("cột: Tổng cộng rồi từng xe (Roda sau bản thường), mỗi khối Chuyến / m3 / Tkm", () => {
    const hr = headerRows(t.columns);
    expect(hr[0].map((c) => c.text)).toEqual(["Tổng cộng", "CAT777E", "HD785-7"]);
    expect(hr[1].map((c) => c.text)).toEqual(expect.arrayContaining(["Loại C", "Loại C (Roda)", "Loại B"]));
    expect(t.columns.slice(0, 3).map((c) => c.h3)).toEqual(["Chuyến", "m3", "Tkm"]);
  });

  it("dòng: Tổng Cộng, mục A / B, nhóm theo 5a, dòng a-e theo đơn vị xúc, máy xúc, Trong đó từng máy; số không mất", () => {
    expect(shape(t.rows)).toEqual([
      "total||Tổng Cộng",
      "section|A|Vận chuyển đất",
      "group|1|ĐĐLT từ vỉa",
      "note|a|CTKT1",
      "row||P9.",
      "group|2|Đất CBSX",
      "note|a|CTKT1",
      "note|d|CKCĐ",
      "row||HT7.",
      "note||Trong đó: Bùn ướt",
      "row||P9.",
      "note||Trong đó: Bùn trộn",
      "note||Trong đó: Bùn chặn",
      "group|3|Đất CN",
      "note|d|CKCĐ",
      "row||HT7.",
      "note||Trong đó đất đổ bồi trộn bùn",
      "section|B|Vận chuyển đá xít",
      "group|2|Đá loại từ SPNT",
      "note|d|CKCĐ",
      "row||HT7.",
      "section|C|Chưa gán CLH (5a) của chủng loại hàng",
      "group||Đất đá khác",
      "row||HT7.",
    ]);
    // Tổng = mọi chuyến kể cả chuyến chưa gán 5a: chuyến 46, m3 1315
    expect(t.rows[0].cells.slice(0, 3)).toEqual([46, 1315, 3905]);
    const bunTron = t.rows.find((r) => r.label === "Trong đó: Bùn trộn")!;
    // Roda tách cột: CAT777E_C_Roda
    const idx = t.columns.findIndex((c) => c.h2 === "Loại C (Roda)" && c.h3 === "m3");
    expect(bunTron.cells[idx]).toBe(40);
  });

  it("6A: mục I (không in dòng nhóm), II chuyển tải công nghệ; cám theo từng mã; nhóm một dòng không liệt kê máy xúc", () => {
    const s = KT_SPECS["6A-TD"];
    // keys như trên — values: tripCount, surveyTon, surveyTkm
    const r6 = [
      { keys: ["P20.", "CAT777E_C", "ThanNK", "ThanSX", "", "CTKT3"], values: [5, 150, 400] },
      { keys: ["P12.", "HD785-7_C", "NKCN", "ThanCN", "", "CTKT3"], values: [2, 80, 200] },
      { keys: ["P12.", "HD785-7_C", "cam7_8", "ThanCN", "", "CTKT3"], values: [4, 160, 90] },
      { keys: ["P12.", "HD785-7_C", "cam3_4", "ThanCN", "", "CTKT3"], values: [1, 40, 20] },
      { keys: ["P12.", "HD785-7_C", "NKST", "ThanCN", "", "CTKT3"], values: [1, 30, 50] },
      { keys: ["DS1.", "HD785-7_C", "SPNT.BC", "ThanCN", "", "STTT"], values: [3, 90, 100] },
      { keys: ["DS1.", "HD785-7_C", "BSNK", "ThanCN", "", "STTT"], values: [1, 20, 30] },
    ];
    const t6 = buildCross(s, toLines(s, r6).lines);
    expect(shape(t6.rows)).toEqual([
      "total||Tổng than",
      "section|I|Than Nguyên Khai Sản Xuất",
      "note|c|CTKT3",
      "row||P20.",
      "section|II|Chuyển tải công nghệ",
      "group|1|Than Nguyên Khai Công Nghệ",
      "row||P12.",
      "group|2|Cám sạch chuyển tải công nghệ",
      "row||Cám 3+4a",
      "row||Cám 7+Cám 8",
      "group|3|Nguyên khai sơ tuyển",
      "group|4|Bã sàng",
      "row||Bã sàng NK",
      "group|6|ĐĐLT Bãi chứa",
      "row||DS1.",
    ]);
    expect(t6.rows[0].cells.slice(0, 3)).toEqual([17, 570, 890]);
    expect(t6.columns.slice(0, 3).map((c) => c.h3)).toEqual(["Chuyến", "Tấn", "Tkm"]);
  });
});
