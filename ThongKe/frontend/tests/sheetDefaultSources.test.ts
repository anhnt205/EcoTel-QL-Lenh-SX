import { describe, expect, it } from "vitest";
import { cleanSources, defaultSourcesFor, EMPTY_SOURCES, NO_FILTERS } from "../src/modules/report/sheet/sheetSources";

describe("nguồn số liệu khai sẵn theo mẫu", () => {
  it("báo cáo Khai thác: 9 cột (đất SX, đất CN đuôi CN, than SX) × 3 đơn vị, bỏ trống cột tự nhập", () => {
    const c = defaultSourcesFor("KSX-BC-KHAI-THAC");
    expect(c.items).toHaveLength(9);
    const cols = c.items.map((s) => s.col);
    expect(cols).toEqual([2, 3, 4, 7, 8, 9, 26, 27, 28]);
    expect(cols).not.toContain(10); // KT3-cn-PCMB gõ tay
    expect(cols).not.toContain(12); // ĐCN-H6-CKCĐ gõ tay
    const cn = c.items.find((s) => s.col === 7)!;
    expect(cn.filters).toMatchObject({ products: ["Dat_CN"], cargoSuffix: "CN", excavatorUnits: ["CTKT1"] });
  });

  it("vận chuyển nội bộ: PXVT hiện trong file: 8 cột (đất SX / đất CN / than SX / than CN × m3|tấn, Tkm), PXVT3 chỉ đất (than ẩn trong file), PXVT7 ẩn cả khối; không đụng cột cung độ|tấn, Tkm), không đụng cột cung độ", () => {
    const c = defaultSourcesFor("KSX-VAN-CHUYEN-NOI-BO");
    expect(c.items).toHaveLength(4 * 8 + 4);
    expect(c.items.some((s) => s.filters.units[0] === "PXVT7")).toBe(false);
    expect(new Set(c.items.map((s) => s.col)).size).toBe(c.items.length); // không cột nào bị gán hai lần
    const pxvt1 = c.items.filter((s) => s.filters.units[0] === "PXVT1").map((s) => `${s.col}:${s.measure}`);
    expect(pxvt1).toEqual(["2:totalM3", "4:totalTkm", "14:totalM3", "16:totalTkm", "23:totalTon", "24:totalTkm", "26:totalTon", "27:totalTkm"]);
  });

  it("theo dõi xúc đất PA: mỗi máy xúc một cột, chỉ vỉa có chữ .PA", () => {
    const c = defaultSourcesFor("KSX-P-A");
    expect(c.items.map((s) => s.col)).toEqual([2, 3, 4, 6, 7, 8, 9, 10, 11]); // đúng các cột máy xúc của biểu, bỏ cột TỔNG
    for (const s of c.items) {
      expect(s.filters.loadingContains).toBe(".PA");
      expect(s.filters.classes).toEqual(["Đất"]);
      expect(s.filters.excavators).toHaveLength(2); // "P19" và "P19." (mã trong dữ liệu có hoặc không dấu chấm)
    }
  });

  it("theo dõi xúc bùn moong CN: vỉa .PA.BUN, mã hàng đuôi CN", () => {
    const c = defaultSourcesFor("KSX-BUN-MOONG-CN");
    expect(c.items.map((s) => s.col)).toEqual([2, 3, 5, 6, 7, 8, 9]);
    for (const s of c.items) expect(s.filters).toMatchObject({ loadingContains: ".PA.BUN", cargoSuffix: "CN" });
  });

  it("mẫu khác không có nguồn khai sẵn; cấu hình đã lưu đọc lại đủ trường mới", () => {
    expect(defaultSourcesFor("NLTH-THNL-NGTHU")).toBe(EMPTY_SOURCES); // QTNL-VTn, Chênh lệch TĐ, HS ngày mưa nay đã có nguồn khai sẵn
    const back = cleanSources(JSON.parse(JSON.stringify(defaultSourcesFor("KSX-P-A"))));
    expect(back.items[0].filters.loadingContains).toBe(".PA");
    const old = cleanSources({ dayCol: 1, items: [{ id: "a", col: 2, measure: "totalM3", filters: { units: ["X"] } }] });
    expect(old.items[0].filters).toEqual({ ...NO_FILTERS, units: ["X"] });
  });
});
