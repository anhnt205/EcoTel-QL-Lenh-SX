import { describe, expect, it } from "vitest";
import { integerOrNull, numberOrBlank, numberOrNull } from "../src/modules/dataentry/shared/zeroSafe";

/** 2026-12-09: "tầng nhận tải là 0 thì để là 0 chứ không phải để trống" — cách viết cũ `Number(x) || null` làm mất số 0. */
describe("zeroSafe", () => {
  it("giữ số 0, chỉ ô trống mới là null", () => {
    expect(integerOrNull("0")).toBe(0);
    expect(integerOrNull(0)).toBe(0);
    expect(numberOrNull("0")).toBe(0);
    expect(numberOrNull("0.0")).toBe(0);
    expect(numberOrBlank("0")).toBe(0);
    expect(integerOrNull("")).toBeNull();
    expect(integerOrNull("  ")).toBeNull();
    expect(numberOrNull(undefined)).toBeNull();
    expect(numberOrNull(null)).toBeNull();
    expect(numberOrBlank(null)).toBe("");
  });

  it("số khác vẫn nguyên, chữ không phải số là null", () => {
    expect(integerOrNull("-160")).toBe(-160);
    expect(integerOrNull("+310")).toBe(310);
    expect(integerOrNull("310 m")).toBe(310);
    expect(numberOrNull("3,5")).toBeNull(); // dấu phẩy không phải số của JS — chuyển ở nơi nhận
    expect(numberOrNull("3.5")).toBe(3.5);
    expect(numberOrNull("abc")).toBeNull();
    expect(numberOrBlank("abc")).toBe("");
  });
});
