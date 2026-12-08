import { describe, expect, it } from "vitest";
import { findByCode, resolveCatalog } from "../src/modules/dataentry/shared/smartEntryLogic";

// 2026-12-08 (chủ dự án: "bạn phải tra theo mã chứ, mã là duy nhất. tất cả danh mục nhập liệu luôn tra theo mã. tên mang tính
// hiển thị cho dễ nhớ"): mã là khoá; tên chỉ dùng khi DUY NHẤT — không bao giờ lấy "mục đầu tiên trùng tên".
const cargo = [
  { id: 372, code: "SPNT_UOT.VIA", name: "Đất đá lẫn than vỉa" },
  { id: 222, code: "ĐĐLT.VIA", name: "Đất đá lẫn than vỉa" },
  { id: 302, code: "NK1.", name: "Than vỉa nguyên khai" },
  { id: 277, code: "NKSXLĐ.", name: "Than vỉa nguyên khai" },
  { id: 9, code: "DAT", name: "Đất" },
];

describe("tra danh mục theo mã", () => {
  it("mã đúng y → đúng mục, kể cả khi trùng tên với mục khác", () => {
    expect(resolveCatalog(cargo, "ĐĐLT.VIA")?.id).toBe(222);
    expect(resolveCatalog(cargo, "NKSXLĐ.")?.id).toBe(277);
    expect(findByCode(cargo, "đđlt.via")?.id).toBe(222);
  });
  it("tên trùng → không đoán (trước lấy mục đầu → lưu nhầm SPNT_UOT.VIA)", () => {
    expect(findByCode(cargo, "Đất đá lẫn than vỉa")).toBeUndefined();
    expect(resolveCatalog(cargo, "Than vỉa nguyên khai")).toBeUndefined();
  });
  it("tên duy nhất vẫn nhận; mã số (id) form gửi vẫn nhận", () => {
    expect(resolveCatalog(cargo, "Đất")?.id).toBe(9);
    expect(resolveCatalog(cargo, "222")?.code).toBe("ĐĐLT.VIA");
  });
});
