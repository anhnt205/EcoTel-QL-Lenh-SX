import { describe, expect, it } from "vitest";
import { nameValueCodeOptions } from "../src/modules/dataentry/shared/smartEntryLogic";
import { codeNameLabeler, refOptionProps } from "../src/modules/catalog/design/refLookup";

// 2026-12-05 (chủ dự án: "tất cả các ô combo box hiện theo dạng mã-tên để user chọn, còn sau khi chọn thì hiện mã trong ô cho gọn")
describe("nhãn ô combo: danh sách 'mã - tên', ô đã chọn hiện mã", () => {
  it("nameValueCodeOptions: giá trị giữ TÊN, nhãn 'mã - tên', mã trùng tên thì hiện một lần, tên trùng bỏ bớt", () => {
    expect(
      nameValueCodeOptions([
        { code: "KT1", name: "Kho than 1" },
        { code: "Bãi thải", name: "Bãi thải" },
        { code: null, name: "Vỉa 14" },
        { code: "KT1b", name: "Kho than 1" },
        { code: "X", name: "  " },
      ]),
    ).toEqual([
      { value: "Kho than 1", label: "KT1 - Kho than 1", code: "KT1" },
      { value: "Bãi thải", label: "Bãi thải" },
      { value: "Vỉa 14", label: "Vỉa 14" },
    ]);
  });

  it("refOptionProps: chữ của option = mã, data-label = 'mã - tên'", () => {
    expect(refOptionProps("EX01", "Máy xúc 1")).toEqual({ "data-label": "EX01 - Máy xúc 1", children: "EX01" });
    expect(refOptionProps("EX01", "EX01")).toEqual({ "data-label": "EX01", children: "EX01" });
    expect(refOptionProps("", "Chỉ có tên")).toEqual({ "data-label": "Chỉ có tên", children: "Chỉ có tên" });
  });

  it("codeNameLabeler: mã → 'mã - tên', giá trị lạ giữ nguyên", () => {
    const lbl = codeNameLabeler([{ code: "C25", name: "Xe 25" }, { code: "C26", name: "C26" }]);
    expect(lbl("C25")).toBe("C25 - Xe 25");
    expect(lbl("C26")).toBe("C26");
    expect(lbl("29C-123")).toBe("29C-123");
  });
});
