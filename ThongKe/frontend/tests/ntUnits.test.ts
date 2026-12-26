import { describe, expect, it } from "vitest";
import { unitChoices } from "@/modules/report/stat/ntUnits";
import { NT_TEMPLATES } from "@/modules/report/stat/NtDocManual";

describe("unitChoices", () => {
  const got = ["CKCĐ", "CTKT1", "CTKT2", "CTKT3", "STTT"];
  it("tab CTKT (strict): chỉ CTKT1/2/3 dù tháng có số liệu của STTT, CKCĐ", () => {
    expect(unitChoices(["CTKT1", "CTKT2", "CTKT3"], got, true)).toEqual(["CTKT1", "CTKT2", "CTKT3"]);
  });
  it("tab thường: gộp mặc định với đơn vị có số liệu, sắp theo số", () => {
    expect(unitChoices(["PXVT1", "PXVT10", "PXVT2"], ["PXVT9", null, "PXVT2"])).toEqual(["PXVT1", "PXVT2", "PXVT9", "PXVT10"]);
  });
  it("không có mặc định", () => {
    expect(unitChoices(undefined, ["B", "A"])).toEqual(["A", "B"]);
  });
});

describe("cấu hình tab của biên bản 4.1", () => {
  it("CTKT chỉ CTKT1/2/3; PXVT bỏ 2, 3, 7 và không thêm lại theo số liệu", () => {
    const ctkt = NT_TEMPLATES.ctkt;
    const pxvt = Object.values(NT_TEMPLATES).find((t) => t.unitSpec === "KT-B3A")!;
    expect(unitChoices(ctkt.fallbackUnits, ["STTT", "CKCĐ", "CTKT1"], ctkt.strictUnits)).toEqual(["CTKT1", "CTKT2", "CTKT3"]);
    expect(unitChoices(pxvt.fallbackUnits, ["PXVT2", "PXVT3", "PXVT7", "PXVT4"], pxvt.strictUnits)).toEqual(["PXVT1", "PXVT4", "PXVT5", "PXVT6", "PXVT8", "PXVT9"]);
  });
});
