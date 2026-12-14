import { describe, expect, it } from "vitest";
import { buildPivot, cleanPivot, fetchMeasures, DEFAULT_PIVOT, TRUNCATED, type PivotFields, type PivotLine } from "@/modules/report/conveyor/dynamicLogic";

const FIELDS: PivotFields = {
  dims: [{ id: "excavator", label: "Máy xúc" }, { id: "cargoType", label: "Chủng loại hàng" }],
  measures: [{ id: "tripCount", label: "Số chuyến", scale: 0 }, { id: "totalM3", label: "Tổng m3", scale: 3 }],
};
const L = (a: string, b: string, trips: number, m3: number): PivotLine => ({ keys: [a, b], values: [trips, m3] });
const CFG = { rows: ["excavator", "cargoType"], filters: { cargoType: ["Than", "Đất"] }, measures: ["tripCount", "totalM3"] };

describe("buildPivot", () => {
  const lines = [L("M1", "Đất", 2, 20), L("M1", "Than", 3, 30), L("M2", "Đất", 1, 5)];

  it("hiện giá trị nhóm ở dòng đầu, dòng Tổng sau mỗi nhóm và Tổng cộng cuối bảng", () => {
    const t = buildPivot(lines, CFG, FIELDS);
    expect(t.heads).toEqual(["Máy xúc", "Chủng loại hàng"]);
    expect(t.rows.map((r) => [r.kind, ...r.cells])).toEqual([
      ["leaf", "M1", "Đất"], ["leaf", "", "Than"], ["subtotal", "Tổng M1", ""],
      ["leaf", "M2", "Đất"], ["subtotal", "Tổng M2", ""],
      ["grand", "Tổng cộng", ""],
    ]);
    expect(t.rows[2].values).toEqual([5, 50]);
    expect(t.rows[5].values).toEqual([6, 55]);
  });

  it("một cấp hàng: không có dòng Tổng con, vẫn có Tổng cộng", () => {
    const t = buildPivot([{ keys: ["Đất"], values: [2, 20] }, { keys: ["Than"], values: [3, 30] }], { ...CFG, rows: ["cargoType"] }, FIELDS);
    expect(t.rows.map((r) => r.kind)).toEqual(["leaf", "leaf", "grand"]);
    expect(t.rows[2].values).toEqual([5, 50]);
  });

  it("không chọn trường hàng: một dòng Tổng cộng; không có dữ liệu thì bảng trống", () => {
    const t = buildPivot([{ keys: [], values: [6, 55] }], { ...CFG, rows: [] }, FIELDS);
    expect(t.rows).toHaveLength(1);
    expect(t.rows[0].values).toEqual([6, 55]);
    expect(buildPivot([], CFG, FIELDS).rows).toEqual([]);
  });

  it("giá trị trống hiện (trống), số dạng chuỗi từ máy chủ được đổi sang số, ô null không làm hỏng tổng", () => {
    const t = buildPivot([{ keys: ["", "Đất"], values: ["2", null] }, { keys: ["", "Than"], values: ["3", 4] }], CFG, FIELDS);
    expect(t.rows[0].cells[0]).toBe("(trống)");
    expect(t.rows.at(-1)!.values).toEqual([5, 4]);
  });

  it("ghi các bộ lọc đang bật và nhận biết bảng bị cắt bớt", () => {
    const t = buildPivot([...lines, { keys: [TRUNCATED], values: [] }], CFG, FIELDS);
    expect(t.filterLines).toEqual(["Chủng loại hàng: Than, Đất"]);
    expect(buildPivot(lines, { ...CFG, filters: { cargoType: [], excavator: ["M1"] } }, FIELDS).filterLines).toEqual(["Chủng loại hàng: Tất cả", "Máy xúc: M1"]);
    expect(t.truncated).toBe(true);
    expect(t.rows.at(-1)!.values).toEqual([6, 55]);
  });
});

describe("cleanPivot", () => {
  it("thiết kế hỏng hoặc của báo cáo cũ (dạng bảng chỉ tiêu) thì dùng mặc định", () => {
    expect(cleanPivot(undefined)).toBe(DEFAULT_PIVOT);
    expect(cleanPivot({ cols: [], groups: [], rows: [{ id: "r1" }] })).toBe(DEFAULT_PIVOT);
  });
  it("bỏ trùng lặp, giữ thứ tự", () => {
    expect(cleanPivot({ rows: ["a", "b", "a"], filters: { x: ["1"], y: "bad" }, measures: ["m", "m"] })).toEqual({ rows: ["a", "b"], filters: { x: ["1"] }, measures: ["m"] });
  });
});

describe("fillDynamicSheet", () => {
  it("ghi tiêu đề, bộ lọc, đầu cột, dòng Tổng đậm và số theo thứ tự cột", async () => {
    const [{ default: Excel }, { fillDynamicSheet }, { defaultDynamicDoc }] = await Promise.all([
      import("exceljs"), import("@/modules/report/conveyor/dynamicExcel"), import("@/modules/report/conveyor/dynamicLogic"),
    ]);
    const table = buildPivot([L("M1", "Đất", 2, 20), L("M1", "Than", 3, 30)], CFG, FIELDS);
    const wb = new Excel.Workbook();
    const ws = fillDynamicSheet(wb, table, defaultDynamicDoc(2026, 12), 12);
    const text = (a: string) => ws.getCell(a).value;
    expect(text("A1")).toBe("BÁO CÁO");
    expect(text("A3")).toBe("Chủng loại hàng: Than, Đất");
    expect(text("A5")).toBe("Máy xúc");
    expect(text("C5")).toBe("Số chuyến");
    expect([text("A6"), text("B6"), text("C6"), text("D6")]).toEqual(["M1", "Đất", 2, 20]);
    expect([text("A8"), text("C8")]).toEqual(["Tổng M1", 5]);
    expect(ws.getCell("A8").font?.bold).toBe(true);
    expect(text("C9")).toBe(5);
  });
});

describe("cột tỉ số CĐBQ", () => {
  const cfg = { rows: ["cargoType"], filters: {}, measures: ["avgDistance"] };
  it("xin thêm Tkm và tấn để tính, không hiện hai cột phụ", () => {
    expect(fetchMeasures(cfg)).toEqual(["avgDistance", "totalTkm", "totalTon"]);
    expect(fetchMeasures({ ...cfg, measures: ["totalTon", "avgDistance"] })).toEqual(["totalTon", "avgDistance", "totalTkm"]);
  });
  it("dòng tổng = tổng Tkm ÷ tổng tấn (không cộng các CĐBQ con)", () => {
    // [CĐBQ máy chủ, Tkm, tấn]
    const t = buildPivot([{ keys: ["Đất"], values: [5, 100, 20] }, { keys: ["Than"], values: [2, 20, 10] }], cfg, null);
    expect(t.measures.length).toBe(1);
    const grand = t.rows[t.rows.length - 1];
    expect(grand.values).toHaveLength(1);
    expect(grand.values[0]).toBeCloseTo(4, 6); // 120 ÷ 30, không phải 5 + 2
    expect(t.rows[0].values[0]).toBeCloseTo(5, 6);
  });
  it("tấn = 0 thì để trống", () => {
    const t = buildPivot([{ keys: ["Đất"], values: [null, 0, 0] }], cfg, null);
    expect(t.rows[0].values[0]).toBeNull();
  });
});
