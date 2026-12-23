import { describe, it, expect } from "vitest";
import { loadStatusToLevel, rodaLabel, isRodaStatus, LOAD_STATUS_OPTIONS, LOAD_COLUMN_LABEL, LOAD_FULL } from "../src/modules/dataentry/shared/constants";
import { parseLoadStatus } from "../src/modules/dataentry/shared/smartEntryLogic";

// 2026-12-03 — mức tải: Đủ tải (mặc định) / Roda(2/3T) / Khác; Roda và 2/3T gộp một lựa chọn RODA_2_3.
describe("Mức tải Roda(2/3T)", () => {
  it("danh sách lựa chọn + tiêu đề cột", () => {
    expect(LOAD_STATUS_OPTIONS.map((o) => o.value)).toEqual(["Đủ tải", "Roda(2/3T)", "Khác"]);
    expect(LOAD_COLUMN_LABEL).toBe("Roda(2/3T); Khác");
  });
  it("lựa chọn → gửi máy chủ", () => {
    expect(loadStatusToLevel("Đủ tải")).toEqual({ loadLevelType: "FULL_LOAD", loadLevelCustomValue: null });
    for (const s of ["Roda(2/3T)", "Roda", "Roda (2/3)", "2/3T", "roda (2/3t)"]) {
      expect(loadStatusToLevel(s)).toEqual({ loadLevelType: "RODA_2_3", loadLevelCustomValue: null });
    }
    expect(loadStatusToLevel("Khác", " 1 / 2 ")).toEqual({ loadLevelType: "OTHER", loadLevelCustomValue: "1/2" });
  });
  // 2026-12-20 (chủ dự án: "nếu để trống roda khi nhập thì nghĩa là đủ tải"): trống = Đủ tải ở mọi đường nhập
  it("để trống = Đủ tải", () => {
    for (const s of [undefined, null, "", "   "]) {
      expect(loadStatusToLevel(s)).toEqual({ loadLevelType: "FULL_LOAD", loadLevelCustomValue: null });
      expect(parseLoadStatus(s ?? "")).toEqual({ loadStatus: LOAD_FULL, loadStatusNote: "" });
    }
  });
  it("máy chủ → nhãn", () => {
    expect(rodaLabel(null)).toBe("Roda(2/3T)");
    expect(rodaLabel("2/3T")).toBe("Roda(2/3T)");
    expect(isRodaStatus("Roda(2/3T)")).toBe(true);
    expect(isRodaStatus("2/3")).toBe(false);
    expect(isRodaStatus("Khác")).toBe(false);
  });
});

// 2026-12-03 — cột "Người nhập chuyến" dạng "thẻ lương - Tên"
import { enteredByLabel } from "../src/modules/dataentry/shared/constants";
describe("Người nhập chuyến", () => {
  it("thẻ lương - Tên; chuyến cũ trống", () => {
    expect(enteredByLabel("5769", "Lê Văn Thắng")).toBe("5769 - Lê Văn Thắng");
    expect(enteredByLabel(null, "Lê Văn Thắng")).toBe("Lê Văn Thắng");
    expect(enteredByLabel(null, null)).toBe("");
  });
});

// 2026-12-03 — chọn chuyến của người khác thì làm mờ Chỉnh sửa / Xóa
import { lockedReasonFor } from "../src/modules/dataentry/shared/constants";
describe("Chỉ người nhập được sửa/xoá", () => {
  const rows = [
    { id: "1", canModify: true, enteredBy: "1234 - Tôi" },
    { id: "2", canModify: false, enteredBy: "5769 - Lê Văn Thắng" },
    { id: "3" }, // chuyến cũ chưa ghi người nhập
  ];
  it("chỉ chọn chuyến của mình / chuyến cũ → được sửa", () => {
    expect(lockedReasonFor(rows, new Set(["1", "3"]))).toBeUndefined();
    expect(lockedReasonFor(rows, new Set())).toBeUndefined();
  });
  it("có chuyến người khác → nêu tên người nhập", () => {
    expect(lockedReasonFor(rows, new Set(["1", "2"]))).toContain("5769 - Lê Văn Thắng");
  });
});

// 2026-12-03 — dán cả hàng Excel (không có cột NL sử dụng): Số thẻ phải vào đúng cột Thẻ lương
import { pasteColumnsFrom } from "../src/modules/dataentry/shared/constants";
describe("Dán Excel Vận tải — chỉ đổ vào cột nhập liệu", () => {
  const cols = ["year", "month", "day", "shift", "tripCount", "vehicleShift", "initialFuel", "finalFuel", "receivedFuel", "auto_fuelUsed", "operatorBadgeNo", "auto_operatorName"].map((key) => ({ key }));
  it("hàng Excel: Ngày … Gado lĩnh, Số thẻ, Tên", () => {
    const excelRow = ["1", "1", "4", "1", "480", "510", "350", "8857", "Lê Hải Năng"];
    const target = pasteColumnsFrom(cols, 2); // dán từ ô Ngày
    const got = Object.fromEntries(excelRow.map((v, j) => [target[j]?.key, v]));
    expect(got.receivedFuel).toBe("350");
    expect(got.operatorBadgeNo).toBe("8857");
    expect(got.auto_fuelUsed).toBeUndefined();
    expect(got.auto_operatorName).toBeUndefined(); // cột Tên thừa sau Số thẻ → bỏ (cột Nhân viên tự tra theo thẻ)
  });
});

describe("Dán Excel Khai thác — cột tự tính (kind auto) không chiếm chỗ", () => {
  it("bỏ a_floorGroup / a_model khi dán", () => {
    const cols = [{ key: "excavationBench" }, { key: "a_floorGroup", kind: "auto" }, { key: "cargoType" }, { key: "a_model", kind: "auto" }, { key: "tripCount" }];
    expect(pasteColumnsFrom(cols, 0).map((c) => c.key)).toEqual(["excavationBench", "cargoType", "tripCount"]);
  });
});

// 2026-12-23 (chủ dự án: "nếu user paste vào, để trống thì cũng nhận là đủ tải hoặc d, còn nếu ghi là r hoặc Roda thì nhận là Roda")
import { pasteCellApplies } from "../src/modules/dataentry/shared/constants";
describe("dán vào cột Roda(2/3T); Khác", () => {
  it("ô trống của cột Roda vẫn ghi đè (= Đủ tải), ô trống cột khác giữ nguyên số đang có", () => {
    expect(pasteCellApplies("load", "")).toBe(true);
    expect(parseLoadStatus("")).toEqual({ loadStatus: LOAD_FULL, loadStatusNote: "" });
    expect(pasteCellApplies("combo", "")).toBe(false);
    expect(pasteCellApplies(undefined, "")).toBe(false);
    expect(pasteCellApplies("combo", "P9")).toBe(true);
  });
  it("d / D / đ / Đủ tải = Đủ tải; r / R / Roda / RODA = Roda(2/3T)", () => {
    for (const s of ["d", "D", "đ", "Đủ tải"]) expect(parseLoadStatus(s).loadStatus).toBe(LOAD_FULL);
    for (const s of ["r", "R", "Roda", "RODA", "roda(2/3t)"]) expect(parseLoadStatus(s).loadStatus).toBe("Roda(2/3T)");
  });
});
