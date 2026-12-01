import { describe, expect, it } from "vitest";
import { receivingFloorGroup } from "../src/modules/dataentry/shared/floorGroup";

// Công thức Nhóm tầng nhận tải — phải khớp ReceivingFloorGroupCalculator.java (cột AK của bảng tính).
describe("receivingFloorGroup", () => {
  const CS = { areaGroup: "CS" };
  const KC = { areaGroup: "KC" };

  it("khớp số liệu thật người dùng nhập (ảnh chụp: -125 → -135, -180 → -180)", () => {
    expect(receivingFloorGroup("-125", CS)).toBe("-135");
    expect(receivingFloorGroup("-180", CS)).toBe("-180");
  });
  it("tầng dương: TRUNC(tầng/15) × 15", () => {
    expect(receivingFloorGroup("55", CS)).toBe("45");
    expect(receivingFloorGroup("0", CS)).toBe("0");
    expect(receivingFloorGroup("14", CS)).toBe("0");
    expect(receivingFloorGroup("15", CS)).toBe("15");
  });
  it("tầng âm: (-1 + TRUNC((tầng+1)/15)) × 15", () => {
    expect(receivingFloorGroup("-1", CS)).toBe("-15");
    expect(receivingFloorGroup("-15", CS)).toBe("-15");
    expect(receivingFloorGroup("-16", CS)).toBe("-30");
  });
  it("KC và tầng < -195 → -200; CS thì không", () => {
    expect(receivingFloorGroup("-196", KC)).toBe("-200");
    expect(receivingFloorGroup("-195", KC)).toBe("-195");
    expect(receivingFloorGroup("-196", CS)).toBe("-210");
  });
  it("nhóm khu vực: khai báo > suy từ mã > không chọn khu vực = KC", () => {
    expect(receivingFloorGroup("-196", { areaGroup: null, code: "CS" })).toBe("-210");
    expect(receivingFloorGroup("-196", { areaGroup: null, code: "KC" })).toBe("-200");
    expect(receivingFloorGroup("-196", undefined)).toBe("-200");
    expect(receivingFloorGroup("-196", { areaGroup: "cs" })).toBe("-210"); // không phân biệt hoa/thường
  });
  it("đồng bộ với test backend ReceivingFloorGroupCalculatorTest.java (cùng bộ giá trị)", () => {
    expect(receivingFloorGroup("-300", KC)).toBe("-200");
    expect(receivingFloorGroup("-14", KC)).toBe("-15");
    expect(receivingFloorGroup("44", KC)).toBe("30");
    expect(receivingFloorGroup("-300", CS)).toBe("-300");
    expect(receivingFloorGroup("-16", CS)).toBe("-30");
    expect(receivingFloorGroup("44", CS)).toBe("30");
  });
  it("tầng chưa phải số nguyên → rỗng", () => {
    expect(receivingFloorGroup("", CS)).toBe("");
    expect(receivingFloorGroup("abc", CS)).toBe("");
    expect(receivingFloorGroup("12.5", CS)).toBe("");
  });
});
