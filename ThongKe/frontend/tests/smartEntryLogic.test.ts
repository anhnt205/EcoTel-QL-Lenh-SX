import { describe, expect, it } from "vitest";
import {
  buildMiningSessions,
  buildTransportSessions,
  codeOptions,
  findByCode,
  nameOfCode,
  resolveBadge,
  fuelOf,
  parseLoadStatus,
  truthy,
  normVehicleShift,
  TRANSPORT_FIELDS,
  type SmartLookups,
} from "../src/modules/dataentry/shared/smartEntryLogic";

const lk: SmartLookups = {
  getExcavatorDetails: () => ({ excavatorManagementUnit: "PXKT" }),
  getVehicleDetails: (no) => ({ vehicleManagementUnit: `PX-${no}`, vehicleType: "HD785" }),
  getOperatorDetails: (b) => ({ operatorName: `NV ${b}`, operatorUnit: "PX1" }),
  getCargoGroupDetails: (c) => (c === "Đất nổ mìn" ? "DATNK" : ""),
};

describe("fuelOf — nhiên liệu theo ĐẦU XE (Excel chỉ ghi ở một dòng, dòng khác 0/trống)", () => {
  it("lấy giá trị khác 0 đầu tiên", () => {
    expect(fuelOf([{ f: "562" }, { f: "0" }, { f: "0" }], "f")).toBe("562");
    expect(fuelOf([{ f: "0" }, { f: "584" }], "f")).toBe("584");
    expect(fuelOf([{ f: "" }, { f: "400" }], "f")).toBe("400");
  });
  it("không cộng dồn khi file lặp cùng số ở mọi dòng", () => {
    expect(fuelOf([{ f: "300" }, { f: "300" }, { f: "300" }], "f")).toBe("300");
  });
  it("toàn 0 → 0; toàn trống → rỗng", () => {
    expect(fuelOf([{ f: "0" }, { f: "0" }], "f")).toBe("0");
    expect(fuelOf([{ f: "" }, {}], "f")).toBe("");
  });
});

describe("parseLoadStatus / truthy", () => {
  it("Mức tải", () => {
    expect(parseLoadStatus("")).toEqual({ loadStatus: "Đủ tải", loadStatusNote: "" });
    expect(parseLoadStatus("Đủ tải")).toEqual({ loadStatus: "Đủ tải", loadStatusNote: "" });
    // 2026-12-03: Roda / 2/3T / "Roda (2/3)" cũ đều thành một lựa chọn Roda(2/3T); "2/3" trần vẫn là Khác
    expect(parseLoadStatus("Roda (2/3)")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("roda")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("Roda(2/3T)")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("2/3T")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("2/3 t")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("2/3")).toEqual({ loadStatus: "Khác", loadStatusNote: "2/3" });
    // 2026-12-05 (chủ dự án: "cột roda nếu copy chữ r thì là roda nhé")
    expect(parseLoadStatus("r")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus(" R ")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("rd")).toEqual({ loadStatus: "Roda(2/3T)", loadStatusNote: "" });
    expect(parseLoadStatus("d")).toEqual({ loadStatus: "Đủ tải", loadStatusNote: "" });
    expect(parseLoadStatus("Đ")).toEqual({ loadStatus: "Đủ tải", loadStatusNote: "" });
    expect(parseLoadStatus("Khác (1/2)")).toEqual({ loadStatus: "Khác", loadStatusNote: "1/2" });
    expect(parseLoadStatus("1/2")).toEqual({ loadStatus: "Khác", loadStatusNote: "1/2" });
  });
  it("ô tích (Ngày mưa, Xe bổ túc)", () => {
    for (const v of ["x", "X", "có", "1", "true", "mưa"]) expect(truthy(v)).toBe(true);
    for (const v of ["", "0", "không", "no"]) expect(truthy(v)).toBe(false);
  });
});

const blankTransport = () =>
  ({
    _tempId: "s", workingDate: "", shift: "", department: "", vehicleNo: "", equipmentUnit: "", vehicleType: "",
    trips: [], initialFuel: "", receivedFuel: "", finalFuel: "", operatorBadgeNo: "", operatorName: "", operatorUnit: "",
  }) as never;

