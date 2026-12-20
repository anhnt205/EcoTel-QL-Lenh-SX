import { describe, expect, it } from "vitest";
import { parseWholeNumber } from "../src/modules/catalog/std/wholeNumber";

describe("parseWholeNumber", () => {
  it("dấu chấm/phẩy chia nhóm 3 chữ số là dấu nghìn", () => {
    expect(parseWholeNumber("83.122")).toBe(83122);
    expect(parseWholeNumber("1.045")).toBe(1045);
    expect(parseWholeNumber("1.234.567")).toBe(1234567);
    expect(parseWholeNumber("-1.596")).toBe(-1596);
    expect(parseWholeNumber("933,116")).toBe(933116);
  });
  it("số nguyên và rỗng giữ nguyên", () => {
    expect(parseWholeNumber("219608")).toBe(219608);
    expect(parseWholeNumber(" ")).toBeNull();
  });
  it("dạng thập phân khác làm tròn", () => {
    expect(parseWholeNumber("12,5")).toBe(13);
    expect(parseWholeNumber("0.5")).toBe(1);
  });
});
