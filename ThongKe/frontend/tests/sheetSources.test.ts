import { describe, expect, it } from "vitest";
import type { SheetModel } from "@/modules/report/sheet/sheetModel";
import { boundCells, cleanSources, dayRows, headerLabel, MEASURES, NO_FILTERS, NO_GLOBAL } from "@/modules/report/sheet/sheetSources";

// bảng 3 cột: tiêu đề 2 hàng (1-2, dataStart = 3), cột A là ngày (1 gõ sẵn, các ngày sau = hàng trên + 1), 5 hàng ngày + 1 hàng "TỔNG"
const model: SheetModel = {
  rows: 8, cols: 3, dataStart: 3, widths: [8, 12, 12], heights: {}, hiddenCols: [], hiddenRows: [], merges: [[1, 2, 1, 3]], styles: [],
  cells: [
    [1, 1, 0, "t", "NGÀY"], [1, 2, 0, "t", "PXVT-1"], [2, 2, 0, "t", "m3"], [2, 3, 0, "t", "Tkm"],
    [3, 1, 0, "n", 1], [4, 1, 0, "f", "A3+1"], [5, 1, 0, "f", "A4+1"], [6, 1, 0, "f", "A5+1"], [7, 1, 0, "f", "A6+1"], [8, 1, 0, "t", "TỔNG"],
  ],
};

describe("nguồn số liệu tự động của báo cáo bảng tính", () => {
  it("hàng ngày = hàng có số nguyên 1..số ngày ở cột ngày; hàng chữ (TỔNG) và ngày vượt tháng bị bỏ", () => {
    expect([...dayRows(model, 1, 2026, 9).entries()]).toEqual([[3, 1], [4, 2], [5, 3], [6, 4], [7, 5]]);
    const short: SheetModel = { ...model, cells: model.cells.map((c) => (c[0] === 3 && c[1] === 1 ? ([3, 1, 0, "n", 30] as (typeof c)) : c)) };
    // tháng 2/2026 có 28 ngày: 30 và các ngày sau bị bỏ
    expect([...dayRows(short, 1, 2026, 2).keys()]).toEqual([]);
  });

  it("điền số theo ngày vào đúng cột; ngày không có số liệu để trống", () => {
    const config = { dayCol: 1, global: NO_GLOBAL, items: [{ id: "a", col: 2, measure: "totalM3" as const, filters: NO_FILTERS }, { id: "b", col: 3, measure: "totalTkm" as const, filters: NO_FILTERS }] };
    const out = boundCells(model, config, { a: { "1": 100.5, "3": 40 }, b: { "1": 900 } }, 2026, 9);
    expect(out).toEqual({ "3,2": 100.5, "5,2": 40, "3,3": 900 });
  });

  it("nguồn chưa có trong kết quả máy chủ thì bỏ qua", () => {
    expect(boundCells(model, { dayCol: 1, global: NO_GLOBAL, items: [{ id: "x", col: 2, measure: "trips", filters: NO_FILTERS }] }, {}, 2026, 9)).toEqual({});
  });

  it("tên cột lấy từ các hàng tiêu đề, kể cả ô gộp", () => {
    expect(headerLabel(model, 2)).toBe("PXVT-1 › m3");
    expect(headerLabel(model, 3)).toBe("PXVT-1 › Tkm");
    expect(headerLabel(model, 1)).toBe("NGÀY");
  });

  it("đọc lại cấu hình hỏng không ném lỗi, bỏ mục sai, giữ mục đúng", () => {
    expect(cleanSources(null)).toEqual({ dayCol: 1, items: [], global: NO_GLOBAL });
    const c = cleanSources({ dayCol: 2, items: [{ id: "a", col: 3, measure: "trips", filters: { units: ["VT1", 5], loadingIds: [1, "x"] } }, { id: "b", col: 2, measure: "linhTinh" }, 7, null] });
    expect(c.dayCol).toBe(2);
    expect(c.items).toHaveLength(1);
    expect(c.items[0].filters).toEqual({ ...NO_FILTERS, units: ["VT1"], loadingIds: [1] });
    expect(MEASURES.map((m) => m.key)).toContain(c.items[0].measure);
  });
});