describe("buildTransportSessions — 1 xe/ca = 1 phiếu, nhiều dòng = nhiều chuyến, nhiên liệu theo đầu xe", () => {
  const base = { workingDate: "2026-11-01", shift: "1" };
  it("3 quãng của 1 xe → 1 phiếu 3 chuyến, nhiên liệu lấy ở dòng có số", () => {
    const rows = [
      { ...base, vehicleNo: "PXVT1", cargoType: "Đất nổ mìn", tripCount: "10", initialFuel: "562", finalFuel: "584", receivedFuel: "400", operatorBadgeNo: "8910" },
      { ...base, vehicleNo: "PXVT1", cargoType: "Đất nổ mìn", tripCount: "1", initialFuel: "0", finalFuel: "0", receivedFuel: "0" },
      { ...base, vehicleNo: "pxvt1", cargoType: "Đất nổ mìn", tripCount: "1" }, // khác hoa/thường vẫn cùng xe
    ];
    const s = buildTransportSessions(rows, lk, blankTransport);
    expect(s).toHaveLength(1);
    expect(s[0].trips).toHaveLength(3);
    expect([s[0].initialFuel, s[0].finalFuel, s[0].receivedFuel]).toEqual([562, 584, 400]);
    expect(s[0].operatorBadgeNo).toBe("8910");
    expect(s[0].operatorName).toBe("NV 8910");
    expect(s[0].trips[0].cargoGroup).toBe("DATNK"); // Nhóm hàng theo chủng loại hàng
    expect(s[0].equipmentUnit).toBe("PX-PXVT1");
  });
  it("2 xe khác nhau hoặc 2 ca khác nhau → nhiều phiếu", () => {
    const rows = [
      { ...base, vehicleNo: "A", cargoType: "x", tripCount: "1" },
      { ...base, vehicleNo: "B", cargoType: "x", tripCount: "1" },
      { ...base, shift: "2", vehicleNo: "A", cargoType: "x", tripCount: "1" },
    ];
    expect(buildTransportSessions(rows, lk, blankTransport)).toHaveLength(3);
  });
  it("giữ thứ tự phiếu và chuyến theo thứ tự nhập", () => {
    const rows = [
      { ...base, vehicleNo: "B", cargoType: "x", tripCount: "1" },
      { ...base, vehicleNo: "A", cargoType: "x", tripCount: "2" },
      { ...base, vehicleNo: "B", cargoType: "x", tripCount: "3" },
    ];
    const s = buildTransportSessions(rows, lk, blankTransport);
    expect(s.map((x) => x.vehicleNo)).toEqual(["B", "A"]);
    expect(s[0].trips.map((t) => t.tripCount)).toEqual([1, 3]);
  });
  it("Mức tải, ngày mưa, xe bổ túc, các số vận hành được đọc đúng", () => {
    const [s] = buildTransportSessions(
      [{ ...base, vehicleNo: "A", cargoType: "x", tripCount: "4", loadStatus: "Khác (2/3)", isRainyDay: "x", isTraineeVehicle: "", fullRouteDistance: "3,8", weighedWeightTon: "120" }],
      lk,
      blankTransport,
    );
    expect(s.trips[0]).toMatchObject({ loadStatus: "Khác", loadStatusNote: "2/3", isRainyDay: true, isTraineeVehicle: false, fullRouteDistance: 3.8, weighedWeightTon: 120 });
  });
  it("Nâng tải bình quân: bỏ khỏi Vận tải (2026-12-24, chủ dự án: \"Bỏ khỏi Vận tải\") — không còn trường nhập, số cũ vẫn mang theo khi sửa", () => {
    const [s] = buildTransportSessions(
      [{ ...base, vehicleNo: "A", cargoType: "x", tripCount: "1", averageLift: "85,5" }],
      lk,
      blankTransport,
    );
    expect(s.trips[0]).toMatchObject({ averageLift: 85.5 });
    const keys = TRANSPORT_FIELDS.map((f) => f.key);
    expect(keys).not.toContain("averageLift");
    expect(keys.indexOf("ctnbDeviationCoefficient")).toBe(keys.indexOf("isRainyDay") + 1); // Hệ số chênh lệch CTNB sau Ngày mưa (2026-12-24)
  });
});

describe("buildMiningSessions — 1 máy xúc/ca = 1 phiếu, nhiều xe = nhiều chuyến", () => {
  const base = { workingDate: "2026-11-01", shift: "1", excavator: "P19." };
  it("gom theo (ngày, ca, máy xúc), nhiên liệu theo đầu máy", () => {
    const rows = [
      { ...base, totalScoops: "55", pickupLocation: "11.NCS", vehicleNo: "X1", tripCount: "5", material: "Đất nổ mìn", initialFuel: "100", finalFuel: "80", receivedFuel: "50", operatorBadgeNo: "8904" },
      { ...base, vehicleNo: "X2", tripCount: "3", material: "Đất nổ mìn", initialFuel: "0" },
      { ...base, excavator: "P12.", vehicleNo: "X3", tripCount: "1", material: "Đất nổ mìn" },
    ];
    const s = buildMiningSessions(rows, lk);
    expect(s).toHaveLength(2);
    expect(s[0].trips).toHaveLength(2);
    expect([s[0].initialFuel, s[0].finalFuel, s[0].receivedFuel, s[0].totalScoops]).toEqual([100, 80, 50, 55]);
    expect(s[0].pickupLocation).toBe("11.NCS");
    expect(s[0].excavatorManagementUnit).toBe("PXKT");
    expect(s[1].excavator).toBe("P12.");
  });
});

