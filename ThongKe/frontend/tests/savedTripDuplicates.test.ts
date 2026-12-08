import { describe, it, expect } from "vitest";
import { indexSavedTrips, miningTripKey, planDuplicates, transportTripKey } from "../src/modules/dataentry/shared/savedTripDuplicates";
import { vietnameseErrorMessage } from "../src/lib/axios";

// 2026-12-08 — chủ dự án: "số liệu thay đổi liên tục nên cho phép người dùng update số liệu liên tục, check thông tin trùng thì update bản mới nhất"
describe("Trùng chuyến đã báo → cập nhật bản mới nhất", () => {
  const reports = [
    { id: 10, reportDate: "2026-12-08", shiftId: 1, excavatorDeviceId: 7, excavationFloor: "+310", trips: [
      { id: 101, vehicleId: 912, cargoTypeId: 3, receivingPointId: 5, tripCount: 11, status: "APPROVED" },
      { id: 102, vehicleId: 912, cargoTypeId: 3, receivingPointId: 5, tripCount: 4, status: "PENDING" },
    ] },
  ];
  const idx = indexSavedTrips("mining", reports);
  const key = (tripCount: number, floor = "310") =>
    miningTripKey({ reportDate: "2026-12-08", shiftId: 1, excavatorDeviceId: 7, excavationFloor: floor, vehicleId: 912, cargoTypeId: 3, receivingPointId: 5, ...{ tripCount } });

  it("Số chuyến đổi vẫn là cùng chuyến; tầng +310 = 310", () => {
    expect(key(13)).toBe(key(11, "+310"));
    expect(idx.get(key(99))?.map((t) => t.tripId)).toEqual([101, 102]);
  });

  it("mỗi chuyến đã lưu nhận một dòng theo thứ tự; dòng dư lưu thành chuyến mới", () => {
    const plan = planDuplicates(
      [
        { id: "a", key: key(13), isNew: true },
        { id: "b", key: key(5), isNew: true },
        { id: "c", key: key(1), isNew: true },
      ],
      idx,
      () => false,
    );
    expect([...plan.entries()]).toEqual([["a", 101], ["b", 102]]);
  });

  it("dòng của phiếu đang sửa và chuyến của chính phiếu đó không tính", () => {
    expect(planDuplicates([{ id: "x", key: key(13), isNew: false }], idx, () => false).size).toBe(0);
    expect(planDuplicates([{ id: "y", key: key(13), isNew: true }], idx, (t) => t.reportId === 10).size).toBe(0);
  });

  it("khoá Vận tải khác Khai thác, khác nơi dỡ là chuyến khác", () => {
    const base = { reportDate: "2026-12-08", shiftId: 1, vehicleId: 912, excavatorDeviceId: 7, loadingPointId: 2, cargoTypeId: 3 };
    expect(transportTripKey({ ...base, unloadingPointId: 4 })).not.toBe(transportTripKey({ ...base, unloadingPointId: 5 }));
  });
});

describe("Lỗi tiếng Việt khi máy chủ không gửi câu nào", () => {
  it("đổi các mã lỗi thường gặp", () => {
    expect(vietnameseErrorMessage(undefined, "ERR_NETWORK")).toMatch(/Không kết nối được máy chủ/);
    expect(vietnameseErrorMessage(undefined, "ECONNABORTED")).toMatch(/hết thời gian chờ/);
    expect(vietnameseErrorMessage(403, undefined)).toMatch(/không có quyền/);
    expect(vietnameseErrorMessage(502, undefined)).toMatch(/khởi động lại/);
    expect(vietnameseErrorMessage(500, undefined)).toMatch(/Lỗi máy chủ/);
  });
});

// 2026-12-08 — "Đổi như bảng lệnh. Đảm bảo luôn nhanh": không còn "ô trống = tất cả"
import { boundedRange, monthRangeOf } from "../src/lib/utils";
describe("boundedRange — khoảng ngày xem có giới hạn", () => {
  it("ô trống theo tháng của ô còn lại", () => {
    expect(boundedRange("2026-11-10", "")).toEqual({ from: "2026-11-10", to: "2026-11-30", clamped: false });
    expect(boundedRange("", "2026-02-10")).toEqual({ from: "2026-02-01", to: "2026-02-10", clamped: false });
    expect(monthRangeOf("2028-02-05")).toEqual({ from: "2028-02-01", to: "2028-02-29" });
  });
  it("rộng quá 93 ngày thì giữ Đến ngày, lùi Từ ngày", () => {
    expect(boundedRange("2000-01-01", "2026-12-31")).toEqual({ from: "2026-09-30", to: "2026-12-31", clamped: true });
  });
});
