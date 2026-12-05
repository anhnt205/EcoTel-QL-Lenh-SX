import { describe, expect, it } from "vitest";
import { findByCode, resolveDevice } from "../src/modules/dataentry/shared/smartEntryLogic";
import { canonicalOption } from "../src/lib/optionMatch";
import { matchRefOption } from "../src/modules/catalog/design/refLookup";

// 2026-12-05 (chủ dự án): "copy có dấu . (ví dụ P2.) mà trong danh mục chỉ có P2 thì nhận theo P2 còn trong danh mục có P2. thì
// PM nhận theo P2." — áp cho Xe / Máy xúc ở 2 biểu nhập liệu (dán vào bảng, lưu, Nhập liệu thông minh).
const both = [
  { id: 1, code: "P2", vehicleNumber: "P2", name: "HD-P2" },
  { id: 2, code: "P2.", vehicleNumber: "P2.", name: "HD-P2." },
];
const onlyPlain = [{ id: 1, code: "P2", vehicleNumber: "P2", name: "HD-P2" }];

describe("mã có dấu chấm cuối (P2 / P2.)", () => {
  it("resolveDevice: có cả hai → đúng y mã; chỉ có P2 → P2. nhận theo P2", () => {
    expect(resolveDevice(both, "P2.")?.id).toBe(2);
    expect(resolveDevice([...both].reverse(), "P2")?.id).toBe(1);
    expect(resolveDevice(onlyPlain, "P2.")?.id).toBe(1);
    expect(resolveDevice(onlyPlain, " p2. ")?.id).toBe(1);
  });

  it("resolveDevice: ưu tiên MÃ trước tên của xe khác (P19. ↔ xe P19-KT1. tên 'P19.')", () => {
    const list = [
      { id: 7, code: "P19-KT1.", vehicleNumber: "P19-KT1.", name: "P19." },
      { id: 8, code: "P19.", vehicleNumber: "P19.", name: "P19." },
    ];
    expect(resolveDevice(list, "P19.")?.id).toBe(8);
  });

  it("findByCode: đúng y chữ trước, không phụ thuộc thứ tự danh sách", () => {
    const l = [{ code: "10", name: "10" }, { code: "10.", name: "10." }];
    expect(findByCode(l, "10.")?.code).toBe("10.");
    expect(findByCode([...l].reverse(), "10")?.code).toBe("10");
    expect(findByCode([{ code: "10", name: "10" }], "10.")?.code).toBe("10");
  });

  it("ô combo (dán vào bảng) — canonicalOption", () => {
    const opts = [{ value: "P2", label: "P2 - HD-P2" }, { value: "P2.", label: "P2. - HD-P2." }];
    expect(canonicalOption(opts, "P2.")).toBe("P2.");
    expect(canonicalOption(opts, "P2")).toBe("P2");
    expect(canonicalOption([opts[0]], "P2.")).toBe("P2");
  });

  it("Nhập liệu thông minh — matchRefOption", () => {
    const opts = [{ value: "P2", label: "P2 - HD-P2", code: "P2", alt: ["HD-P2"] }, { value: "P2.", label: "P2. - HD-P2.", code: "P2.", alt: ["HD-P2."] }];
    expect(matchRefOption(opts, "P2.")?.value).toBe("P2.");
    expect(matchRefOption(opts, "P2")?.value).toBe("P2");
    expect(matchRefOption([opts[0]], "P2.")?.value).toBe("P2");
    expect(matchRefOption([opts[1]], "P2")?.value).toBe("P2.");
  });
});
