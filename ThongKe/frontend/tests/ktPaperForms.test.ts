import { describe, expect, it } from "vitest";
import { buildCross, crossDims, headerRows, sortKey, toLines, vehicleColKey, type CrossLine } from "../src/modules/report/stat/crossForm";
import { earthKind, KT_SPECS } from "../src/modules/report/stat/ktForms";

// 2026-12-21 "Tồn tại phần mềm KT": các biểu 3a, 4a/4b, 5a/6a, B1–B4 dựng lại đúng mẫu giấy của Phòng KT-TC-TK.
const shape = (rows: { kind: string; no: string; label: string }[]) => rows.map((r) => `${r.kind}|${r.no}|${r.label}`);
const line = (x: Record<string, string>, col = "", extra: Partial<CrossLine> = {}): CrossLine => ({ group: "", row: "", cls: "", col, v: {}, x, ...extra });

describe("cột xe theo hạng, xe Roda tách riêng (mẫu 5a / 6a / B4)", () => {
  it("chủng loại + chữ đầu hạng, chuyến Roda thêm ' - Roda'", () => {
    expect(vehicleColKey(line({ vehicleRank: "C1", loadLevel: "Đủ tải" }, "CAT777E"))).toBe("CAT777E_C");
    expect(vehicleColKey(line({ vehicleRank: "C2", loadLevel: "RODA_2_3" }, "CAT777E"))).toBe("CAT777E_C - Roda");
    expect(vehicleColKey(line({ vehicleRank: "", loadLevel: "" }, "HD785"))).toBe("HD785");
  });
  it("khoá có thứ tự: số thứ tự la mã không làm lệch thứ tự mục", () => {
    expect([sortKey(8, "VIII", "Đất thải"), sortKey(2, "II", "V/c than")].sort()[0]).toContain("V/c than");
  });
});

describe("phân loại chuyến theo nhóm cột đất của mẫu 04A / 04B", () => {
  const k = (product: string, cargoType: string, seamGroup = "") => earthKind(line({ product, cargoType, seamGroup, cargoTtlCode: "", loadingPoint: "" }, "", { cls: "Đất" }));
  it("Đá sàng = Dat_TCN; PCMB theo nhóm vỉa; Dat_CN = đất công nghệ; bùn / đất ướt / đất thải theo chủng loại hàng; còn lại đất SX", () => {
    expect(k("Dat_TCN", "XitLoai(Tu NK)")).toBe("dasang");
    expect(k("Dat_SX", "Đất nổ mìn", "PA.PCMB.S+90")).toBe("pcmb");
    expect(k("Dat_CN", "Đất nổ mìn công nghệ (làm đường)")).toBe("cn");
    // chủ dự án chốt 2026-12-21: đá băng tải và xử lý bùn moong (khai Dat_CN) tính vào đất SX / bùn như mẫu giấy
    expect(k("Dat_CN", "Đá băng tải")).toBe("sx");
    expect(k("Dat_CN", "Bùn trộn công nghệ", "PAXlyBunMoong")).toBe("bun");
    expect(k("Dat_CN", "Đất trong PA bun tron.CN", "PA XLy Bun Moong")).toBe("sx");
    expect(k("Dat_SX", "Bùn trộn")).toBe("bun");
    expect(k("Dat_SX", "Bùn PA bùn chặn đuôi xe")).toBe("bun");
    expect(k("Dat_SX", "Đất trong PA bun tron")).toBe("sx");
    expect(k("Dat_SX", "Đất ướt")).toBe("uot");
    expect(k("Dat_SX", "Đất thải")).toBe("thai");
    expect(k("Dat_SX", "Đất nổ mìn")).toBe("sx");
    expect(earthKind(line({ product: "Than_SX" }, "", { cls: "Than" }))).toBeNull();
  });
});

