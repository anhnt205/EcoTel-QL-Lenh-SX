import { describe, expect, it } from "vitest";
import { matchOption } from "../src/lib/optionMatch";
import { findByCode, resolveDevice } from "../src/modules/dataentry/shared/smartEntryLogic";

// 2026-12-08 — "chọn 200 dòng ấn chỉnh sửa thì treo và giật": tra danh mục được nhớ kết quả theo mảng. Kiểm tra nhớ KHÔNG làm
// sai kết quả: danh mục tải lại (mảng mới) phải ra kết quả mới, tên trùng vẫn không đoán.
describe("tra danh mục có nhớ kết quả", () => {
  it("danh mục mới (mảng mới) cho kết quả mới", () => {
    const a = [{ id: 1, code: "A1", name: "Đất" }];
    const b = [{ id: 2, code: "A1", name: "Đất" }];
    expect(findByCode(a, "A1")?.id).toBe(1);
    expect(findByCode(a, "A1")?.id).toBe(1);
    expect(findByCode(b, "A1")?.id).toBe(2);
    expect(findByCode(a, "Z")).toBeUndefined();
    expect(findByCode(a, "Z")).toBeUndefined();
    expect(resolveDevice(a, "A1")?.id).toBe(1);
    expect(resolveDevice(b, "A1")?.id).toBe(2);
  });

  it("khớp mã không dấu; tên trùng nhiều mã thì báo không rõ", () => {
    const opts = [
      { value: "ĐĐLT.VIA", label: "ĐĐLT.VIA - Đất đá lẫn than vỉa" },
      { value: "SPNT_UOT.VIA", label: "SPNT_UOT.VIA - Đất đá lẫn than vỉa" },
    ];
    expect(matchOption(opts, "ddlt.via").value).toBe("ĐĐLT.VIA");
    expect(matchOption(opts, "Đất đá lẫn than vỉa").ambiguous).toEqual(["ĐĐLT.VIA", "SPNT_UOT.VIA"]);
    expect(matchOption(opts, "Đất đá lẫn than vỉa").ambiguous).toEqual(["ĐĐLT.VIA", "SPNT_UOT.VIA"]);
  });
});
