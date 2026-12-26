import { describe, expect, it } from "vitest";
import { fitViewportHeight } from "@/hooks/useFitViewport";

describe("fitViewportHeight", () => {
  it("màn cao: lấp tới đáy, chừa khoảng hở", () => {
    expect(fitViewportHeight(150, 1000)).toBe(838);
    expect(fitViewportHeight(150, 1000, 20)).toBe(830);
  });
  it("đã cuộn tới (mép trên âm / sát đỉnh) thì dính cách đỉnh 8px", () => {
    expect(fitViewportHeight(-300, 900)).toBe(880);
    expect(fitViewportHeight(0, 900)).toBe(880);
  });
  it("màn quá thấp: không nhỏ hơn mức tối thiểu", () => {
    expect(fitViewportHeight(200, 400)).toBe(320);
    expect(fitViewportHeight(200, 400, 12, 280)).toBe(280);
  });
});
