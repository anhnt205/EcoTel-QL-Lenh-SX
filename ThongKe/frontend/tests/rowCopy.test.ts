import { describe, expect, it } from "vitest";
import { parseRowSpec } from "../src/lib/rowCopy";

describe("parseRowSpec — số dòng đích khi chép dòng", () => {
  it("đọc số đơn, khoảng và danh sách; bỏ dòng nguồn; không trùng", () => {
    expect(parseRowSpec("3", 1)).toEqual({ ok: true, targets: [3] });
    expect(parseRowSpec("3-5", 4)).toEqual({ ok: true, targets: [3, 5] });
    expect(parseRowSpec("2, 4;7 4", 1)).toEqual({ ok: true, targets: [2, 4, 7] });
    expect(parseRowSpec("5-3", 9)).toEqual({ ok: true, targets: [3, 4, 5] });
  });
  it("báo lỗi khi gõ sai hoặc không còn dòng đích", () => {
    expect(parseRowSpec("abc", 1)).toMatchObject({ ok: false });
    expect(parseRowSpec("2", 2)).toMatchObject({ ok: false });
    expect(parseRowSpec("0", 1)).toMatchObject({ ok: false });
  });
});
