import { describe, expect, it } from "vitest";
import { cleanSources, defaultSourcesFor, EMPTY_SOURCES, NO_FILTERS, resolveCargoContains, fixColumns, hasFixedColumns } from "../src/modules/report/sheet/sheetSources";

describe("nguồn số liệu khai sẵn theo mẫu", () => {
  it("báo cáo Khai thác (bản chép PA 2026-12-22): 9 cột (đất SX, đất CN có chữ CN, than SX) × 3 đơn vị, bỏ trống cột tự nhập", () => {
    const c = defaultSourcesFor("KSX-BC-KHAI-THAC");
    expect(c.items).toHaveLength(9);
    const cols = c.items.map((s) => s.col);
    expect(cols).toEqual([2, 3, 4, 7, 8, 9, 26, 27, 28]);
    expect(cols).not.toContain(10); // KT3-cn-PCMB gõ tay
    expect(cols).not.toContain(12); // ĐCN-H6-CKCĐ gõ tay
    const cn = c.items.find((s) => s.col === 7)!;
    expect(cn.filters).toMatchObject({ products: ["Dat_CN"], cargoContains: "CN", excavatorUnits: ["CTKT1"] });
  });

  it("vận chuyển nội bộ: PXVT hiện trong file: 8 cột (đất SX / đất CN / than SX / than CN × m3|tấn, Tkm), PXVT3 chỉ đất (than ẩn trong file), PXVT7 ẩn cả khối; không đụng cột cung độ|tấn, Tkm), không đụng cột cung độ", () => {
    const c = defaultSourcesFor("KSX-VAN-CHUYEN-NOI-BO");
    expect(c.items).toHaveLength(4 * 8 + 4);
    expect(c.items.some((s) => s.filters.units[0] === "PXVT7")).toBe(false);
    expect(new Set(c.items.map((s) => s.col)).size).toBe(c.items.length); // không cột nào bị gán hai lần
    const pxvt1 = c.items.filter((s) => s.filters.units[0] === "PXVT1").map((s) => `${s.col}:${s.measure}`);
    expect(pxvt1).toEqual(["2:totalM3", "4:totalTkm", "14:totalM3", "16:totalTkm", "23:totalTon", "24:totalTkm", "26:totalTon", "27:totalTkm"]);
  });

  it("PA (mẫu 2026-12-22): Đất SX / Đất CN (mã hàng CÓ CHỮ CN) / Than SX × 3 đơn vị khai thác; J, L, N tự nhập", () => {
    const c = defaultSourcesFor("KSX-P-A");
    expect(c.items.map((s) => s.col)).toEqual([2, 3, 4, 7, 8, 9, 26, 27, 28]);
    expect(c.items.find((s) => s.col === 2)!.filters).toMatchObject({ products: ["Dat_SX"], excavatorUnits: ["CTKT1"] });
    expect(c.items.find((s) => s.col === 9)!.filters).toMatchObject({ products: ["Dat_CN"], cargoContains: "CN", cargoSuffix: "", excavatorUnits: ["CTKT3"] });
    expect(c.items.find((s) => s.col === 27)!).toMatchObject({ measure: "totalTon", filters: { products: ["Than_SX"], excavatorUnits: ["CTKT2"] } });
  });

  it("theo dõi xúc bùn moong CN: vỉa .PA.BUN, mã hàng đuôi CN", () => {
    const c = defaultSourcesFor("KSX-BUN-MOONG-CN");
    expect(c.items.map((s) => s.col)).toEqual([2, 3, 5, 6, 7, 8, 9]);
    for (const s of c.items) expect(s.filters).toMatchObject({ loadingContains: ".PA.BUN", cargoSuffix: "CN" });
  });

  it("mẫu khác không có nguồn khai sẵn; cấu hình đã lưu đọc lại đủ trường mới", () => {
    expect(defaultSourcesFor("NLTH-THNL-NGTHU")).toBe(EMPTY_SOURCES); // QTNL-VTn, Chênh lệch TĐ, HS ngày mưa nay đã có nguồn khai sẵn
    const back = cleanSources(JSON.parse(JSON.stringify(defaultSourcesFor("KSX-P-A"))));
    expect(back.items[3].filters.cargoContains).toBe("CN");
    expect(cleanSources({ ...back, columns: { "10": ["A", "B"], x: ["bad"] } }).columns).toEqual({ "10": ["A", "B"] });
    const old = cleanSources({ dayCol: 1, items: [{ id: "a", col: 2, measure: "totalM3", filters: { units: ["X"] } }] });
    expect(old.items[0].filters).toEqual({ ...NO_FILTERS, units: ["X"] });
  });

  it("chủng loại có chữ CN → chọn sẵn trong ô danh sách (2026-12-22)", () => {
    const cfg = defaultSourcesFor("KSX-P-A");
    const types = [{ id: 1, code: "Nomin.CN" }, { id: 2, code: "B.TRON.CN.PA" }, { id: 3, code: "Dat" }, { id: 4, code: "cn-x" }];
    const out = resolveCargoContains(cfg, types);
    const cn = out.items.find((s) => s.id === "pa-datcn-1")!;
    expect(cn.filters.cargoIds).toEqual([1, 2, 4]);
    expect(cn.filters.cargoContains).toBeUndefined();
    expect(resolveCargoContains(out, types)).toBe(out);
    expect(resolveCargoContains(cfg, [])).toBe(cfg);
  });

  it("tờ theo mẫu cố định cột: cột bị dời / thêm / bỏ được đưa về mẫu, giữ Số liệu + bộ lọc đã chọn (2026-12-22)", () => {
    expect(hasFixedColumns("KSX-P-A")).toBe(true);
    expect(hasFixedColumns("KHONG-CO")).toBe(false);
    const d = defaultSourcesFor("KSX-P-A");
    const [a, b, ...rest] = d.items;
    const messed = { ...d, dayCol: 9, items: [{ ...a, col: 40, filters: { ...a.filters, units: ["X"] } }, ...rest, { ...b, id: "tu-them", col: 50 }] };
    const out = fixColumns(messed, "KSX-P-A");
    expect(out.dayCol).toBe(d.dayCol);
    expect(out.items.map((s) => [s.id, s.col])).toEqual(d.items.map((s) => [s.id, s.col]));
    expect(out.items[0].filters.units).toEqual(["X"]);
    expect(fixColumns(EMPTY_SOURCES, "KHONG-CO")).toBe(EMPTY_SOURCES);
  });
});
