import { describe, it, expect } from "vitest";
import { matchPastedOption } from "../src/components/ui/search-select";

// 2026-12-03 — "combo box ở nhiều bảng không paste được": dán chữ copy từ Excel vào ô chọn có tìm kiếm → chọn đúng mục
describe("Dán vào ô chọn — khớp lựa chọn", () => {
  const opts = [
    { value: "1", label: "PXVT1 - Phân xưởng Vận tải 1" },
    { value: "2", label: "PXVT2 - Phân xưởng Vận tải 2" },
    { value: "3", label: "Giám đốc" },
  ];

  it("khớp theo mã, tên, nhãn đầy đủ, không phân biệt hoa thường/dấu", () => {
    expect(matchPastedOption(opts, "pxvt2")?.value).toBe("2");
    expect(matchPastedOption(opts, "Phân xưởng vận tải 1")?.value).toBe("1");
    expect(matchPastedOption(opts, "PXVT1 - Phân xưởng Vận tải 1")?.value).toBe("1");
    expect(matchPastedOption(opts, "giam doc")?.value).toBe("3");
    expect(matchPastedOption(opts, " 3 ")?.value).toBe("3"); // giá trị (id) đúng
    expect(matchPastedOption(opts, "PXVT2.")?.value).toBe("2"); // dấu chấm cuối
  });

  it("không khớp hoặc khớp nhiều mục → không chọn", () => {
    expect(matchPastedOption(opts, "PXVT9")).toBeUndefined();
    expect(matchPastedOption(opts, "")).toBeUndefined();
    const dup = [
      { value: "a", label: "X - Một" },
      { value: "b", label: "X - Hai" },
    ];
    expect(matchPastedOption(dup, "x")).toBeUndefined();
  });
});
