import { describe, it, expect } from "vitest";
import { computeCommonSpans } from "../src/modules/reconciliation/columns/reconSpans";

// 2026-12-04 — "các thông tin chung hiện 1 dòng thôi": dòng liền nhau cùng nhóm gộp ô Thông tin chung
type R = { k: string; dump: string };
const rows: R[] = [
  { k: "96|P12", dump: "Băng tải" },
  { k: "96|P12", dump: "Băng tải" },
  { k: "96|P12", dump: "Khe Chàm" },
  { k: "100|P21", dump: "Băng tải" },
];
const val = (r: R, c: string) => (c === "vehicleNo" ? r.k.split("|")[0] : c === "unloadLocationName" ? r.dump : "x");

describe("Gom nhóm Thông tin chung", () => {
  it("cột khoá gộp cả nhóm; cột khác gộp các dòng liền nhau cùng giá trị; nhóm sau tách riêng", () => {
    const s = computeCommonSpans(rows, (r) => r.k, val, ["vehicleNo", "unloadLocationName"]);
    expect(s.map((x) => x.spans.vehicleNo)).toEqual([3, 0, 0, 1]);
    expect(s.map((x) => x.spans.unloadLocationName)).toEqual([2, 0, 1, 1]);
    expect(s.map((x) => x.groupEnd)).toEqual([false, false, true, true]);
    expect(s.map((x) => x.groupIndex)).toEqual([0, 0, 0, 1]);
  });
});
