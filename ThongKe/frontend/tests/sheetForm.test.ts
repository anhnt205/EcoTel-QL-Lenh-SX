import { describe, expect, it } from "vitest";
import { textFields } from "@/modules/report/sheet/SheetForm";
import { strayCols, tableBox, tableRegion, type SheetModel } from "@/modules/report/sheet/sheetModel";
import { effectiveFilters, NO_FILTERS, NO_GLOBAL, type SheetSource } from "@/modules/report/sheet/sheetSources";

// 6 hàng: 1-2 đầu trang (chữ), 3-5 bảng có viền (3 cột), 6 cuối trang (chữ)
const model: SheetModel = {
  rows: 6, cols: 3, dataStart: 4, widths: [10, 10, 10], heights: {}, hiddenCols: [], hiddenRows: [], merges: [],
  styles: [{}, { bd: 15 }],
  cells: [
    [1, 1, 0, "t", "CÔNG TY"], [1, 3, 0, "t", "THÁNG 9 NĂM 2025"], [2, 1, 0, "t", "BIỂU"],
    [3, 1, 2, "t", "A"], [3, 2, 2, "t", "B"], [3, 3, 2, "t", "C"],
    [4, 1, 2], [4, 2, 2], [4, 3, 2], [5, 1, 2], [5, 2, 2], [5, 3, 2],
    [6, 2, 0, "t", "NGƯỜI LẬP"],
  ],
};

describe("khung nhập đầu trang / cuối trang của báo cáo bảng tính", () => {
  it("nhận ra thân bảng theo các hàng có viền", () => {
    expect(tableRegion(model)).toEqual({ top: 3, bottom: 5 });
    expect(tableRegion({ ...model, styles: [{}] })).toBeNull();
  });
  it("liệt kê chữ đầu trang và cuối trang, áp tháng/năm đang chọn, có sửa đè thì lấy bản sửa", () => {
    const f = textFields(model, {}, 2026, 12);
    expect(f.head.map((x) => [x.r, x.c, x.text])).toEqual([[1, 1, "CÔNG TY"], [1, 3, "THÁNG 12 NĂM 2026"], [2, 1, "BIỂU"]]);
    expect(f.head.map((x) => x.label)).toEqual(["Công ty", "Thời gian", "Dòng 2"]); // nhãn dễ hiểu như Báo cáo động; dòng lạ giữ "Dòng N"
    expect(f.foot.map((x) => x.text)).toEqual(["NGƯỜI LẬP"]);
    expect(textFields(model, { "6,2": "Nguyễn Văn A" }, 2026, 12).foot[0].text).toBe("Nguyễn Văn A");
  });
  it("bộ lọc chung kết hợp với bộ lọc riêng của cột: trống = không lọc; giao rỗng = không khớp", () => {
    const s: SheetSource = { id: "a", col: 2, measure: "trips", filters: { ...NO_FILTERS, areaIds: [1, 2] } };
    const cfg = (g: Partial<typeof NO_GLOBAL>) => ({ dayCol: 1, items: [s], global: { ...NO_GLOBAL, ...g } });
    expect(effectiveFilters(cfg({}), s).areaIds).toEqual([1, 2]);
    expect(effectiveFilters(cfg({ areaIds: [2, 3] }), s).areaIds).toEqual([2]);
    expect(effectiveFilters(cfg({ areaIds: [9] }), s).areaIds).toEqual([-1]);
    expect(effectiveFilters(cfg({ cargoIds: [5] }), s).cargoIds).toEqual([5]);
  });
});

describe("biểu báo cáo — khung bảng, cột tính thừa", () => {
  // bảng 3 hàng × cột 1–3 có kẻ khung; cột 4 chỉ có số / công thức, không kẻ (cột phụ); cột 5 chỉ có chữ ở đầu trang (tên người ký)
  const model: SheetModel = {
    rows: 6, cols: 5, dataStart: 3, widths: [], heights: {}, hiddenCols: [], hiddenRows: [], merges: [],
    styles: [{ bd: 15 }, {}],
    cells: [
      [3, 1, 1, "t", "a"], [3, 2, 1, "t", "b"], [3, 3, 1, "t", "c"], [3, 4, 2, "f", "A3+B3"],
      [4, 1, 1], [4, 2, 1], [4, 3, 1], [4, 4, 2, "n", 5],
      [5, 1, 1], [5, 2, 1], [5, 3, 1],
      [1, 5, 2, "t", "Quản đốc"],
    ],
  };
  it("khung bảng = các hàng thân bảng × các cột có kẻ khung", () => {
    expect(tableBox(model)).toEqual({ top: 3, bottom: 5, left: 1, right: 3 });
  });
  it("cột tính thừa: ngoài khung mà có số / công thức; cột chỉ có chữ đầu trang thì giữ", () => {
    expect(strayCols(model)).toEqual([4]);
    expect(strayCols({ ...model, styles: [{}] })).toEqual([]);
  });
});

describe("dòng chú thích đầu trang không thuộc khung bảng", () => {
  // hàng 2 "ĐƠN VỊ: …" chỉ 1 ô chữ nhưng file gốc kẻ viền cả hàng; hàng 3-5 là bảng thật
  const bd = { bd: 15 };
  const m: SheetModel = {
    rows: 5, cols: 3, dataStart: 4, widths: [10, 10, 10], heights: {}, hiddenCols: [], hiddenRows: [], merges: [],
    styles: [{}, bd],
    cells: [
      [2, 1, 2, "t", "ĐƠN VỊ: PHÒNG ĐKSX"], [2, 2, 2], [2, 3, 2],
      [3, 1, 2, "t", "A"], [3, 2, 2, "t", "B"], [3, 3, 2, "t", "C"],
      [4, 1, 2, "n", 1], [4, 2, 2], [4, 3, 2],
      [5, 1, 2, "n", 2], [5, 2, 2], [5, 3, 2],
    ],
  };
  it("khung bảng bắt đầu từ hàng tiêu đề, không phải hàng chú thích", () => {
    expect(tableRegion(m)).toEqual({ top: 3, bottom: 5 });
    // chú thích căn giữa nhưng bắt đầu "ĐƠN VỊ" (file KSX) cũng là chú thích
    const centered: SheetModel = { ...m, styles: [{}, { bd: 15, h: "center" }] };
    expect(tableRegion(centered)).toEqual({ top: 3, bottom: 5 });
    const title: SheetModel = { ...m, cells: m.cells.map((x) => (x[0] === 2 && x[1] === 1 ? ([2, 1, 2, "t", "BẢNG KÊ"] as typeof x) : x)), styles: [{}, { bd: 15, h: "center" }] };
    expect(tableRegion(title)).toEqual({ top: 2, bottom: 5 }); // tiêu đề giữa bảng giữ nguyên
    expect(tableBox(m)).toEqual({ top: 3, bottom: 5, left: 1, right: 3 });
  });
});
