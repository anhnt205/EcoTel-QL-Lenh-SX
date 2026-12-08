import { describe, expect, it } from "vitest";
import { ALL_ISSUES, filterByIssue, type QuickProductionRow } from "../src/modules/dataentry/quickproduction/quickProduction";

// 2026-12-09 — "khi hiện báo vàng cho phép ấn vào vùng đó để lọc những chuyến bị báo".
const row = (tripId: number, issue?: string) => ({ tripId, date: "2026-12-04", issue }) as QuickProductionRow;
const rows = [row(1), row(2, "chưa khai Mô hình"), row(3, "chưa khai Tỷ trọng"), row(4, "chưa khai Mô hình")];
const ids = (sel: string | null) => filterByIssue(rows, sel).map((r) => r.tripId);

describe("lọc chuyến bị báo ở Sản lượng nhanh", () => {
  it("không chọn = mọi chuyến; theo một lý do; mọi chuyến bị báo", () => {
    expect(ids(null)).toEqual([1, 2, 3, 4]);
    expect(ids("chưa khai Mô hình")).toEqual([2, 4]);
    expect(ids(ALL_ISSUES)).toEqual([2, 3, 4]);
    expect(ids("lý do không còn")).toEqual([]);
  });
});
