import { describe, expect, it } from "vitest";
import { VEHICLE_OUTPUT_3305, VEHICLE_OUTPUT_966, parseVehicleRankKey, vehicleRankKeyOf } from "../src/modules/catalog/vehicleoutput/vehicleOutputKeys";

describe("Năng suất xe (966): nhóm cột = Chủng loại xe + Hạng xe", () => {
  it("bản 966 theo Hạng xe, bản 3305 vẫn theo DAT/Than", () => {
    expect(VEHICLE_OUTPUT_966.secondKind).toBe("rank");
    expect(VEHICLE_OUTPUT_966.secondLabel).toBe("Hạng xe");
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
});
