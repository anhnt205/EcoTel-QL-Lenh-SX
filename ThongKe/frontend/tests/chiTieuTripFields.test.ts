import { describe, expect, it } from "vitest";
import { buildChiTieuSheet, cleanRule, DEFAULT_LAYOUT, describeRule, fold, matchesRule, mergeLayout, tripDims, type Layout, type TargetRow } from "@/modules/report/conveyor/chiTieuLogic";

const r = (o: Partial<TargetRow>): TargetRow => ({
  excavatorUnit: "CTKT3", vehicleUnit: "PXVT1", acceptanceProduct: "Dat_SX", loadingPoint: "10.ĐCS", unloadingPoint: "Băng tải", area: "CS", cargo: "B.TRON",
  trips: 1, totalM3: 100, totalTon: 0, totalTkm: 0, ...o,
});

describe("báo cáo động: lọc theo danh mục / trường của bảng Báo chuyến", () => {
  it("điều kiện tự chọn của dòng: chủng loại hàng và ngày mưa", () => {
    const rule = cleanRule({ products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [], conds: [{ by: "cargo", values: ["B.TRON"] }, { by: "rainy", values: ["Có"] }] });
    expect(rule.conds).toHaveLength(2);
    expect(matchesRule(r({ extra: { rainy: "Có" } }), rule)).toBe(true);
    expect(matchesRule(r({ extra: { rainy: "Không" } }), rule)).toBe(false);
    expect(matchesRule(r({ cargo: "KHAC", extra: { rainy: "Có" } }), rule)).toBe(false);
    expect(describeRule(rule)).toContain("Chủng loại hàng: B.TRON");
    expect(describeRule(rule)).toContain("Ngày mưa: Có");
  });
  it("điều kiện lạ / hỏng bị bỏ, giá trị trống = không lọc", () => {
    const rule = cleanRule({ conds: [{ by: "khong-co", values: ["x"] }, { by: "shift", values: [] }, null] });
    expect(rule.conds).toEqual([{ by: "shift", values: [] }]);
    expect(matchesRule(r({}), rule)).toBe(true);
  });
  it("cột chia theo trường của chuyến (Ca) và báo máy chủ cần gộp thêm trường nào", () => {
    const base = mergeLayout(DEFAULT_LAYOUT);
    const layout: Layout = {
      ...base,
      groups: [{ id: "g1", label: "Theo ca", by: "shift", other: true, cols: [{ id: "c1", label: "Ca 1", match: "1" }, { id: "c2", label: "Ca 2", match: "2" }] }],
      rows: [{ id: "x", tt: "1", label: "Đất", unit: "M3", level: 1, kind: "data", group: "g1", measure: "m3", rule: { products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [], conds: [{ by: "vehicle", values: ["14C-1"] }] } }],
    };
    expect(tripDims(layout)).toEqual(["shift", "vehicle"]);
    expect(tripDims(DEFAULT_LAYOUT)).toEqual([]);
    const s = buildChiTieuSheet([r({ extra: { shift: "1", vehicle: "14C-1" } }), r({ extra: { shift: "2", vehicle: "14C-1" } }), r({ extra: { shift: "2", vehicle: "14C-9" } })], undefined, layout);
    const l = s.lines.find((x) => x.id === "x")!;
    expect(l.values[`g1:c-${fold("c1")}`] ?? l.values["g1:c1"]).toBeDefined();
    expect(l.total).toBe(200); // chỉ xe 14C-1, hai ca
    expect(s.options.trip.shift).toEqual(["1", "2"]);
  });
});

import { ruleConds } from "@/modules/report/conveyor/chiTieuLogic";
describe("bộ lọc của dòng hiện chung một danh sách", () => {
  it("bộ lọc cũ đổi thành điều kiện, giữ nguyên nghĩa", () => {
    const rule = cleanRule({ products: ["Dat_SX"], cargos: ["B.TRON"], conds: [{ by: "exc", values: ["CTKT3"] }] });
    const conds = ruleConds(rule);
    expect(conds.map((c) => c.by)).toEqual(["product", "cargo", "exc"]);
    const moved = { ...rule, products: [], cargos: [], conds };
    for (const row of [r({}), r({ cargo: "KHAC" }), r({ acceptanceProduct: "Than_SX" }), r({ excavatorUnit: "CTKT1" })]) expect(matchesRule(row, moved)).toBe(matchesRule(row, rule));
  });
});
