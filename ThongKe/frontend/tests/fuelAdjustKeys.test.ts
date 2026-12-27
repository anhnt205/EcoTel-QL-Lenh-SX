import { describe, it, expect } from "vitest";
import { expandRowKeys, productOf } from "../src/modules/catalog/fueladjust/fuelAdjustKeys";

// 2026-12-28 — chủ dự án: "phần này bạn phải tạo khóa để nhập liệu thông minh" (dán bảng có cột khoá ghép)
describe("expandRowKeys", () => {
  it("tách khoá ghép thành Chủng loại xe / Chất lượng / Phân loại, số giữ nguyên thứ tự", () => {
    expect(expandRowKeys([["CAT777E_B_DAT", "0,94", "0,94"], ["HM400-2R_C_Than", "1,00"], ["ScaniaP340_C_Dat", "1"]])).toEqual([
      ["CAT777E", "B", "DAT", "0,94", "0,94"],
      ["HM400-2R", "C", "Than", "1,00"],
      ["ScaniaP340", "C", "DAT", "1"],
    ]);
  });
  it("bỏ dòng tiêu đề không có tên tháng; có tên tháng thì giữ để ghép theo tên cột", () => {
    expect(expandRowKeys([["Xe", "KC", "CS"], ["CAT773E_C_DAT", "1", "0,95"]])).toEqual([["CAT773E", "C", "DAT", "1", "0,95"]]);
    expect(expandRowKeys([["Xe", "Tháng 11"], ["CAT773E_C_DAT", "0,95"]])[0]).toEqual(["Chủng loại xe", "Chất lượng", "Phân loại", "Tháng 11"]);
  });
  it("cột khoá không đứng đầu vẫn tách đúng; dòng không phải khoá thì giữ thẳng cột", () => {
    expect(expandRowKeys([["1", "CAT777_A_DAT", "0,97"], ["2", "Cộng", "5"]])).toEqual([
      ["1", "CAT777", "A", "DAT", "0,97"],
      ["2", "Cộng", "", "", "5"],
    ]);
  });
  it("bảng không có khoá ghép thì trả nguyên", () => {
    const rows = [["CAT773E", "C", "DAT", "0,95"]];
    expect(expandRowKeys(rows)).toBe(rows);
  });
});

// 2026-12-28 — chủ dự án: "hsnl năm bằng tích của các tháng (không làm tròn)"
describe("productOf — HSNL năm = tích các tháng", () => {
  it("nhân đủ các tháng, không làm tròn, không sai số dấu phẩy động", () => {
    expect(productOf(["1.00", "1", "0.95", "1"])).toBe("0.95");
    expect(productOf(["0,95", "0.94"])).toBe("0.893");
    expect(productOf(["0.98", "0.97", "0.95"])).toBe("0.90307");
    expect(productOf(["0.93", "0.93", "0.93", "0.93"])).toBe("0.74805201");
    expect(productOf(["1.02", "1.02"])).toBe("1.0404");
  });
  it("ô trống bỏ qua; không có ô nào thì null", () => {
    expect(productOf(["", undefined, "1"])).toBe("1.00");
    expect(productOf(["", " "])).toBeNull();
  });
});
