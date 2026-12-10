import { describe, expect, it } from "vitest";
import { FLAT_MIN_COL_W, presetWidth } from "../src/modules/dataentry/components/FlatTableLayout";

// 2026-12-10: hộp "Hiển thị bảng" của form nhập (Vận tải/Khai thác/…) phải có đủ 4 kiểu cột như bảng ngoài
describe("presetWidth — kiểu cột chọn nhanh của form nhập", () => {
  it("fit = nguyên mặc định, wide rộng hơn, compact hẹp hơn nhưng không dưới mức tối thiểu, equal = một cỡ chung", () => {
    expect(presetWidth("fit", 120)).toBe(120);
    expect(presetWidth("wide", 100)).toBe(150);
    expect(presetWidth("compact", 100)).toBe(80);
    expect(presetWidth("compact", 40)).toBe(FLAT_MIN_COL_W);
    expect(presetWidth("equal", 66)).toBe(presetWidth("equal", 150));
  });
});
