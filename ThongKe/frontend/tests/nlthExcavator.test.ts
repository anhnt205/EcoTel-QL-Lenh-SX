import { describe, expect, it } from "vitest";
import { defaultSourcesFor } from "../src/modules/report/sheet/sheetSources";

describe("NLTH máy xúc = NL sử dụng của báo cáo máy xúc (Thống kê sản lượng)", () => {
  const nlth = (key: string) => defaultSourcesFor(key).items.filter((s) => s.measure === "fuelExcavator");

  it("Ctr KT1: cột TỔNG NLTH (38) từng máy xúc; Ctr KT3: cột 22; Ctr KT2 (máy điện) không có cột NLTH", () => {
    const kt1 = nlth("NTNL-CTR-KT1");
    expect(kt1.every((s) => s.col === 38)).toBe(true);
    expect(kt1.find((s) => s.row === 14)?.filters).toMatchObject({ excavatorUnits: ["CTKT1"], excavators: ["P9", "P9."] });
    expect(nlth("NTNL-CT-KT3").every((s) => s.col === 22)).toBe(true);
    expect(nlth("NTNL-CTR-KT2")).toHaveLength(0); // trước 2026-12-23 đặt nhầm vào cột H (Dầu nhờn VH)
  });

  it("Tổng hợp + DNMM (từ 2026-12-23): không còn nguồn cố định theo hàng — số lấy từ bản đã lưu của các biểu đơn vị (tongHop.ts)", () => {
    expect(defaultSourcesFor("NTNL-TONG-HOP-DNMM").items).toHaveLength(0);
  });
});
