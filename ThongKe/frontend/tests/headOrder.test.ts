import { describe, expect, it } from "vitest";
import { orderGroupItems } from "../src/modules/report/headOrder";

describe("thứ tự biểu trong nhóm (2026-12-23)", () => {
  it("Biên bản nghiệm thu nhiên liệu Khai thác: STTT, Khoan, CKCĐ, KT1, KT2, KT3, quyết toán; biểu khác giữ chỗ", () => {
    // thứ tự theo id trên máy chủ
    const byId = ["NTNL-CTR-STTT", "NTNL-CTR-KT2", "NTNL-CT-KHOAN", "NTNL-CT-KT3", "NTNL-CKCD", "NTNL-TONG-HOP-DNMM", "NTNL-CTR-KT1"];
    expect(orderGroupItems(byId, (c) => c)).toEqual(["NTNL-CTR-STTT", "NTNL-CT-KHOAN", "NTNL-CKCD", "NTNL-CTR-KT1", "NTNL-CTR-KT2", "NTNL-CT-KT3", "NTNL-TONG-HOP-DNMM"]);
    expect(orderGroupItems(["X", "NTNL-CTR-KT1", "Y", "NTNL-CTR-STTT"], (c) => c)).toEqual(["X", "NTNL-CTR-STTT", "Y", "NTNL-CTR-KT1"]);
  });
  it("Biên bản nghiệm thu nhiên liệu Vận tải: sản lượng, ngày mưa, trắc địa, VT1-4-5-6-9, quyết toán", () => {
    const byId = ["NLTH-QTNL-VT5", "NLTH-QTNL-VT1", "NLTH-SAN-LUONG", "NLTH-HS-NGAY-MUA", "NLTH-QTNL-VT9", "NLTH-THNL-NGTHU", "NLTH-CHENH-LECH-TDIA", "NLTH-QTNL-VT6", "NLTH-QTNL-VT4"];
    expect(orderGroupItems(byId, (c) => c)).toEqual([
      "NLTH-SAN-LUONG", "NLTH-HS-NGAY-MUA", "NLTH-CHENH-LECH-TDIA", "NLTH-QTNL-VT1", "NLTH-QTNL-VT4", "NLTH-QTNL-VT5", "NLTH-QTNL-VT6", "NLTH-QTNL-VT9", "NLTH-THNL-NGTHU",
    ]);
  });
});
