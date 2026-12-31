import { describe, expect, it } from "vitest";
import { toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { buildPxvt04, pxvt04Layout, shiftCounts } from "../src/modules/report/stat/pxvt04";

const raw = (keys: string[], values: number[]) => ({ keys, values });

describe("Mẫu 04A / 04B đúng bố cục Excel (VT1-STK / VT1-STĐ)", () => {
  it("tiêu đề 3 tầng: Đất đá › nhóm › đơn vị (không có hàng mã 4a); mỗi cột số một ô, không cột lạc", () => {
    const l = pxvt04Layout();
    expect(l.cols).toHaveLength(l.width - 3);
    const at = (r: number, c: number) => l.heads.find((h) => h.r === r && h.c === c);
    expect(l.heads.filter((h) => h.r === 1 && h.c <= 3).map((h) => [h.text, h.rs])).toEqual([["TT", 3], ["Số hiệu xe", 3], ["Chủng loại xe", 3]]);
    expect([at(2, 4)!.text, at(2, 4)!.cs, at(3, 4)!.text, at(3, 5)!.text]).toEqual(["Đất HSB", 2, "m3", "Tkm"]);
    // đúng phần hiện của Excel: đất chỉ m3 + Tkm, ẩn "đất đá trôi" và "Tổng tấn"
    expect(l.heads.map((h) => h.text).filter((x) => ["Dat HSB", "Bun SX", "D.uot", "PA", "ThanSX", "D.troi"].includes(x))).toEqual([]);
    expect(l.heads.find((h) => h.r === 2 && h.text === "Đất ướt CN")!.cs).toBe(2);
    expect(l.cols.filter((c) => c.measure === "ton").map((c) => c.key)).toEqual(["ThanSX", "ThanCN"]);
    expect(l.heads.find((h) => h.text === "Đất đá")!.cs).toBe(24);
    expect(l.heads.slice(-3).map((h) => [h.text, h.rs])).toEqual([["Tổng Tkm", 3], ["Cung độ BQ (km)", 3], ["Ca xe", 3]]);
  });

  it("mỗi số xe một dòng phẳng; Tổng và từng chủng loại xe ở dưới (không có Cộng:); số TĐ dùng độ đo surveyM3/Ton/Tkm", () => {
    for (const [id, m] of [["KT-04A", ["totalM3", "totalTon", "totalTkm"]], ["04B", ["surveyM3", "surveyTon", "surveyTkm"]]] as const) {
      const s = KT_SPECS[id];
      expect(s.measures).toEqual(m);
      expect(s.groupDim).toBe("vehicleTypeRankGroupKey");
      expect(s.unitDim).toBe("vehicleUnitCode");
      const { lines } = toLines(s, [
        // keys: chủng loại xe, số xe, Đất/Than, sản phẩm, 4a — values: m3, tấn, Tkm
        raw(["CAT773E_C", "CAT-107", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "dat hsb"], [10, 26, 100]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "PCMB"], [3, 8, 30]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "GCĐ"], [2, 5, 20]),
        raw(["CAT777E_C", "CAT-120", "Than", "Than_SX", "ThanSX"], [0, 70, 300]),
        raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "D.la"], [999, 999, 999]), // 4a ngoài mẫu: như Excel, không vào cột / tổng
      ]);
      const { layout, rows } = buildPxvt04(lines, m as unknown as [string, string, string]);
      expect(rows.map((r) => [r.kind, r.no, r.label, r.type])).toEqual([
        ["vehicle", "1", "CAT-106", "CAT773E_C"], ["vehicle", "2", "CAT-107", "CAT773E_C"], ["vehicle", "3", "CAT-120", "CAT777E_C"],
        ["total", "", "", "Tổng"], ["type", "", "", "CAT773E_C"], ["type", "", "", "CAT777E_C"],
      ]);
      const idx = (key: string, measure?: string) => layout.cols.findIndex((c) => c.key === key && c.measure === measure);
      const v106 = rows[0].cells;
      expect([v106[idx("Dat HSB", "m3")], v106[idx("PCMB", "m3")], v106[idx("tongdat", "m3")]]).toEqual([10, 5, 15]);
      const [tot, cat773, cat777] = [rows[3].cells, rows[4].cells, rows[5].cells];
      expect([tot[idx("tongdat", "m3")], tot[idx("ThanSX", "ton")], tot[idx("tongtkm")]]).toEqual([115, 70, 1450]);
      expect([cat773[idx("tongdat", "m3")], cat773[idx("tongtkm")]]).toEqual([115, 1150]);
      expect([cat777[idx("ThanSX", "ton")], cat777[idx("tongtkm")]]).toEqual([70, 300]);
      expect(cat773[idx("cungdo")]).toBeCloseTo(1150 / 286, 6); // 13 tấn đất gia cố đường (PCMB, GCĐ) không vào số chia
      expect(cat773[idx("caxe")]).toBeNull();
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
    expect((["m3", "tkm"] as const).map((m) => v[idx("Dat HSB", m)])).toEqual([100, 1100]);
    expect((["m3", "tkm"] as const).map((m) => v[idx("Dat.CN", m)])).toEqual([65, 400]);
    expect((["m3", "tkm"] as const).map((m) => v[idx("tongdat", m)])).toEqual([165, 1500]);
    // cung độ vẫn chia cho tổng tấn (kể cả cột tấn ẩn)
    expect(v[layout.cols.findIndex((c) => c.key === "cungdo")]).toBeCloseTo(1500 / 427, 6);
  });

  it("Cung độ BQ không chia cho tấn của cột Đất CN gia cố đường, Tkm vẫn tính (như Excel)", () => {
    const s = KT_SPECS["KT-04A"];
    const { lines } = toLines(s, [
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "GCĐ"], [20, 50, 300]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "PCMB"], [10, 25, 100]),
    ]);
    const { layout, rows } = buildPxvt04(lines, ["totalM3", "totalTon", "totalTkm"]);
    expect(rows[0].cells[layout.cols.findIndex((c) => c.key === "cungdo")]).toBeCloseTo(1400 / 260, 6);
  });

  it("Bun.dbtb / DU.dbtb ở lại cột Bùn công nghệ / Đất ướt CN (không rơi khỏi biểu), cả bảng dòng xe lẫn cột của Mẫu 04A", () => {
    const s = KT_SPECS["KT-04A"];
    const { lines } = toLines(s, [
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Bun CN"], [10, 25, 70]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Bun.dbtb"], [5, 12, 30]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "D.uot CN"], [7, 18, 50]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "du.DBTB"], [3, 8, 20]),
    ]);
    const { layout, rows } = buildPxvt04(lines, ["totalM3", "totalTon", "totalTkm"]);
    const idx = (key: string, measure: string) => layout.cols.findIndex((c) => c.key === key && c.measure === measure);
    const v = rows[0].cells;
    expect([v[idx("Bun CN", "m3")], v[idx("D.uot CN", "m3")], v[idx("tongdat", "m3")]]).toEqual([15, 10, 25]);
    // Tkm của Bun.dbtb / DU.dbtb vào Đất HSB (file Excel), tổng Tkm không đổi
    expect([v[idx("Bun CN", "tkm")], v[idx("D.uot CN", "tkm")], v[idx("Dat HSB", "tkm")], v[idx("tongdat", "tkm")]]).toEqual([70, 50, 50, 170]);
    for (const [name, m3] of [["Bùn công nghệ", 15], ["Đất ướt CN", 10]] as const) {
      const col = s.columns!([]).find((c) => c.h2 === name && c.h3 === "m3")!;
      expect(lines.filter((l) => col.pick(l)).reduce((t, l) => t + l.v.totalM3, 0)).toBe(m3);
    }
  });

  it("Ca xe theo Báo cáo Ca xe:mỗi (ngày, ca) có chuyến là 1 ca; dòng chủng loại cộng theo xe", () => {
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
    expect(rows.map((r) => r.cells[ca])).toEqual([3, 1, 4, 3, 1]);
    expect(shiftCounts([{ keys: ["__TRUNCATED__"] }])).toBeNull();
  });

  it("không có chuyến nào thì không có dòng", () => {
    expect(buildPxvt04([], ["a", "b", "c"]).rows).toEqual([]);
  });
});

describe("Mẫu 4a: tiêu đề vẽ trên bảng HTML không bị lệch cột", () => {
  it("mỗi ô tiêu đề rơi đúng cột khai báo khi trình duyệt xếp lần lượt vào chỗ trống", () => {
    const layout = pxvt04Layout();
    const used = new Set<string>();
    for (const r of [1, 2, 3]) {
      let c = 1;
      for (const h of layout.heads.filter((x) => x.r === r)) {
        while (used.has(`${r}:${c}`)) c++;
        expect([h.text, h.r, c]).toEqual([h.text, h.r, h.c]);
        for (let i = 0; i < h.rs; i++) for (let j = 0; j < h.cs; j++) used.add(`${r + i}:${c + j}`);
        c += h.cs;
      }
    }
    for (const r of [1, 2, 3]) expect([...used].filter((k) => k.startsWith(`${r}:`)).length).toBe(layout.width);
  });
});
