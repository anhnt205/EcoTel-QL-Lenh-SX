import { describe, expect, it } from "vitest";
import { buildSangTuyenPivot, flatSangTuyenRows } from "@/modules/dataentry/quickproduction/sangTuyenPivot";
import type { QuickProductionRow } from "@/modules/dataentry/quickproduction/quickProduction";

const r = (excavator: string, shift: string, cargoType: string, fromPoint: string, toPoint: string, tonQa: number): QuickProductionRow => ({
  date: "2026-12-07", excavator, shift, cargoType, fromPoint, toPoint, tonQa,
});

describe("buildSangTuyenPivot — PivotTable Sàng tuyển (ảnh mẫu 2026-12-19)", () => {
  // trích từ ảnh: V12 ca 1 (1.303,050 + 513,555 = 1.816,605), V12 ca 2 …, V11 ca 1
  const rows = [
    r("V12", "1", "Nguyên khai nhập kho", "ĐB Sàng 2B", "Tuyến KC", 1303.05),
    r("V12", "1", "Nguyên khai nhập kho", "ĐB Sàng 2B", "Bãi 33 MT", 513.555),
    r("V12", "2", "Nguyên khai nhập kho", "ĐB Sàng 2B", "Bãi 33 MT", 390.915),
    r("V11", "1", "ĐĐLT.Baichua", "Bãi 47 Sàng 1", "Máng Sàng 1", 1241.152),
  ];
  const { lines, grand } = buildSangTuyenPivot(rows);

  it("tổng cộng = cộng mọi dòng", () => {
    expect(grand).toBeCloseTo(1303.05 + 513.555 + 390.915 + 1241.152, 6);
    expect(lines.at(-1)).toMatchObject({ kind: "total", label: "Tổng cộng" });
  });

  it("mỗi ca có dòng '<ca> Total', mỗi máy xúc kết thúc bằng một dải vàng", () => {
    const subs = lines.filter((l) => l.kind === "sub");
    expect(subs.map((s) => ("label" in s ? s.label : ""))).toEqual(["1 Total", "1 Total", "2 Total"]); // V11, V12 ca1, V12 ca2
    expect(subs[1]).toMatchObject({ value: expect.closeTo(1816.605, 6) });
    expect(lines.filter((l) => l.kind === "band")).toHaveLength(2);
  });

  it("ô lặp gộp bằng rowspan: máy xúc trải qua cả dòng Total, Vị trí xuất gộp 2 dòng", () => {
    const v12first = lines.find((l) => l.kind === "leaf" && l.excavator?.text === "V12");
    expect(v12first).toMatchObject({ excavator: { span: 5 }, shift: { span: 2 }, cargo: { span: 2 }, from: { span: 2 } });
  });

  it("file Excel phẳng điền đủ cột, không có dải vàng", () => {
    const flat = flatSangTuyenRows(lines);
    expect(flat).toHaveLength(lines.length - 2);
    expect(flat[2]).toEqual(["V12", "1", "Nguyên khai nhập kho", "ĐB Sàng 2B", "Bãi 33 MT", 513.555]); // Vị trí nhập sắp A→Z như PivotTable
  });
});
