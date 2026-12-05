import { describe, it, expect } from "vitest";
import { compareVi, compareViNumeric } from "../src/lib/collator";

// 2026-12-05 — Đối chiếu chậm: localeCompare(…, "vi") tạo bộ so sánh mới mỗi lần gọi (11.000 dòng ~670 ms/khoá).
// Bộ so sánh dùng chung phải cho ĐÚNG thứ tự như localeCompare cũ.
const sample = ["101A", "96", "100", "Đất nổ mìn", "dat", "Than", "than cám", "MX07", "MX7", "mx10", "", "Ca 2", "Ca 10", "Ca 1"];

describe("compareVi / compareViNumeric = localeCompare cùng tuỳ chọn", () => {
  it("số tự nhiên: 96 < 100 < 101A", () => {
    expect(["101A", "96", "100"].sort(compareViNumeric)).toEqual(["96", "100", "101A"]);
  });
  it("thứ tự y hệt localeCompare", () => {
    expect([...sample].sort(compareViNumeric)).toEqual([...sample].sort((a, b) => a.localeCompare(b, "vi", { numeric: true })));
    expect([...sample].sort(compareVi)).toEqual([...sample].sort((a, b) => a.localeCompare(b, "vi")));
  });
});