describe("Tra theo MÃ (khu vực xúc, chủng loại hàng, nơi nhận/dỡ tải) — lỗi \"Khu vực xúc CS không tồn tại\"", () => {
  const areas = [
    { code: "CS", name: "Cao Sơn" },
    { code: "KC", name: "Khe Chàm" },
  ];
  const cargo = [
    { code: "Nomin.", name: "Đất nổ mìn" },
    { code: "Nomin.CN", name: "Đất nổ mìn công nghệ (làm đường)" },
    { code: "NKSXLĐ.", name: "Than vỉa nguyên khai" },
    { code: "NKSXLĐ", name: "Than vỉa nguyên khai" },
  ];
  it("giá trị ô = mã, nhãn = mã - tên", () => {
    expect(codeOptions(areas)).toEqual([
      { value: "CS", label: "CS - Cao Sơn" },
      { value: "KC", label: "KC - Khe Chàm" },
    ]);
  });
  it("mã → tên để đưa cho phần lưu (đang tra theo tên); gõ tên hoặc khác hoa/thường vẫn ra", () => {
    expect(nameOfCode(areas, "CS")).toBe("Cao Sơn");
    expect(nameOfCode(areas, "cs")).toBe("Cao Sơn");
    expect(nameOfCode(areas, "Cao Sơn")).toBe("Cao Sơn");
    expect(nameOfCode(cargo, "Nomin.")).toBe("Đất nổ mìn");
    expect(nameOfCode(cargo, "nomin")).toBe("Đất nổ mìn");
  });
  it("mã ngắn không nhầm với mã dài chứa nó; không tra ra thì giữ nguyên chữ nhập", () => {
    expect(nameOfCode(cargo, "Nomin.CN")).toBe("Đất nổ mìn công nghệ (làm đường)");
    expect(nameOfCode(areas, " ZZ ")).toBe("ZZ");
    expect(nameOfCode(areas, "")).toBe("");
  });
  it("tra bản ghi theo mã để lấy thông tin kèm (nhóm vỉa, nhóm khu vực)", () => {
    const pts = [{ code: "11.NCS", name: "11.NCS", seamGroupName: "PA-11" }];
    expect(findByCode(pts, "11.ncs")?.seamGroupName).toBe("PA-11");
    expect(findByCode(areas, "")).toBeUndefined();
  });
});

describe("resolveBadge — Thẻ lương lấy từ danh mục nhân viên (lỗi: ô chứa họ tên \"Hoàng Anh Dũng\")", () => {
  const users = [
    { salaryCode: "8910", username: "nv8910", fullName: "Nguyễn Tiến Dũng" },
    { salaryCode: "8904", username: "nv8904", fullName: "Đỗ Mạnh Sơn" },
    { salaryCode: "7001", username: "nv7001", fullName: "Hoàng Anh Dũng" },
    { salaryCode: "7002", username: "nv7002", fullName: "Trần Văn A" },
    { salaryCode: "7003", username: "nv7003", fullName: "Trần Văn A" },
  ];
  it("số thẻ / tên đăng nhập / 'số thẻ - họ tên' → số thẻ", () => {
    expect(resolveBadge(users, "8910")).toBe("8910");
    expect(resolveBadge(users, "nv8904")).toBe("8904");
    expect(resolveBadge(users, "8904 - Đỗ Mạnh Sơn")).toBe("8904");
  });
  it("họ tên DUY NHẤT → số thẻ (không phân biệt hoa/thường, dấu cách thừa)", () => {
    expect(resolveBadge(users, "Hoàng Anh Dũng")).toBe("7001");
    expect(resolveBadge(users, "  hoàng  anh dũng ")).toBe("7001");
  });
  it("họ tên TRÙNG nhiều người → không đoán (giữ nguyên để báo lỗi)", () => {
    expect(resolveBadge(users, "Trần Văn A")).toBe("Trần Văn A");
  });
  it("không có ai / rỗng", () => {
    expect(resolveBadge(users, "Không Ai")).toBe("Không Ai");
    expect(resolveBadge(users, "")).toBe("");
  });
});

// 2026-12-01: trường Ca xe (Vận tải) chỉ nhận 1/2/3, đứng ngay trước "Xe bổ túc"
describe("Ca xe (Vận tải)", () => {
  it("chuẩn hoá giá trị gõ/dán về 1/2/3", () => {
    expect(normVehicleShift("2")).toBe("2");
    expect(normVehicleShift("Ca 3")).toBe("3");
    expect(normVehicleShift("ca1")).toBe("1");
    expect(normVehicleShift("2.0")).toBe("2");
    expect(normVehicleShift("II")).toBe("2");
    expect(normVehicleShift(3)).toBe("3");
    expect(normVehicleShift("")).toBe("");
    expect(normVehicleShift(undefined)).toBe("");
  });
  it("giá trị ngoài 1/2/3 trả null (để báo lỗi, không âm thầm bỏ)", () => {
    expect(normVehicleShift("4")).toBeNull();
    expect(normVehicleShift("0")).toBeNull();
    expect(normVehicleShift("abc")).toBeNull();
    expect(normVehicleShift("1.5")).toBeNull();
  });
  it("cột Ca xe đứng ngay trước Xe bổ túc trong thứ tự cột dán", () => {
    const keys = TRANSPORT_FIELDS.map((f) => f.key);
    expect(keys.indexOf("vehicleShift")).toBe(keys.indexOf("isTraineeVehicle") - 1);
  });
});
