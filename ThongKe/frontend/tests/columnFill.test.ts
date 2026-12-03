import { describe, it, expect } from "vitest";
import { copyColumnRows, fillColumnRows, isFilled, pickSourceRow } from "../src/lib/columnFill";

// 2026-12-03 — menu "⋯" ở tiêu đề cột cho mọi bảng nhập liệu: Điền cả cột theo ô đang chọn / Sao chép cả cột sang cột khác
describe("Điền cả cột / chép cột", () => {
  const rows = [
    { a: "", b: "1" },
    { a: "X", b: "2" },
    { a: "Y", b: "" },
  ];
  const hasA = (r: { a: string }) => isFilled(r.a);

  it("dòng nguồn = ô đang đứng nếu có giá trị, không thì dòng đầu có giá trị", () => {
    expect(pickSourceRow(rows, 2, hasA)).toBe(2);
    expect(pickSourceRow(rows, 0, hasA)).toBe(1); // ô đang đứng trống → dòng đầu có giá trị
    expect(pickSourceRow(rows, null, hasA)).toBe(1);
    expect(pickSourceRow(rows, 9, hasA)).toBe(1); // dòng không còn tồn tại
    expect(pickSourceRow([{ a: " " }], 0, hasA)).toBe(-1);
  });

  it("điền cả cột chỉ đổi đúng cột đó", () => {
    expect(fillColumnRows(rows, 2, ["a"])).toEqual([
      { a: "Y", b: "1" },
      { a: "Y", b: "2" },
      { a: "Y", b: "" },
    ]);
    expect(fillColumnRows(rows, 7, ["a"])).toBe(rows);
  });

  it("chép cột theo từng dòng", () => {
    expect(copyColumnRows(rows, "b", "a")).toEqual([
      { a: "1", b: "1" },
      { a: "2", b: "2" },
      { a: "", b: "" },
    ]);
  });
});
