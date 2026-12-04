import { describe, it, expect } from "vitest";
import { canonicalOption, comboProblem, matchOption, optionContains } from "../src/lib/optionMatch";

// 2026-12-05 — ô combo nhận theo MÃ hoặc TÊN ("cột chủng loại hàng đang không nhận")
const O = [
  { value: "Dthai.", label: "Dthai. - Đất thải" },
  { value: "Dthai.CN", label: "Dthai.CN - Đất thải công nghệ (làm đường)" },
  { value: "B.TRON.CN", label: "B.TRON.CN - Bùn trộn công nghệ" },
  { value: "B.TRON.CN.PA", label: "B.TRON.CN.PA - Bùn trộn công nghệ" },
  { value: "Nomin.", label: "Nomin. - Đất nổ mìn" },
];

describe("optionMatch", () => {
  it("mã: đúng, hoa thường, thiếu dấu chấm cuối", () => {
    expect(matchOption(O, "Dthai.").value).toBe("Dthai.");
    expect(matchOption(O, "dthai.cn").value).toBe("Dthai.CN");
    expect(matchOption(O, "nomin").value).toBe("Nomin.");
  });
  it("tên: có dấu, không dấu, cả nhãn mã - tên", () => {
    expect(canonicalOption(O, "Đất nổ mìn")).toBe("Nomin.");
    expect(canonicalOption(O, "dat no min")).toBe("Nomin.");
    expect(canonicalOption(O, "Dthai. - Đất thải")).toBe("Dthai.");
  });
  it("tên trùng nhiều mã → không tự chọn, báo chọn theo mã", () => {
    expect(matchOption(O, "Bùn trộn công nghệ").ambiguous).toEqual(["B.TRON.CN", "B.TRON.CN.PA"]);
    expect(comboProblem("Chủng loại hàng", O, "Bùn trộn công nghệ")).toMatch(/trùng tên nhiều mã/);
    expect(comboProblem("Chủng loại hàng", O, "XYZ")).toMatch(/không có trong danh mục/);
    expect(comboProblem("Chủng loại hàng", O, "đất thải")).toBeNull();
    expect(comboProblem("Chủng loại hàng", O, "")).toBeNull();
  });
  it("lọc danh sách khi gõ: theo mã hoặc tên, bỏ dấu", () => {
    expect(O.filter((o) => optionContains(o, "no min")).map((o) => o.value)).toEqual(["Nomin."]);
    expect(O.filter((o) => optionContains(o, "TRON")).length).toBe(2);
  });
});
