import { describe, expect, it } from "vitest";
import { computedRatio } from "../src/modules/catalog/computedRatio";

const c = { num: "kcs", den: "thanTkeTruDa", scale: 6 };

describe("computedRatio — cột Hệ số của danh mục Hệ số Than (KCS ÷ TKE trừ đá)", () => {
  it("chia KCS cho TKE trừ đá, 6 số lẻ, dấu phẩy", () => {
    expect(computedRatio({ kcs: "101373.83", thanTkeTruDa: "101288.1" }, c)).toBe("1,000846");
  });
  it("nhận số gõ dấu phẩy", () => {
    expect(computedRatio({ kcs: "2,5", thanTkeTruDa: "2" }, c)).toBe("1,25");
  });
  it("thiếu ô / mẫu = 0 / không phải số → trống", () => {
    expect(computedRatio({ kcs: "5" }, c)).toBe("");
    expect(computedRatio({ kcs: "5", thanTkeTruDa: "0" }, c)).toBe("");
    expect(computedRatio({ kcs: "abc", thanTkeTruDa: "2" }, c)).toBe("");
  });
});
