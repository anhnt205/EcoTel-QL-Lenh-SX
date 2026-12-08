import { describe, it, expect } from "vitest";
import { flatCellText, hiddenRowIds, pasteSlots } from "../src/modules/dataentry/shared/flatRowFilter";

// 2026-12-04 — nút lọc từng cột của biểu nhập liệu (Vận tải / Khai thác)
type R = { _id: string } & Record<string, string>;
const rows: R[] = [
  { _id: "a", vehicleNo: "X1", cargoType: "Nomin." },
  { _id: "b", vehicleNo: "X2", cargoType: "" },
  { _id: "c", vehicleNo: "X1", cargoType: "Than" },
];
const val = (r: R, _i: number, k: string) => (r[k] ?? "").trim();

describe("hiddenRowIds", () => {
  it("không lọc → không ẩn dòng nào", () => {
    expect(hiddenRowIds(rows, {}, val).size).toBe(0);
  });
  it("lọc một cột", () => {
    expect([...hiddenRowIds(rows, { vehicleNo: ["X1"] }, val)]).toEqual(["b"]);
  });
  it("lọc ô trống (giá trị rỗng) — vd tìm dòng thiếu Chủng loại hàng", () => {
    expect([...hiddenRowIds(rows, { cargoType: [""] }, val)].sort()).toEqual(["a", "c"]);
  });
  it("nhiều cột: dòng phải thoả tất cả", () => {
    expect([...hiddenRowIds(rows, { vehicleNo: ["X1"], cargoType: ["Than"] }, val)].sort()).toEqual(["a", "b"]);
  });
});

describe("pasteSlots", () => {
  it("không lọc → dán liên tiếp từ dòng đang đứng, thiếu thì thêm dòng (như trước)", () => {
    expect(pasteSlots(rows, 1, 4, new Set())).toEqual({ indices: [1, 2, 3, 4], extra: 2 });
  });
  it("đang lọc → bỏ qua dòng bị ẩn", () => {
    expect(pasteSlots(rows, 0, 2, new Set(["b"]))).toEqual({ indices: [0, 2], extra: 0 });
    expect(pasteSlots(rows, 0, 3, new Set(["b"]))).toEqual({ indices: [0, 2, 3], extra: 1 });
  });
});

describe("flatCellText", () => {
  it("ô tích / mức tải Khác / cột tự động", () => {
    expect(flatCellText({ isRainyDay: "1" }, { key: "isRainyDay", kind: "check" }, () => "")).toBe("Có");
    expect(flatCellText({ isRainyDay: "" }, { key: "isRainyDay", kind: "check" }, () => "")).toBe("Không");
    expect(flatCellText({ loadStatus: "Khác", loadStatusNote: "1/2" }, { key: "loadStatus", kind: "load" }, () => "")).toBe("Khác (1/2)");
    expect(flatCellText({}, { key: "auto_cargoGroup", kind: "auto" }, () => " Đất ")).toBe("Đất");
  });
});

// 2026-12-08 — lọc theo cột trong bảng Thêm mới danh mục: dòng dùng khoá riêng (`__k`), không có `_id`
describe("hiddenRowIds với idOf riêng", () => {
  it("ẩn theo khoá dòng do bảng truyền vào", () => {
    const rows = [
      { __k: "a", code: "X1" },
      { __k: "b", code: "X2" },
      { __k: "c", code: "X1" },
    ];
    const hidden = hiddenRowIds(rows, { code: ["X1"] }, (r, _i, k) => String((r as Record<string, string>)[k]), (r) => r.__k);
    expect([...hidden]).toEqual(["b"]);
  });
});
