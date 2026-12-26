import { describe, expect, it } from "vitest";
import { crossDims, toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { buildTtl, pxvtNumber, TTL_DEFS, TTL_SPEC, ttlRowOf, ttlVehicleLabel } from "../src/modules/report/stat/ttlForm";

/** dòng máy chủ giả: keys = [mã TTL, Đất/Than, Chủng loại xe + Nhóm hạng xe (Roda)], values = [m3, tấn, tkm] */
const raw = (code: string, cls: string, vehicle: string, m3: number, ton: number, tkm: number) => ({
  keys: [code, cls, vehicle],
  values: [m3, ton, tkm],
});
const table = (data: ReturnType<typeof raw>[]) => buildTtl(toLines(TTL_SPEC, data).lines);
const rowOf = (t: ReturnType<typeof buildTtl>, label: string) => t.rows.find((r) => r.label === label)!;

describe("Bản thanh toán sản lượng than - đất theo Mã hàng TTL", () => {
  it("đã đăng ký ở KT_SPECS, lấy số theo [mã TTL, Đất/Than, loại xe, hạng, mức tải]", () => {
    expect(KT_SPECS["KT-TTL"]).toBe(TTL_SPEC);
    expect(crossDims(TTL_SPEC)).toEqual(["cargoTtlCode", "class", "vehicleTypeRankGroupRodaKey"]);
    expect(TTL_SPEC.unitDim).toBe("vehicleUnitCode");
  });

  it("mã hàng TTL → dòng của mẫu: không phân biệt hoa thường / dấu / khoảng trắng, và các tên khác Excel của danh mục", () => {
    expect(ttlRowOf("DAT_NK")).toBe("nk");
    expect(ttlRowOf("  dat_nk ")).toBe("nk");
    expect(ttlRowOf("ThanSX")).toBe("thanSX");
    expect(ttlRowOf("Dat uot")).toBe("uot"); // mẫu: Dat_uot
    expect(ttlRowOf("DAT thai")).toBe("thai"); // mẫu: DAT_thai
    expect(ttlRowOf("Cám 7_8")).toBe("cam78"); // mẫu: cam7_8
    expect(ttlRowOf("NK cục NT")).toBe("nkNT");
    expect(ttlRowOf("ddlt xuc don ")).toBe("xucdon"); // mẫu có dấu cách thừa
    expect(ttlRowOf("xitSPNT")).toBe("xitSPNT"); // mẫu: xitloai_SPNT
    expect(ttlRowOf("ĐĐLT.Baichua")).toBe("baiChua"); // mẫu: SPNT.BaiChua
    expect(ttlRowOf("SPNT.VIA")).toBe("via");
    expect(ttlRowOf("thai.PCMB")).toBe("thaiPcmb");
    expect(ttlRowOf("")).toBeNull();
    expect(ttlRowOf("MaLa")).toBeNull();
  });

  it("dòng đúng thứ tự và nhãn của mẫu (giữ số La Mã lặp), mỗi mã TTL một dòng", () => {
    const labels = TTL_DEFS.map((d) => d.label.trim());
    expect(labels[0]).toBe("I/ V/c đất nguyên khối :");
    expect(labels).toContain("V/ Đất đá lẫn than xúc dọn");
    expect(labels.indexOf("V/ Đá xít")).toBeGreaterThan(labels.indexOf("VI/ Đá loại nhà sàng (xít loại từ NK)"));
    expect(labels.at(-1)).toBe("VIII/Đất thải PCMB");
    const codes = TTL_DEFS.map((d) => d.code).filter(Boolean);
    expect(new Set(codes).size).toBe(codes.length);
    expect(new Set(TTL_DEFS.map((d) => d.id)).size).toBe(TTL_DEFS.length);
  });

  it("cột = Tổng + từng khoá 'Chủng loại xe + Nhóm hạng xe (Roda)' của máy chủ, natural sort, Roda đứng ngay sau bản thường (đúng thứ tự Excel)", () => {
    const keys = ["CAT777E_C_Roda", "CAT777E_C", "CAT777D_C", "CAT777_B", "CAT777_A_Roda", "CAT777_A", "CAT773E_C_Roda", "CAT773E_C", "CAT777D_C_Roda"];
    const t = table(keys.map((k, i) => raw("DAT_NK", "Đất", k, 10 + i, 20 + i, 100 + i)));
    expect(t.blocks).toEqual(["Tổng", "CAT773E_C", "CAT773E_C_Roda", "CAT777_A", "CAT777_A_Roda", "CAT777_B", "CAT777D_C", "CAT777D_C_Roda", "CAT777E_C", "CAT777E_C_Roda"]);
    expect(t.rows[0].cells).toHaveLength(t.blocks.length * 4);
    // chuyến chưa có khoá xe (thiếu chủng loại) vào cột riêng xếp cuối, vẫn cộng vào Tổng
    const t2 = table([raw("DAT_NK", "Đất", "CAT777E_C", 1, 2, 3), raw("DAT_NK", "Đất", "", 4, 5, 6)]);
    expect(t2.blocks).toEqual(["Tổng", "CAT777E_C", "Chưa có chủng loại xe"]);
    expect(t2.rows[0].cells.slice(0, 4)).toEqual([9 / 7, 7, 5, 9]);
    expect(ttlVehicleLabel("CAT777E_C_Roda")).toBe("CAT777E_C_Roda");
  });

  it("đất: sản lượng m3, tấn đất, Tkm; than: sản lượng = tấn, không có tấn đất; C.độ BQ = Tkm ÷ tấn", () => {
    const t = table([
      raw("DAT_NK", "Đất", "CAT777E_C", 100, 264, 1056), // CĐ = 4
      raw("ThanSX", "Than", "CAT777E_C", 0, 50, 200), // CĐ = 4
    ]);
    expect(t.rows[0].cells.slice(0, 4)).toEqual([4, 264, 100, 1056]); // I/ khối Tổng: [CĐ, tấn đất, m3, Tkm]
    const sx = rowOf(t, "1- Than N. Khai SX");
    expect(sx.cells.slice(0, 4)).toEqual([4, 0, 50, 200]);
  });

  it("dòng nhóm = tổng các mã con như công thức Excel; Cộng = I + II + III + IV + V…VIII; dòng CN không mã để trống", () => {
    const t = table([
      raw("DAT_NK", "Đất", "CAT777E_C", 100, 200, 1000),
      raw("ThanSX", "Than", "CAT777E_C", 0, 10, 40),
      raw("cam3_4", "Than", "CAT777E_C", 0, 5, 20),
      raw("Cám 7_8", "Than", "CAT777E_C", 0, 3, 9),
      raw("buntron", "Đất", "CAT777E_C", 10, 20, 80),
      raw("DBTron", "Đất", "CAT777E_C", 30, 60, 240),
      raw("B.chan", "Đất", "CAT777E_C", 1, 2, 8),
      raw("xitCTNB", "Đất", "CAT777E_C", 5, 9, 30),
      raw("xitSPNT", "Đất", "CAT777E_C", 6, 11, 33),
      raw("DAT thai", "Đất", "CAT777E_C", 7, 13, 70),
    ]);
    const q = (label: string) => rowOf(t, label).cells[2]; // Sản lượng khối Tổng
    expect(q("II/ V/c Than")).toBe(10 + 5 + 3);
    expect(q(" - Than sạch chuyển tải")).toBe(5 + 3);
    expect(q("1. Đất đá trộn bùn")).toBe(10 + 30);
    expect(q("2. Bùn chặn đất đá")).toBe(1);
    expect(q("IV/ Bùn + Đất xử lý bùn")).toBe(10 + 30 + 1);
    expect(q("V/ Đá xít")).toBe(5 + 6);
    expect(q("VII/ Đất thải")).toBe(7);
    expect(rowOf(t, "Bùn trộn CN").cells.slice(0, 4)).toEqual([null, null, null, null]);
    const total = t.rows.at(-1)!;
    expect(total.kind).toBe("total");
    expect(total.cells[2]).toBe(100 + 18 + 41 + 11 + 7); // Excel cộng thẳng m3 + tấn than
    expect(total.cells[3]).toBe(1000 + 40 + 20 + 9 + 80 + 240 + 8 + 30 + 33 + 70);
    expect(t.unmatched).toEqual([]);
  });

  it("mã TTL không có trong mẫu (hoặc trống) không mất lặng lẽ: báo ở unmatched và KHÔNG cộng vào Cộng", () => {
    const t = table([raw("DAT_NK", "Đất", "CAT777E_C", 100, 200, 1000), raw("", "Đất", "CAT777E_C", 9, 9, 9), raw("MaLa", "Than", "CAT777E_C", 0, 1, 1)]);
    expect(t.unmatched).toEqual(["(chưa có mã TTL)", "MaLa"]);
    expect(t.rows.at(-1)!.cells[3]).toBe(1000);
  });

  it("không có số → bảng không có dòng Cộng (để màn hình báo không có số liệu)", () => {
    expect(table([]).rows.some((r) => r.kind === "total")).toBe(false);
  });

  it("dòng 2 của mẫu: 'Phân xưởng vận tải : <số>' theo PXVT đang chọn (mọi PXVT, kể cả PXVT2/3/7) hoặc Tất cả", () => {
    expect(pxvtNumber("PXVT1")).toBe("1");
    expect(pxvtNumber("PXVT 12")).toBe("12");
    expect(pxvtNumber("pxvt7")).toBe("7");
    expect(pxvtNumber("PXVT2")).toBe("2");
    expect(pxvtNumber("Tất cả")).toBe("Tất cả");
    expect(pxvtNumber("")).toBe("Tất cả");
  });
});
