import { describe, expect, it } from "vitest";
import { toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { buildPxvt04, pxvt04Layout, shiftCounts } from "../src/modules/report/stat/pxvt04";

const raw = (keys: string[], values: number[]) => ({ keys, values });

describe("Mẫu 04A / 04B đúng bố cục Excel (VT1-STK / VT1-STĐ)", () => {
  it("tiêu đề 4 tầng: Đất đá › nhóm › mã 4a › đơn vị; mỗi cột số một ô, không cột lạc", () => {
    const l = pxvt04Layout();
    expect(l.cols).toHaveLength(l.width - 3);
    const at = (r: number, c: number) => l.heads.find((h) => h.r === r && h.c === c);
    expect(l.heads.filter((h) => h.r === 1 && h.c <= 3).map((h) => [h.text, h.rs])).toEqual([["TT", 4], ["Số hiệu xe", 4], ["Chủng loại xe", 4]]);
    expect([at(2, 4)!.text, at(2, 4)!.cs, at(3, 4)!.text, at(4, 4)!.text, at(4, 5)!.text, at(4, 6)!.text]).toEqual(["Đất HSB", 3, "Dat HSB", "m3", "tấn", "Tkm"]);
    // Đất ướt CN chỉ có m3, tấn như Excel
    const uotCn = l.heads.find((h) => h.r === 2 && h.text === "Đất ướt CN")!;
    expect(uotCn.cs).toBe(2);
    // các tầng 3 và 4 phủ đủ mọi cột số của nhóm đất, than
    const covered = (r: number) => new Set(l.heads.filter((h) => h.r === r).flatMap((h) => Array.from({ length: h.cs }, (_, i) => h.c + i)));
    expect(covered(4).size).toBeGreaterThanOrEqual(l.width - 3 - 4);
    expect(l.heads.find((h) => h.text === "Đất đá")!.cs).toBeGreaterThan(30);
    expect(l.heads.slice(-4).map((h) => [h.text, h.rs])).toEqual([["Tổng tấn", 4], ["Tổng Tkm", 4], ["Cung độ BQ (km)", 4], ["Ca xe", 4]]);
  });

  it("mỗi số xe một dòng phẳng; Cộng:, Tổng và từng chủng loại xe ở dưới; số TĐ dùng độ đo surveyM3/Ton/Tkm", () => {
    for (const [id, m] of [["KT-04A", ["totalM3", "totalTon", "totalTkm"]], ["04B", ["surveyM3", "surveyTon", "surveyTkm"]]] as const) {
      const s = KT_SPECS[id];
      expect(s.measures).toEqual(m);
      expect(s.groupDim).toBe("vehicleTypeRankGroupKey");
      expect(s.unitDim).toBe("vehicleUnitCode");
      const { lines } = toLines(s, [
        // keys: chủng loại xe, số xe, Đất/Than, sản phẩm, 4a — values: m3, tấn, Tkm
        raw(["CAT773E_C", "CAT-107", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "dat hsb"], [10, 26, 100]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "PCMB"], [5, 13, 50]),
        raw(["CAT777E_C", "CAT-120", "Than", "Than_SX", "ThanSX"], [0, 70, 300]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "D.la"], [999, 999, 999]), // 4a ngoài mẫu: như Excel, không vào cột / tổng
      ]);
      const { layout, rows } = buildPxvt04(lines, m as unknown as [string, string, string]);
      expect(rows.map((r) => [r.kind, r.no, r.label, r.type])).toEqual([
        ["vehicle", "1", "CAT-106", "CAT773E_C"], ["vehicle", "2", "CAT-107", "CAT773E_C"], ["vehicle", "3", "CAT-120", "CAT777E_C"],
        ["sum", "", "Cộng:", ""], ["total", "", "", "Tổng"], ["type", "", "", "CAT773E_C"], ["type", "", "", "CAT777E_C"],
      ]);
      const idx = (key: string, measure?: string) => layout.cols.findIndex((c) => c.key === key && c.measure === measure);
      const v106 = rows[0].cells;
      expect([v106[idx("Dat HSB", "m3")], v106[idx("PCMB", "m3")], v106[idx("tongdat", "m3")]]).toEqual([10, 5, 15]);
      const tot = rows[4].cells;
      expect([tot[idx("tongdat", "m3")], tot[idx("ThanSX", "ton")], tot[idx("tongtan")], tot[idx("tongtkm")]]).toEqual([115, 70, 369, 1450]);
      expect(tot[idx("cungdo")]).toBeCloseTo(1450 / 369, 6);
      expect(tot[idx("caxe")]).toBeNull();
      expect(rows[3].cells).toEqual(rows[4].cells);
    }
  });

  it("đá bunke và đất đổ bồi trộn bùn: m3, tấn vào Đất công nghệ; Tkm vào Đất HSB (công thức Excel)", () => {
    const s = KT_SPECS["KT-04A"];
    const { lines } = toLines(s, [
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Dat.CN"], [50, 130, 400]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "DaBunKe"], [10, 25, 70]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Dat.dbtb"], [5, 12, 30]),
    ]);
    const { layout, rows } = buildPxvt04(lines, ["totalM3", "totalTon", "totalTkm"]);
    const idx = (key: string, measure: string) => layout.cols.findIndex((c) => c.key === key && c.measure === measure);
    const v = rows[0].cells;
    expect((["m3", "ton", "tkm"] as const).map((m) => v[idx("Dat HSB", m)])).toEqual([100, 260, 1100]);
    expect((["m3", "ton", "tkm"] as const).map((m) => v[idx("Dat.CN", m)])).toEqual([65, 167, 400]);
    expect((["m3", "ton", "tkm"] as const).map((m) => v[idx("tongdat", m)])).toEqual([165, 427, 1500]);
  });

  it("Ca xe theo Báo cáo Ca xe: mỗi (ngày, ca) có chuyến là 1 ca; dòng Cộng và chủng loại cộng theo xe", () => {
    const line = (vehicle: string, day: string, shift: string) => ({ keys: [vehicle, day, shift] });
    const shifts = shiftCounts([line("CAT-106", "01", "1"), line("CAT-106", "01", "2"), line("CAT-106", "02", "1"), line("CAT-120", "01", "1"), line("CAT-999", "01", "1")]);
    expect(shifts!.get("CAT-106")).toBe(3);
    const s = KT_SPECS["KT-04A"];
    const { lines } = toLines(s, [
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "PCMB"], [5, 13, 50]),
      raw(["CAT777E_C", "CAT-120", "Than", "Than_SX", "ThanSX"], [0, 70, 300]),
    ]);
    const { layout, rows } = buildPxvt04(lines, ["totalM3", "totalTon", "totalTkm"], shifts);
    const ca = layout.cols.findIndex((c) => c.key === "caxe");
    expect(rows.map((r) => r.cells[ca])).toEqual([3, 1, 4, 4, 3, 1]);
    expect(shiftCounts([{ keys: ["__TRUNCATED__"] }])).toBeNull();
  });

  it("không có chuyến nào thì không có dòng", () => {
    expect(buildPxvt04([], ["a", "b", "c"]).rows).toEqual([]);
  });
});
