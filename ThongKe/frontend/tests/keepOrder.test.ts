import { describe, expect, it } from "vitest";
import { byInputOrder, groupKeepOrder } from "../src/modules/catalog/design/keepOrder";

describe("thứ tự bảng xem = thứ tự nhập", () => {
  it("byInputOrder sắp theo id tăng dần và không đổi mảng gốc", () => {
    const src = [{ id: 3 }, { id: 1 }, { id: 2 }];
    expect(byInputOrder(src).map((r) => r.id)).toEqual([1, 2, 3]);
    expect(src.map((r) => r.id)).toEqual([3, 1, 2]);
  });
  it("groupKeepOrder gom cùng khoá liền nhau theo lần xuất hiện ĐẦU TIÊN, giữ thứ tự trong nhóm", () => {
    const rows = [
      { id: 1, code: "Z" },
      { id: 2, code: "A" },
      { id: 3, code: "Z" },
      { id: 4, code: "A" },
      { id: 5, code: "M" },
    ];
    expect(groupKeepOrder(rows, (r) => r.code).map((r) => r.id)).toEqual([1, 3, 2, 4, 5]); // Z, A, M — không xếp theo chữ cái
  });
});
