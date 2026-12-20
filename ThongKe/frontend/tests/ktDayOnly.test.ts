import { describe, expect, it } from "vitest";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { buildCross, type CrossLine } from "../src/modules/report/stat/crossForm";

describe("Biểu 3A (Mẫu 03A-PXVT-KT) — báo cáo ngày", () => {
  it("chỉ xem từng ngày: cả tháng ra hàng nghìn cột tuyến làm treo trình duyệt (2026-12-20)", () => {
    expect(KT_SPECS["KT-03A"].dayOnly).toBe(true);
  });
  it("dựng bảng 300 xe × 400 tuyến đủ nhanh (khoá tuyến tính một lần mỗi dòng)", () => {
    const lines: CrossLine[] = [];
    for (let v = 0; v < 300; v++)
      for (let r = 0; r < 8; r++) {
        const t = (v * 7 + r * 53) % 400;
        lines.push({ group: String((v % 3) + 1), row: `X${v}`, cls: "Đất", col: `CLH${t % 20}`, v: { tripCount: 2, totalM3: 30, totalTon: 0, totalTkm: 90 }, x: { loadingPoint: `V${t}`, loadFloor: "1", excavator: `M${t % 30}`, unloadingPoint: "B", routeKm: "3" } });
      }
    const t0 = performance.now();
    const table = buildCross(KT_SPECS["KT-03A"], lines);
    expect(table.columns.length).toBeGreaterThan(300);
    expect(performance.now() - t0).toBeLessThan(5000);
  });
});
