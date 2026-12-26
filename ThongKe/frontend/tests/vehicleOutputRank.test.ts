import { describe, expect, it } from "vitest";
import { VEHICLE_OUTPUT_3305, VEHICLE_OUTPUT_966, parseGroupKey, parseVehicleRankKey, vehicleRankKeyOf } from "../src/modules/catalog/vehicleoutput/vehicleOutputKeys";

describe("Năng suất xe (966): nhóm cột = Chủng loại xe + Hạng xe", () => {
  it("bản 966 theo Hạng xe, bản 3305 vẫn theo DAT/Than", () => {
    expect(VEHICLE_OUTPUT_966.secondKind).toBe("rank");
    expect(VEHICLE_OUTPUT_966.secondLabel).toBe("Nhóm hạng xe");
    expect(VEHICLE_OUTPUT_3305.secondKind).toBe("classification");
  });

  it("khoá <chủng loại xe>.<hạng xe>, mã chủng loại xe có dấu chấm vẫn tách đúng ở dấu chấm cuối", () => {
    expect(vehicleRankKeyOf("CAT777E", "C1")).toBe("CAT777E.C1");
    const ranks = ["A", "B", "C", "C1"];
    expect(parseVehicleRankKey("CAT777E.C1", ranks)).toEqual({ vehicleTypeCode: "CAT777E", rankCode: "C1" });
    expect(parseVehicleRankKey("CAT773E.Cu.B", ranks)).toEqual({ vehicleTypeCode: "CAT773E.Cu", rankCode: "B" });
  });

  it("khoá cũ kiểu DAT/Than hoặc hạng không có trong danh mục thì không tách (cột giữ nguyên khoá)", () => {
    const ranks = ["A", "B", "C"];
    expect(parseVehicleRankKey("CAT773E.Cu.DAT.CS", ranks)).toBeNull();
    expect(parseVehicleRankKey("CAT777E.Than", ranks)).toBeNull();
    expect(parseVehicleRankKey("CAT777E", ranks)).toBeNull();
  });

  // Lỗi 2026-12-27: Nhập thông minh (Ảnh/Excel) của bản 966 bỏ rơi mọi cột vì dùng cách tách DAT/Than của 3305
  it("parseGroupKey: bản 966 tách <xe>.<hạng>, bản 3305 tách <xe>.<DAT|Than>[.CS|KC]", () => {
    const ranks = ["A", "B", "C"];
    expect(parseGroupKey("HD785-7.A", true, ranks)).toEqual({ vehicleTypeCode: "HD785-7", classification: "A", area: "" });
    expect(parseGroupKey("HD465-7R.HD.C", true, ranks)).toEqual({ vehicleTypeCode: "HD465-7R.HD", classification: "C", area: "" });
    expect(parseGroupKey("HD785-7.DAT", true, ranks)).toBeNull();
    expect(parseGroupKey("CAT777E.DAT.CS", false, ranks)).toEqual({ vehicleTypeCode: "CAT777E", classification: "DAT", area: "CS" });
    expect(parseGroupKey("HD785-7.A", false, ranks)).toBeNull();
  });
});
