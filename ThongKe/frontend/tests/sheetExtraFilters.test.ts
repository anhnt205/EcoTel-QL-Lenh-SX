import { describe, expect, it } from "vitest";
import { cleanSources, defaultSourcesFor, effectiveFilters, NO_GLOBAL } from "../src/modules/report/sheet/sheetSources";

describe("Lọc thêm theo trường khác (như báo cáo động) cho báo cáo bảng tính", () => {
  const cfg = defaultSourcesFor("NTNL-CTR-KT1");
  const src = cfg.items.find((s) => s.row === 14 && s.measure === "fuelExcavator")!; // P9 — TỔNG SL từ 2026-12-24 là công thức, dùng cột NLTH

  it("không chọn gì = giữ nguyên bộ lọc riêng của cột", () => {
    expect(effectiveFilters(cfg, src).excavators).toEqual(src.filters.excavators);
  });

  it("trường lọc thêm giao với bộ lọc riêng; trường riêng trống thì lấy theo lọc thêm", () => {
    const g = { ...cfg, global: { ...NO_GLOBAL, extra: { excavators: ["P9."], units: ["PXVT1"], classes: ["Đất"] } } };
    const f = effectiveFilters(g, src);
    expect(f.excavators).toEqual(["P9."]); // riêng [P9, P9.] ∩ chung [P9.]
    expect(f.units).toEqual(["PXVT1"]); // riêng trống → theo chung
    expect(effectiveFilters({ ...g, global: { ...NO_GLOBAL, extra: { excavators: ["P10."] } } }, src).excavators).toEqual(["\u0000"]); // giao rỗng = không khớp gì
  });

  it("lưu / đọc lại cấu hình giữ trường lọc thêm (kể cả trường mới thêm chưa chọn giá trị)", () => {
    const back = cleanSources(JSON.parse(JSON.stringify({ ...cfg, global: { ...NO_GLOBAL, extra: { products: ["Dat_SX"], excavators: [] } } })));
    expect(back.global.extra).toEqual({ products: ["Dat_SX"], excavators: [] });
    expect(cleanSources({}).global.extra).toBeUndefined();
  });
});