describe("Mẫu 5a: A. Vận chuyển đất / B. đá xít › nhóm chỉ tiêu › máy xúc; cột xe theo hạng + Roda", () => {
  const spec = KT_SPECS["5A"];
  // keys: excavator, vehicleType, vehicleRank, loadLevel, product, loadingPoint, seamGroup, cargoType, cargoTtlCode — values: tripCount, totalM3, totalTkm
  const raw = [
    { keys: ["P9", "CAT777E", "C1", "Đủ tải", "Dat_SX", "V14", "", "Đất đá lẫn than vỉa", ""], values: [10, 300, 900] },
    { keys: ["P9", "CAT777E", "C1", "RODA_2_3", "Dat_SX", "V14", "", "Bùn trộn", ""], values: [2, 40, 100] },
    { keys: ["HT7", "CAT773E", "A", "Đủ tải", "Dat_TCN", "Sàng 3.CS", "", "XitLoai(Tu NK)", ""], values: [3, 60, 150] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);

  it("dùng đúng các trường", () => {
    expect(crossDims(spec)).toEqual(["excavator", "vehicleType", "vehicleRank", "loadLevel", "product", "loadingPoint", "seamGroup", "cargoType", "cargoTtlCode"]);
  });
  it("cột: CAT773E_A, CAT777E_C, CAT777E_C - Roda, TỔNG", () => {
    expect(headerRows(t.columns)[0].map((c) => c.text)).toEqual(["CAT773E_A", "CAT777E_C", "CAT777E_C - Roda", "TỔNG"]);
    expect(t.rows[0]).toMatchObject({ kind: "total", label: "Tổng cộng", cells: [3, 60, 150, 10, 300, 900, 2, 40, 100, 15, 400, 1150] });
  });
  it("dòng: mục A / B, nhóm SPNT từ vỉa, Đất CBSX (trong đó bùn trộn, bùn chặn), Xít loại từ NK", () => {
    const s = shape(t.rows).filter((x) => !x.startsWith("row|"));
    expect(s).toEqual([
      "total||Tổng cộng",
      "section|A|Vận chuyển đất",
      "group|1|SPNT từ vỉa",
      "group|2|Đất CBSX",
      "note||* Trong đó: Bùn trộn",
      "note||* Trong đó: Bùn chặn",
      "section|B|Vận chuyển đá xít",
      "group|1|Xít loại từ NK",
    ]);
    const bun = t.rows.find((r) => r.label === "* Trong đó: Bùn trộn")!;
    expect(bun.cells.slice(-3)).toEqual([2, 40, 100]);
    expect(t.rows.filter((r) => r.kind === "row").map((r) => r.label)).toEqual(["P9", "P9", "HT7"]);
  });
});

describe("Mẫu 04A: cột ĐẤT ĐÁ cố định theo nhóm chủng loại hàng, TỔNG CỘNG ở trên", () => {
  const spec = KT_SPECS["KT-04A"];
  // keys: vehicleType, vehicle, class, product, cargoType, seamGroup, cargoTtlCode — values: totalM3, totalTon, totalTkm
  const raw = [
    { keys: ["CAT777E", "964", "Đất", "Dat_SX", "Đất nổ mìn", "", ""], values: [100, 250, 500] },
    { keys: ["CAT777E", "964", "Đất", "Dat_SX", "Đất thải", "", ""], values: [10, 25, 30] },
    { keys: ["CAT777E", "964", "Đất", "Dat_TCN", "XitLoai(Tu NK)", "", ""], values: [5, 12, 6] },
    { keys: ["CAT777E", "964", "Than", "Than_SX", "Than NK", "", ""], values: [0, 50, 250] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);
  it("tiêu đề theo mẫu giấy", () => {
    expect(headerRows(t.columns)[1].slice(0, 8).map((c) => c.text)).toEqual([
      "Đất sản xuất", "Đất thải", "Đất CN PCMB", "Đất công nghệ", "Bùn sản xuất", "Đất ướt", "Đá sàng", "Tổng đất",
    ]);
    expect(t.rows[0]).toMatchObject({ kind: "total", label: "TỔNG CỘNG" });
  });
  it("chia đúng nhóm, tổng đất = 7 nhóm, CĐBQ = Tkm ÷ tấn", () => {
    const xe = t.rows.find((r) => r.label === "964")!;
    // sx(100,500) thai(10,30) pcmb cn bun uot (trống) dasang(5,6) tổng đất(115,536) than CN (trống) than SX(50,250) tổng tkm 786, CĐBQ 786/337
    expect(xe.cells.slice(0, 16)).toEqual([100, 500, 10, 30, null, null, null, null, null, null, null, null, 5, 6, 115, 536]);
    expect(xe.cells.slice(16, 21)).toEqual([null, null, 50, 250, 786]);
    expect(xe.cells[21]).toBeCloseTo(786 / 337, 5);
  });
});

describe("Mẫu 03A: Cộng ca sau xe của ca; Cộng cả ngày 3 dòng chuyến / M3 đất, tấn than / Tkm", () => {
  const spec = KT_SPECS["KT-03A"];
  it("có chiều cao nâng tải trong tiêu đề tuyến và 2 dòng chân biểu", () => {
    expect(spec.extraDims).toContain("routeLiftM");
    expect(spec.groupTotalAfter).toBe(true);
    expect(spec.footer?.map((f) => f.label)).toEqual(["Cộng cả ngày — M3 đất, tấn than", "Cộng cả ngày — Tkm"]);
  });
});

describe("B4: cột Tổng trước, mục I–VIII theo mẫu", () => {
  const spec = KT_SPECS["KT-B4"];
  // keys: cargoType, class, vehicleType, vehicleRank, loadLevel, product, loadingPoint, seamGroup, cargoTtlCode — values: totalM3, totalTon, totalTkm
  const raw = [
    { keys: ["Đất thải", "Đất", "HD785", "C1", "Đủ tải", "Dat_SX", "", "", ""], values: [10, 25, 50] },
    { keys: ["Than NK", "Than", "HD785", "C1", "RODA_2_3", "Than_SX", "", "", ""], values: [0, 40, 80] },
    { keys: ["Đất nổ mìn", "Đất", "HD785", "C1", "Đủ tải", "Dat_SX", "", "", ""], values: [100, 250, 500] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);
  it("cột Tổng rồi HD785_C, HD785_C - Roda; mục I, II, VIII theo thứ tự", () => {
    expect(headerRows(t.columns)[0].map((c) => c.text)).toEqual(["Tổng", "HD785_C", "HD785_C - Roda"]);
    expect(shape(t.rows).filter((x) => x.startsWith("section|"))).toEqual(["section|I|V/c đất nguyên khối", "section|II|V/c than", "section|VIII|Đất thải"]);
  });
});

describe("B3 A: chỉ tiêu sản lượng theo mẫu", () => {
  const spec = KT_SPECS["KT-B3A"];
  // keys: cargoType, class, product, loadingPoint, seamGroup, unloadingPoint, cargoTtlCode — values: totalM3, totalTon, totalTkm
  const raw = [
    { keys: ["Đất nổ mìn", "Đất", "Dat_SX", "V14", "", "BT Bắc", ""], values: [100, 250, 500] },
    { keys: ["Đá băng tải", "Đất", "Dat_CN", "Bunke", "", "BT Bắc", ""], values: [7, 18, 20] },
    { keys: ["XitLoai(Tu NK)", "Đất", "Dat_TCN", "Sàng 3.CS", "", "BT", ""], values: [5, 12, 6] },
    { keys: ["XitLoai(Tu NK)", "Đất", "Dat_TCN", "Kho 1", "", "BT", ""], values: [2, 5, 3] },
    { keys: ["Than NK", "Than", "Than_SX", "V14", "", "Kho", ""], values: [0, 40, 80] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);
  it("đá NK ở nhà sàng vào mục I, ở nơi khác vào mục III", () => {
    const s = shape(t.rows).filter((x) => /^(section|row)\|/.test(x));
    expect(s).toEqual([
      "section|I|Vận chuyển đất đá",
      "row|1|Tổng đất CBSX",
      "row|5|Đá NK loại từ nhà sàng",
      "section|II|Vận chuyển than + chuyển tải CN",
      "row|1|Than nguyên khai vỉa",
      "section|III|Vận chuyển đá loại + xúc dọn",
      "row|2|Đá loại từ NK v/c công nghệ",
    ]);
    expect(t.rows.find((r) => r.label === "- Đất bóc hệ số")?.cells[3]).toBe(100);
    // đá băng tải (Dat_CN) nằm trong Tổng đất CBSX, dòng "quá cỡ từ Bunke"
    expect(t.rows.find((r) => r.label === "Tổng đất CBSX")?.cells[3]).toBe(107);
    expect(t.rows.find((r) => r.label === "- V/c đất đá quá cỡ từ Bunke ra bãi thải")?.cells[3]).toBe(7);
  });
});
