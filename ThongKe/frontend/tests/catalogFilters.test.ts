import { describe, expect, it } from "vitest";
import { defaultSourcesFor, resolveCatalogFilters } from "../src/modules/report/sheet/sheetSources";

// 2026-12-23: mẫu cố định cột, bộ lọc chọn sẵn theo dữ liệu chủ dự án đưa — người dùng bỏ bớt / lọc thêm trong ô danh sách
const cat = {
  cargoTypes: [{ id: 1, code: "Nomin.CN" }, { id: 2, code: "ĐĐLT.VIA" }, { id: 3, code: "Nomin." }, { id: 4, code: "B.TRON.CN.PA" }],
  unloadingPoints: [{ id: 59, code: "Băng tải." }, { id: 60, code: "BangNau." }, { id: 73, code: "Khe Chàm." }, { id: 462, code: "Băng tải đá" }],
  loadingPoints: [{ id: 10, code: "10.ĐCS.PA.BUN" }, { id: 11, code: "10.ĐCS.PA" }, { id: 12, code: "12.bun" }],
};

describe("bộ lọc mặc định theo mã → chọn sẵn trong danh mục", () => {
  it("vận chuyển nội bộ: băng tải / bãi thải theo nơi dỡ tải, SPNT theo loại hàng ĐĐLT.VIA", () => {
    const out = resolveCatalogFilters(defaultSourcesFor("KSX-VAN-CHUYEN-NOI-BO"), cat);
    const f = (id: string) => out.items.find((s) => s.id === id)!.filters;
    expect(f("vc-PXVT1-bt-m3")).toMatchObject({ unloadingIds: [59], products: ["Dat_SX"], units: ["PXVT1"] });
    expect(f("vc-PXVT1-bt-m3").unloadingCodes).toBeUndefined();
    expect(f("vc-PXVT1-bth-tkm").unloadingIds).toEqual([60, 73]);
    expect(f("vc-PXVT1-spnt-m3")).toMatchObject({ cargoIds: [2], cargoCodes: [] });
    expect(resolveCatalogFilters(out, cat)).toBe(out); // đã chọn thì không đổi nữa
  });

  it("bùn moong: nhóm vỉa đuôi BUN, chủng loại có chữ CN, đơn vị Khai thác 1 + 3", () => {
    const out = resolveCatalogFilters(defaultSourcesFor("KSX-BUN-MOONG-CN"), cat);
    for (const s of out.items) {
      expect(s.filters).toMatchObject({ loadingIds: [10, 12], cargoIds: [1, 4], excavatorUnits: ["CTKT1", "CTKT3"] });
      expect(s.filters.loadingSuffix).toBeUndefined();
    }
  });

  it("danh mục chưa tải / không khớp: giữ bộ lọc chữ, không bao giờ thành Tất cả", () => {
    const d = defaultSourcesFor("KSX-BUN-MOONG-CN");
    expect(resolveCatalogFilters(d, {})).toBe(d);
    const none = resolveCatalogFilters(d, { loadingPoints: [{ id: 1, code: "X" }] });
    expect(none.items[0].filters.loadingSuffix).toBe(".BUN");
  });
});
