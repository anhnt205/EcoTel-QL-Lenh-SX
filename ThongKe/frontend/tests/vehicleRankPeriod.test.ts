import { describe, expect, it } from "vitest";
import { groupIntoBatches, shiftForCopy, splitByDay } from "../src/modules/catalog/rankperiod/types";

describe("Hạng xe theo thời gian", () => {
  it("Sao chép lượt trọn tháng → dời theo số tháng, cuối tháng vẫn cuối tháng", () => {
    const s = shiftForCopy("2026-12-01", "2026-12-31");
    expect(s("2026-12-01")).toBe("2027-01-01");
    expect(s("2026-12-31")).toBe("2027-01-31");
    expect(s("2026-12-15")).toBe("2027-01-15");
    const q = shiftForCopy("2026-01-01", "2026-03-31");
    expect(q("2026-01-31")).toBe("2026-04-30");
    expect(q("2026-03-31")).toBe("2026-06-30");
  });

  it("Sao chép lượt không trọn tháng → dời theo số ngày", () => {
    const s = shiftForCopy("2026-12-05", "2026-12-14");
    expect(s("2026-12-05")).toBe("2026-12-15");
    expect(s("2026-12-14")).toBe("2026-12-24");
  });

  it("Tách theo ngày", () => {
    expect(splitByDay("2026-12-01", "2026-12-31")).toEqual({ firstTo: "2026-12-16", secondFrom: "2026-12-17" });
    expect(splitByDay("2026-12-01", "2026-12-02")).toEqual({ firstTo: "2026-12-01", secondFrom: "2026-12-02" });
    expect(splitByDay("2026-12-01", "2026-12-01")).toBeNull();
  });

  it("Gom theo Thời gian chung, lượt mới nhất lên đầu", () => {
    const r = (id: number, f: string, t: string) => ({ id, groupFrom: f, groupTo: t, deviceId: id, vehicleNumber: "", vehicleRankId: 1, vehicleRankCode: "A", effectiveFrom: f, effectiveTo: t });
    const b = groupIntoBatches([r(1, "2026-11-01", "2026-11-30"), r(2, "2026-12-01", "2026-12-31"), r(3, "2026-11-01", "2026-11-30")]);
    expect(b.map((x) => x.key)).toEqual(["2026-12-01|2026-12-31", "2026-11-01|2026-11-30"]);
    expect(b[1].records.map((x) => x.id)).toEqual([1, 3]);
  });
});

describe("Ô chọn khoảng ngày — dán từ Excel", async () => {
  const { parsePastedDayRange } = await import("../src/modules/catalog/design/DayRangePicker");
  it("đọc được Từ ngày – Đến ngày ở nhiều cách viết", () => {
    const want = { from: "2026-01-01", to: "2026-12-31" };
    expect(parsePastedDayRange("01/01/2026 - 31/12/2026")).toEqual(want);
    expect(parsePastedDayRange("01/01/2026 – 31/12/2026")).toEqual(want);
    expect(parsePastedDayRange("1/1/2026 đến 31/12/2026")).toEqual(want);
    expect(parsePastedDayRange("2026-01-01 - 2026-12-31")).toEqual(want);
    expect(parsePastedDayRange("31/12/2026 - 01/01/2026")).toEqual(want); // ngược thì tự đảo
    expect(parsePastedDayRange("15/03/2026")).toEqual({ from: "2026-03-15", to: "2026-03-15" });
    expect(parsePastedDayRange("abc")).toBeNull();
    expect(parsePastedDayRange("32/01/2026 - 05/02/2026")).toBeNull();
  });
});
