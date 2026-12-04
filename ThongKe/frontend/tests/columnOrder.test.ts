import { describe, it, expect } from "vitest";
import { applyColumnOrder, moveColumn, parseColumnOrder, serializeColumnOrder } from "../src/modules/dataentry/shared/columnOrder";

// 2026-12-04 — kéo thả đổi thứ tự cột bảng nhập liệu, lưu theo tài khoản
describe("columnOrder", () => {
  const def = ["year", "month", "day", "shift", "vehicleNo", "cargoType"];

  it("chưa lưu → thứ tự mặc định", () => {
    expect(applyColumnOrder(def, null)).toEqual(def);
  });

  it("áp thứ tự đã lưu; bỏ cột không còn; cột mới chèn sau cột đứng trước nó trong mặc định", () => {
    // cargoType chưa có trong thứ tự đã lưu → đứng ngay sau vehicleNo (cột trước nó trong mặc định)
    expect(applyColumnOrder(def, ["vehicleNo", "year", "month", "day", "shift", "old"])).toEqual(["vehicleNo", "cargoType", "year", "month", "day", "shift"]);
    expect(applyColumnOrder(["a", "b", "c"], ["c", "a"])).toEqual(["c", "a", "b"]);
    expect(applyColumnOrder(["a", "b", "c"], ["c", "b"])).toEqual(["a", "c", "b"]);
  });

  it("kéo cột tới trước / sau cột khác", () => {
    expect(moveColumn(def, "vehicleNo", "year", true)).toEqual(["vehicleNo", "year", "month", "day", "shift", "cargoType"]);
    expect(moveColumn(def, "year", "shift", false)).toEqual(["month", "day", "shift", "year", "vehicleNo", "cargoType"]);
    expect(moveColumn(def, "year", "year", true)).toBe(def);
  });

  it("phiên bản mặc định (2026-12-05): thứ tự lưu theo mặc định cũ bị bỏ qua; lưu/đọc lại cùng phiên bản", () => {
    expect(parseColumnOrder('["a","b"]', 2)).toBeNull();
    expect(parseColumnOrder(serializeColumnOrder(["b", "a"], 2), 2)).toEqual(["b", "a"]);
    expect(parseColumnOrder(serializeColumnOrder(["b", "a"], 2), 3)).toBeNull();
    expect(serializeColumnOrder(["a"], 1)).toBe('["a"]');
  });

  it("đọc JSON đã lưu; hỏng → mặc định", () => {
    expect(parseColumnOrder('["a","b"]')).toEqual(["a", "b"]);
    expect(parseColumnOrder("[1,2]")).toBeNull();
    expect(parseColumnOrder("{oops")).toBeNull();
    expect(parseColumnOrder(null)).toBeNull();
  });
});
