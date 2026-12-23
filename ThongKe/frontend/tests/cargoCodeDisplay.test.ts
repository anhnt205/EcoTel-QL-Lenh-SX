import { describe, expect, it } from "vitest";
import { cleanPivot, DEFAULT_PIVOT, DYNAMIC_HIDDEN_DIMS, SOAT_CD_PIVOT } from "../src/modules/report/conveyor/dynamicLogic";
import { buildCross, toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";

// 2026-12-23 (chủ dự án): "tất cả cột chủng loại hàng bạn đổ theo mã — user quen dùng mã rồi"
describe("chủng loại hàng hiển thị theo mã", () => {
  it("báo cáo động: mặc định + Soát CĐ gom theo mã; bản đã lưu theo tên được đổi sang mã, lọc tên đã chọn giữ nguyên", () => {
    expect(DEFAULT_PIVOT.rows).toContain("cargoTypeCode");
    expect(SOAT_CD_PIVOT.rows).toContain("cargoTypeCode");
    expect(DYNAMIC_HIDDEN_DIMS).toEqual(["cargoType"]);
    const old = cleanPivot({ rows: ["day", "cargoType"], filters: { cargoType: [], vehicle: ["X1"] }, measures: ["tripCount"] });
    expect(old.rows).toEqual(["day", "cargoTypeCode"]);
    expect(old.filters).toEqual({ cargoTypeCode: [], vehicle: ["X1"] });
    const named = cleanPivot({ rows: ["cargoType"], filters: { cargoType: ["Đất nổ mìn"] }, measures: [] });
    expect(named.filters).toEqual({ cargoType: ["Đất nổ mìn"] }); // máy chủ vẫn lọc đúng theo tên
  });

  it("biểu KT: cột / dòng chủng loại hàng hiện mã, phân loại chuyến vẫn theo tên", () => {
    const codes = { "Đất nổ mìn": "Nomin.", "Than nguyên khai": "TNK" };
    const byCargoCol = Object.values(KT_SPECS).filter((x) => x.colDim === "cargoType" && !x.sectionOf);
    expect(byCargoCol.length).toBeGreaterThan(0);
    for (const s of byCargoCol) {
      const width = (s.groupDim ? 1 : 0) + 1 + (s.splitClass ? 1 : 0) + 1 + (s.extraDims?.length ?? 0);
      const keys = (cls: string, cargo: string) => {
        const k: string[] = [];
        if (s.groupDim) k.push("G1");
        k.push("R1");
        if (s.splitClass) k.push(cls);
        k.push(cargo);
        while (k.length < width) k.push("");
        return k;
      };
      const { lines } = toLines(s, [{ keys: keys("Đất", "Đất nổ mìn"), values: s.measures.map(() => 5) }]);
      const t = buildCross(s, lines, false, codes);
      const heads = t.columns.flatMap((c) => [c.h1, c.h2, c.h3]);
      expect(heads, s.id).not.toContain("Đất nổ mìn");
    }
    const b4 = Object.values(KT_SPECS).find((x) => x.rowDim === "cargoType" && !x.rowOf && !x.sectionOf);
    if (b4) {
      const width = (b4.groupDim ? 1 : 0) + 1 + (b4.splitClass ? 1 : 0) + 1 + (b4.extraDims?.length ?? 0);
      const k = [...(b4.groupDim ? ["G1"] : []), "Than nguyên khai", ...(b4.splitClass ? ["Than"] : []), "C1"];
      while (k.length < width) k.push("");
      const t = buildCross(b4, toLines(b4, [{ keys: k, values: b4.measures.map(() => 1) }]).lines, false, codes);
      expect(t.rows.map((r) => r.label).join("|"), b4.id).not.toContain("Than nguyên khai");
    }
  });
});
