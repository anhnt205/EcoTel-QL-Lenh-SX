import { describe, expect, it } from "vitest";
import { defaultSourcesFor, resolveCatalogFilters } from "../src/modules/report/sheet/sheetSources";
import { cleanPick, defaultPick, DYN_SPECS, dynFilters, paRequest, resolveDynPick } from "../src/modules/report/sheet/paDynamic";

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

});

describe("bùn moong tự sinh cột theo máy (2026-12-23): Nhóm vỉa đuôi BUN + chủng loại có chữ CN chọn sẵn, Đơn vị Khai thác 1, 3", () => {
  const spec = DYN_SPECS["KSX-BUN-MOONG-CN"];
  it("chọn sẵn theo mẫu, gửi máy chủ đúng lọc; bỏ hết = tất cả", () => {
    const d = defaultPick(spec);
    expect(spec.units).toEqual(["CTKT1", "CTKT2", "CTKT3"]);
    expect(d.units).toBeUndefined(); // chưa chọn = đơn vị có số trong tháng
    expect(paRequest(spec, d)[0].filters).toMatchObject({ loadingSuffix: ".BUN", cargoContains: "CN" }); // danh mục chưa tải: lọc chữ
    const p = resolveDynPick(spec, d, cat);
    expect([p.loadingIds, p.cargoIds]).toEqual([[10, 12], [1, 4]]);
    expect(resolveDynPick(spec, p, cat)).toBe(p);
    const f = dynFilters(spec, p);
    expect(f).toMatchObject({ loadingIds: [10, 12], cargoIds: [1, 4] });
    expect([f.loadingSuffix, f.cargoContains]).toEqual([undefined, undefined]);
    expect(dynFilters(spec, { ...p, loadingIds: [] }).loadingIds).toEqual([]); // người dùng bỏ hết vỉa = tất cả vỉa
    expect(resolveDynPick(spec, d, { loadingPoints: [{ id: 1, code: "X" }] }).loadingIds).toBeUndefined(); // không khớp: giữ lọc chữ
    expect(cleanPick(JSON.parse(JSON.stringify(p)))).toEqual(p);
  });
  it("PA không có ô Nhóm vỉa / Chủng loại", () => {
    const pa = DYN_SPECS["KSX-P-A"];
    expect(resolveDynPick(pa, defaultPick(pa), cat)).toEqual({});
    expect(paRequest()[0].filters).toMatchObject({ loadingSuffix: ".PA" });
  });
});
