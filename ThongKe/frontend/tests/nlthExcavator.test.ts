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

  it("Tổng hợp + DNMM: cột I (9) theo máy xúc và theo nhóm; dòng 35 để công thức mẫu; id không trùng", () => {
    const c = defaultSourcesFor("NTNL-TONG-HOP-DNMM");
    const fuel = c.items.filter((s) => s.col === 9);
    expect(fuel.find((s) => s.row === 21)).toMatchObject({ measure: "fuelExcavator", filters: { excavators: ["P9", "P9."] } });
    expect(fuel.some((s) => s.row === 35)).toBe(false);
    expect(fuel.find((s) => s.row === 18)?.formula).toBe("SUM(I19:I22)");
    expect(new Set(c.items.map((s) => s.id)).size).toBe(c.items.length);
  });
});
