import { describe, expect, it } from "vitest";
import { excavatorSummary, type CrossLine } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";

const line = (excavator: string, cls: string, v: Record<string, number>, row = "xe1"): CrossLine => ({ group: "1", row, cls, col: "x", v, x: { excavator } });

describe("Mẫu 03A: tổng hợp theo máy xúc ở cuối biểu", () => {
  it("cộng số chuyến, m3 + tkm đất, tấn + tkm than theo từng máy xúc, dòng cuối là tổng cộng (số Thống kê — 2026-12-28)", () => {
    const rows = excavatorSummary([
      line("P18", "Đất", { tripCount: 3, totalM3: 90, totalTkm: 400 }),
      line("P18", "Đất", { tripCount: 2, totalM3: 60, totalTkm: 250 }, "xe2"),
      line("P18", "Than", { tripCount: 1, totalTon: 40, totalTkm: 100 }),
      line("P9", "Đất", { tripCount: 4, totalM3: 120, totalTkm: 500 }),
      line("", "Than", { tripCount: 1, totalTon: 10, totalTkm: 30 }),
    ]);
    expect(rows.map((r) => r.label)).toEqual(["P9", "P18", "Không ghi máy xúc (bốc tại bãi, sàng)", "Tổng cộng"]);
    expect(rows[1].cells).toEqual([6, 150, 650, 40, 100, 750]); // chuyến, m3, tkm đất, tấn, tkm than, tổng tkm
    expect(rows[3].total).toBe(true);
    expect(rows[3].cells).toEqual([11, 270, 1150, 50, 130, 1280]);
  });

  it("không có dòng nào thì không có bảng; biểu 03A bật tính năng này, các biểu khác thì không", () => {
    expect(excavatorSummary([])).toEqual([]);
    expect(KT_SPECS["KT-03A"].excavatorSummary).toBe(true);
    expect(KT_SPECS["KT-B1"].excavatorSummary).toBeUndefined();
  });
});
