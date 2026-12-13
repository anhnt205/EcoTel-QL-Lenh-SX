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

import { colConds, condsMatch } from "@/modules/report/conveyor/chiTieuLogic";
describe("cột có bộ lọc riêng (báo cáo động)", () => {
  it("mỗi cột tự lọc, một chuyến vào được nhiều cột, cột rỗng lấy hết", () => {
    const base = mergeLayout(DEFAULT_LAYOUT);
    const layout: Layout = {
      ...base,
      groups: [{ id: "g1", label: "Số liệu", by: "exc", other: false, cols: [
        { id: "a", label: "Cả tháng", match: "", conds: [] },
        { id: "b", label: "Bê tông", match: "", conds: [{ by: "cargo", values: ["B.TRON"] }] },
        { id: "c", label: "KT3 + bê tông", match: "", conds: [{ by: "exc", values: ["CTKT3"] }, { by: "cargo", values: ["B.TRON"] }] },
      ] }],
      rows: [{ id: "x", tt: "1", label: "Đất", unit: "M3", level: 1, kind: "data", group: "g1", measure: "m3", rule: { products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] } }],
    };
    const s = buildChiTieuSheet([r({}), r({ cargo: "KHAC" }), r({ excavatorUnit: "CTKT1" })], undefined, layout);
    const l = s.lines.find((x) => x.id === "x")!;
    expect(l.values["g1:a"]).toBe(300);
    expect(l.values["g1:b"]).toBe(200);
    expect(l.values["g1:c"]).toBe(100);
  });
  it("cột cũ hiện bộ lọc đổi từ 'chia theo' + mã đã chọn", () => {
    const g = { id: "g", label: "Bốc xúc", by: "exc" as const, other: true, cols: [] };
    expect(colConds(g, { id: "c", label: "CTKT1", match: "" })).toEqual([{ by: "exc", values: ["CTKT1"] }]);
    expect(colConds(g, { id: "c", label: "Gộp", match: "CTKT1, CTKT2" })[0].values).toEqual(["CTKT1", "CTKT2"]);
    expect(condsMatch([{ by: "exc", values: [] }], r({}))).toBe(true);
  });
});

describe("báo cáo động: số đo theo cột (số chuyến, cung độ…)", () => {
  it("cột chọn số đo riêng, đè lên số đo của dòng; cung độ = Tkm ÷ tấn", () => {
    const base = mergeLayout(DEFAULT_LAYOUT);
    const layout: Layout = {
      ...base,
      groups: [{ id: "g1", label: "Số liệu", by: "exc", other: false, cols: [
        { id: "m", label: "m³", match: "", conds: [], measure: "m3" },
        { id: "t", label: "Chuyến", match: "", conds: [], measure: "trips" },
        { id: "k", label: "Cung độ", match: "", conds: [], measure: "km" },
        { id: "d", label: "Theo dòng", match: "", conds: [] },
      ] }],
      rows: [{ id: "x", tt: "1", label: "Đất", unit: "M3", level: 1, kind: "data", group: "g1", measure: "ton", rule: { products: [], pa: "any", unload: "any", unloadings: [], cargos: [], areas: [] } }],
    };
    const s = buildChiTieuSheet([r({ trips: 3, totalM3: 10, totalTon: 20, totalTkm: 100 }), r({ trips: 2, totalM3: 5, totalTon: 10, totalTkm: 50 })], undefined, layout);
    const l = s.lines.find((x) => x.id === "x")!;
    expect(l.values["g1:m"]).toBe(15);
    expect(l.values["g1:t"]).toBe(5);
    expect(l.values["g1:k"]).toBeCloseTo(5, 6);
    expect(l.values["g1:d"]).toBe(30); // theo số đo của dòng (tấn)
    expect(mergeLayout(layout).groups[0].cols[1].measure).toBe("trips");
  });
});
