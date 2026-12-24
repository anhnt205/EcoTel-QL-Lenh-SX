import { describe, expect, it } from "vitest";
import { groupEnteredBy } from "../src/modules/deptentry/deptEntryService";

/** Cột Người nhập của danh sách ngày có số liệu (2026-12-24, chủ dự án: "hiển thị người nhập cho tôi"). */
describe("người nhập theo ngày", () => {
  it("gộp các cặp ngày|tên theo ngày, bỏ tên trống / trùng, tên có dấu | vẫn giữ nguyên", () => {
    const m = groupEnteredBy(["2026-12-16|Trần B", "2026-12-16|Nguyễn A", "2026-12-16|", "2026-12-20|Lê C|KT", "2026-12-20|Lê C|KT", "rác"]);
    expect(m.get("2026-12-16")).toEqual(["Nguyễn A", "Trần B"]);
    expect(m.get("2026-12-20")).toEqual(["Lê C|KT"]);
    expect(m.has("rác")).toBe(false);
  });
});
