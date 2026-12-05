import { describe, it, expect } from "vitest";
import { matchesKeyword, rowSearchText } from "../src/components/table/rowSearchText";
import { getMiningTripsColumns } from "../src/modules/dataentry/columns/miningTripsColumns";
import type { MiningRecord } from "../src/modules/dataentry/types/thong-ke";

// 2026-12-05 — "ô tìm kiếm nào cũng cho tìm theo các trường ở bảng nhé"
describe("Ô tìm kiếm tìm theo mọi cột của bảng", () => {
  const noop = () => {};
  const cols = getMiningTripsColumns(new Set(), noop, noop, noop);
  const row = {
    id: "trip_1", year: 2026, month: 12, day: 5, shift: "1", mineCode: "MX07", transportVehicleNo: "X96",
    receivingPointName: "V14", excavationBench: "+120", tripCount: 9, loadStatus: "Đủ tải", cargoTypeCode: "Nomin.",
    enteredBy: "5769 - Lê Văn Thắng", metrics: { vehicleUnit: "PXVT3", vehicleType: "HD785" },
  } as unknown as MiningRecord;

  it("tìm được các cột trước đây không tìm được (nơi nhận tải, chủng loại hàng, người nhập, ĐVQL, chủng loại xe)", () => {
    for (const kw of ["v14", "nomin.", "lê văn", "pxvt3", "hd785", "+120"]) expect(matchesKeyword(cols, row, kw)).toBe(true);
  });
  it("không khớp chữ không có ở cột nào; từ khoá trống = khớp", () => {
    expect(matchesKeyword(cols, row, "kho than")).toBe(false);
    expect(matchesKeyword(cols, row, "  ")).toBe(true);
    expect(rowSearchText(cols, row)).not.toContain("trip_1"); // mã nội bộ không hiện ở bảng thì không tìm theo
  });
});
