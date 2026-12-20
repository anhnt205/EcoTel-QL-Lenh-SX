import { describe, expect, it } from "vitest";
import { transportSessionDraftSchema } from "../src/modules/dataentry/schemas/thong-ke.schema";

// 2026-12-09 (chủ dự án: "nhập liệu vận tải thì bắt buộc nhập thẻ lương [BỎ 2026-12-20], nơi nhận tải, nơi dỡ tải, nl tồn đầu,
// nl tồn cuối, nl lĩnh")
const trip = {
  excavationArea: "CS",
  excavatorEquipment: "PC01",
  pickupLocation: "V14",
  unloadLocationName: "BAI1",
  cargoType: "DAT",
  cargoGroup: "DATNK",
  tripCount: 3,
  loadStatus: "Đủ tải",
};
const session = {
  workingDate: "2026-12-09",
  shift: "1",
  vehicleNo: "773-01",
  initialFuel: 100,
  receivedFuel: 0,
  finalFuel: 40,
  operatorBadgeNo: "1234",
  trips: [trip],
};
const badFields = (s: unknown) => {
  const r = transportSessionDraftSchema.safeParse(s);
  return r.success ? [] : r.error.issues.map((i) => String(i.path[i.path.length - 1]));
};

describe("Nhập liệu Vận tải — trường bắt buộc", () => {
  it("đủ trường thì qua, nhiên liệu bằng 0 là đã nhập", () => {
    expect(badFields(session)).toEqual([]);
  });

  it.each(["initialFuel", "receivedFuel", "finalFuel"])("để trống %s KHÔNG bị báo thiếu (2026-12-09: 3 cột nhiên liệu không bắt buộc)", (key) => {
    expect(badFields({ ...session, [key]: "" })).toEqual([]);
  });

  it("Máy xúc KHÔNG bắt buộc (2026-12-10): để trống hoặc không có khoá đều qua", () => {
    expect(badFields({ ...session, trips: [{ ...trip, excavatorEquipment: "" }] })).toEqual([]);
    const { excavatorEquipment: _omit, ...noExcavator } = trip;
    expect(badFields({ ...session, trips: [noExcavator] })).toEqual([]);
  });

  it("Số chuyến KHÔNG bắt buộc (2026-12-20): để trống / thiếu khoá đều qua và thành 0; không được âm", () => {
    expect(badFields({ ...session, trips: [{ ...trip, tripCount: "" }] })).toEqual([]);
    expect(badFields({ ...session, trips: [{ ...trip, tripCount: "  " }] })).toEqual([]);
    const { tripCount: _omit, ...noCount } = trip;
    expect(badFields({ ...session, trips: [noCount] })).toEqual([]);
    const parsed = transportSessionDraftSchema.parse({ ...session, trips: [{ ...trip, tripCount: "" }] });
    expect(parsed.trips[0].tripCount).toBe(0);
    expect(badFields({ ...session, trips: [{ ...trip, tripCount: 0 }] })).toEqual([]);
    expect(badFields({ ...session, trips: [{ ...trip, tripCount: -1 }] })).toEqual(["tripCount"]);
  });

  // 2026-12-20 (chủ dự án: "tắt nhập bắt buộc số thẻ lương"): đảo quyết định 2026-12-09 — thẻ lương không còn bắt buộc
  it("Số thẻ lương KHÔNG bắt buộc (2026-12-20): để trống / thiếu khoá đều qua", () => {
    expect(badFields({ ...session, operatorBadgeNo: "" })).toEqual([]);
    const { operatorBadgeNo: _omit, ...noBadge } = session;
    expect(badFields(noBadge)).toEqual([]);
  });

  it.each(["pickupLocation", "unloadLocationName"])("chuyến để trống %s bị báo thiếu", (key) => {
    expect(badFields({ ...session, trips: [{ ...trip, [key]: "" }] })).toEqual([key]);
  });
});
