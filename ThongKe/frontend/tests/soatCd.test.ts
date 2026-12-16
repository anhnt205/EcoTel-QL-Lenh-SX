import { describe, expect, it } from "vitest";
import { buildPivot, cleanPivot, SOAT_CD_PIVOT, type PivotFields, type PivotLine } from "@/modules/report/conveyor/dynamicLogic";

const fields: PivotFields = {
  dims: SOAT_CD_PIVOT.rows.map((id) => ({ id, label: id })),
  measures: [{ id: "tripCount", label: "Số chuyến", scale: 0 }],
};
const line = (k: string[], n: number): PivotLine => ({ keys: k, values: [n] });

describe("biểu Soát CĐ (bảng gom phẳng như file so_t_cd.xlsx)", () => {
  it("bố cục sẵn: máy xúc → ca → … → chênh cao thanh toán, cộng số chuyến, bộ lọc Ngày/Số xe/PXVT/Khu vực", () => {
    expect(SOAT_CD_PIVOT.rows.slice(0, 3)).toEqual(["excavator", "shift", "loadingPoint"]);
    expect(SOAT_CD_PIVOT.rows.slice(-3)).toEqual(["routeKm", "routeLiftM", "fuelPaymentLift"]);
    expect(SOAT_CD_PIVOT.measures).toEqual(["tripCount"]);
    expect(Object.keys(SOAT_CD_PIVOT.filters)).toEqual(["day", "vehicle", "vehicleUnitCode", "area"]);
  });
  it("noSubtotals: không chèn dòng 'Tổng …' giữa các nhóm, vẫn có Tổng cộng; lưu rồi đọc lại giữ cờ", () => {
    const keys = (a: string, b: string) => [a, b, "", "", "", "", "", "", "", ""];
    const lines = [line(keys("U5.", "1"), 3), line(keys("U5.", "2"), 4), line(keys("U7.", "1"), 5)];
    const flat = buildPivot(lines, SOAT_CD_PIVOT, fields);
    expect(flat.rows.map((r) => r.kind)).toEqual(["leaf", "leaf", "leaf", "grand"]);
    expect(flat.rows[3].values[0]).toBe(12);
    const withSub = buildPivot(lines, { ...SOAT_CD_PIVOT, noSubtotals: false }, fields);
    expect(withSub.rows.some((r) => r.kind === "subtotal")).toBe(true);
    expect(cleanPivot(JSON.parse(JSON.stringify(SOAT_CD_PIVOT))).noSubtotals).toBe(true);
    expect(cleanPivot({ rows: ["excavator"], measures: ["tripCount"], filters: {} })).not.toHaveProperty("noSubtotals");
  });
});
