import { describe, expect, it } from "vitest";
import { headerKind, measureKind, roundScale, roundedFormat } from "../src/modules/report/reportRound";
import { fmtCross } from "../src/modules/report/stat/crossForm";
import { fmtQty } from "../src/modules/report/conveyor/chiTieuLogic";
import { cellFormat, formatValue } from "../src/modules/report/sheet/sheetModel";
import vt1 from "../src/modules/report/sheet/models/NLTH-QTNL-VT1.json";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";

describe("làm tròn ở Đầu báo cáo: số lượng nguyên, Cung độ 3 số lẻ, hệ số giữ lẻ", () => {
  it("trường báo cáo động", () => {
    expect(roundScale(measureKind("totalTon"), 3)).toBe(0);
    expect(roundScale(measureKind("fuelCurrentNorm"), 4)).toBe(0); // lít
    expect(roundScale(measureKind("avgDistance"), 3)).toBe(3);
    expect(roundScale(measureKind("routeDistanceKm"), 3)).toBe(3);
    for (const id of ["densityUsed", "fuelNormSeasonal", "fuelCoalCnNkFactor", "modelUsed", "apHsTon"]) expect(measureKind(id)).toBe("keep");
  });
  it("tiêu đề cột của biểu dạng tờ", () => {
    expect(headerKind("C. độ")).toBe("distance");
    expect(headerKind("Cung độ BQ (Km)")).toBe("distance");
    for (const t of ["% TH", "% So ĐM", "Hệ số NLĐM hiện hành", "Lít/1000 tkm theo NLĐM", "Tỷ lệ (%)", "Giờ PV (lít/giờ)"]) expect(headerKind(t)).toBe("keep");
    for (const t of ["TỔNG NLĐM HSĐC (CTY)", "5% bổ sung dầu mưa (TK) lít", "TH-ĐM", "Tkm"]) expect(headerKind(t)).toBeNull();
  });
  it("định dạng và hiển thị", () => {
    expect(formatValue(744.198, roundedFormat("#,##0.000", "qty"))).toBe("744");
    expect(formatValue(1084.72, roundedFormat(undefined, "qty"))).toBe("1.085");
    expect(formatValue(2.3, roundedFormat("#,##0", "distance"))).toBe("2,300");
    expect(formatValue(44.5, roundedFormat('_(* #,##0.00_);_(* (#,##0.00);_(* "-"??_);_(@_)', "qty"))).toBe("45");
    expect(roundedFormat("0.00%", "qty")).toBe("0.00%");
    expect(fmtCross(1234.6, 0)).toBe("1.235");
    expect(fmtCross(2.5, 3)).toBe("2,500");
    expect(fmtQty(12.4, "Tấn")).toBe("12");
    expect(fmtQty(2.5, "Km")).toBe("2,500");
  });
  it("biểu nghiệm thu nhiên liệu VT1: cột C.độ 3 số lẻ, % TH giữ lẻ, cột khác nguyên, đầu biểu giữ nguyên", () => {
    const m = vt1 as unknown as SheetModel;
    const r = m.dataStart;
    expect(formatValue(2.5, cellFormat(m, r, 5, "#,##0.00"))).toBe("2,500");
    expect(formatValue(98.75, cellFormat(m, r, 38, "#,##0.00"))).toBe("98,75");
    expect(formatValue(1234.56, cellFormat(m, r, 33, "#,##0.00"))).toBe("1.235");
    expect(cellFormat(m, 2, 5, "#,##0.00")).toBe("#,##0.00");
  });
});
