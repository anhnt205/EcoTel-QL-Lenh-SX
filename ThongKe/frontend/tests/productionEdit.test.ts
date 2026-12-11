import { describe, expect, it } from "vitest";
import { EDIT_SPECS, parseEdit, type EditLookups } from "../src/modules/production/productionEdit";

const lk: EditLookups = {
  vehicles: [{ id: 912, code: "912" }, { id: 913, code: "913" }],
  excavators: [{ id: 5, code: "PC1250" }],
  cargoTypes: [{ id: 7, code: "DABUNKE", name: "DaBunKe" }],
  receivingPoints: [{ id: 3, code: "BT", name: "Băng tải" }],
  unloadingPoints: [],
};

describe("sửa ô bảng Thống kê sản lượng", () => {
  it("đổi xe 912 → 913 gửi vehicleId của xe 913 và vá mã xe", () => {
    const r = parseEdit("vehicleCode", EDIT_SPECS.vehicleCode, " 913 ", lk);
    expect(r.body).toEqual({ vehicleId: 913 });
    expect(r.patch).toEqual({ vehicleCode: "913" });
  });
  it("xe không có trong danh mục thì báo lỗi, không gửi gì", () => {
    expect(() => parseEdit("vehicleCode", EDIT_SPECS.vehicleCode, "999", lk)).toThrow(/Số xe/);
  });
  it("chủng loại / nơi nhận tải tra theo mã hoặc tên", () => {
    expect(parseEdit("cargoTypeName", EDIT_SPECS.cargoTypeName, "DABUNKE", lk).body).toEqual({ cargoTypeId: 7 });
    expect(parseEdit("loadingPointName", EDIT_SPECS.loadingPointName, "Băng tải", lk).body).toEqual({ receivingPointId: 3 });
  });
  it("số chuyến phải là số nguyên; tải trọng nhận Đủ tải / Roda / x/y", () => {
    expect(parseEdit("tripCount", EDIT_SPECS.tripCount, "12", lk).body).toEqual({ tripCount: 12 });
    expect(() => parseEdit("tripCount", EDIT_SPECS.tripCount, "1,5", lk)).toThrow();
    expect(parseEdit("loadLevel", EDIT_SPECS.loadLevel, "Đủ tải", lk).body).toEqual({ loadLevelType: "FULL_LOAD" });
    expect(parseEdit("loadLevel", EDIT_SPECS.loadLevel, "1/2", lk).body).toEqual({ loadLevelType: "OTHER", loadLevelCustomValue: "1/2" });
  });
  it("ngày mưa: x = có, trống = không; số thập phân nhận dấu phẩy", () => {
    expect(parseEdit("__ngayMua", EDIT_SPECS.__ngayMua, "x", lk).body).toEqual({ rainyDay: true });
    expect(parseEdit("__ngayMua", EDIT_SPECS.__ngayMua, "", lk).body).toEqual({ rainyDay: false });
    expect(parseEdit("weighedWeightTon", EDIT_SPECS.weighedWeightTon, "12,5", lk).body).toEqual({ weighedWeightTon: 12.5 });
  });
});
