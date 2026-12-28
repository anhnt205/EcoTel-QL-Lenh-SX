import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCross, crossDims, CROSS_SPECS, headerRows, toLines, type CrossSpec } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { GROUP_III, GROUP_IV, KT_OLD_SLUGS, KT_REPORTS } from "../src/modules/report/stat/ktReports";
import { ALL_STAT_REPORTS, hasData, slugOf, statBySlug, STAT_REPORTS } from "../src/modules/report/stat/statReports";

const backend = resolve(__dirname, "../../backend/src/main");
const pivot = readFileSync(resolve(backend, "java/com/ecotel/thong_ke_cao_son/service/PivotBuilderService.java"), "utf8");
const ids = (re: RegExp) => new Set([...pivot.matchAll(re)].map((m) => m[1]));
const DIMS = ids(/new Dim\("([A-Za-z0-9]+)"/g);
const MEASURES = ids(/new Measure\("([A-Za-z0-9]+)"/g);
const migDir = resolve(backend, "resources/db/migration");
const migrations = readdirSync(migDir).map((f) => readFileSync(resolve(migDir, f), "utf8")).join("\n");

const specOf = (id: string): CrossSpec => CROSS_SPECS[id] ?? KT_SPECS[id];
/** dòng máy chủ giả: keys theo crossDims(spec), values theo spec.measures */
const raw = (keys: string[], values: number[]) => ({ keys, values });

describe("Thư mục III / IV — biểu gửi Phòng Kế toán", () => {
  it("III = Biểu 1A…9 (3.1…3.10), IV = Biểu số 1…20 (4.1…4.14, bỏ 4.3 vì B3 đã gộp vào 4.1); 13 biểu Bảng 5 giữ nguyên; link cũ KT-3.x vẫn mở đúng biểu", () => {
    const g3 = KT_REPORTS.filter((r) => r.group === GROUP_III);
    const g4 = KT_REPORTS.filter((r) => r.group === GROUP_IV);
    expect(g3.map((r) => r.code)).toEqual(Array.from({ length: 10 }, (_, i) => `3.${i + 1}`));
    expect(g4.map((r) => r.code)).toEqual(["4.1", "4.2", "4.4", "4.6", "4.7", "4.8", "4.9", "4.10", "4.11", "4.12", "4.13", "4.14"]);
    expect(g3.length + g4.length).toBe(KT_REPORTS.length);
    expect(g3.map((r) => slugOf(r))).toEqual(["KT-1A", "KT-1B", "KT-2A", "KT-3A", "KT-4A", "KT-5A", "KT-6A", "KT-7B", "KT-8", "KT-9"]);
    expect(new Set(KT_REPORTS.map(slugOf)).size).toBe(KT_REPORTS.length);
    expect(STAT_REPORTS).toHaveLength(13);
    expect(ALL_STAT_REPORTS).toHaveLength(13 + 22);
    expect(statBySlug("kt-b20")?.name).toMatch(/Tổng hợp đất theo ngày/);
    expect(statBySlug("KT-3.10")?.name).toMatch(/Tổng hợp đất theo ngày/);
    for (const [old, now] of Object.entries(KT_OLD_SLUGS)) expect(statBySlug(old), old).toBe(statBySlug(now));
    expect(Object.values(KT_OLD_SLUGS).every((s) => statBySlug(s))).toBe(true);
    expect(statBySlug("HD9197-1.4")?.code).toBe("1.4");
    expect(KT_REPORTS.filter((r) => !hasData(r))).toEqual([]);
  });

  it("mọi biểu dựng theo mẫu có spec và chỉ dùng trường / cột số máy chủ Báo cáo động có", () => {
    for (const r of KT_REPORTS)
      for (const f of r.forms)
        if (f.kind === "cross") {
          const s = specOf(f.spec);
          expect(s, f.spec).toBeTruthy();
          for (const d of [...crossDims(s), s.unitDim, ...Object.keys(s.fixedFilters ?? {})]) expect(DIMS, `${f.spec}: ${d}`).toContain(d);
          for (const m of s.measures) expect(MEASURES, `${f.spec}: ${m}`).toContain(m);
        }
  });

  it("biểu mở ở mục Báo cáo cũ: mã có trong migration report_heads", () => {
    for (const r of KT_REPORTS) for (const f of r.forms) if (f.kind === "legacy") for (const c of f.codes) expect(migrations, c).toContain(`'${c}'`);
  });

  it("mã spec mới không trùng spec cũ (không đè biểu đã dựng)", () => {
    for (const id of Object.keys(KT_SPECS)) expect(CROSS_SPECS[id], id).toBeUndefined();
  });
});

describe("crossForm: trường phụ + cột tính thêm + nhãn", () => {
  it("1B: Đất tính m3, Than tính tấn; nhãn sản phẩm tiếng Việt", () => {
    const s = KT_SPECS["KT-1B"];
    expect(crossDims(s)).toEqual(["class", "product", "excavator"]);
    // values: totalM3, totalTon, surveyM3, surveyTon
    const { lines } = toLines(s, [raw(["Đất", "Dat_SX", "P14"], [100, 250, 98, 245]), raw(["Than", "Than_SX", "P14"], [10, 15, 9, 14])]);
    expect(lines.map((l) => [l.v.tk, l.v.td])).toEqual([[100, 98], [15, 14]]);
    const t = buildCross(s, lines);
    expect(t.rows.map((r) => r.label)).toEqual(["Đất (m3)", "Đất sản xuất", "Than (tấn)", "Than NK sản xuất", "Tổng cộng"]);
    expect(t.rows[1].cells.slice(0, 2)).toEqual([100, 98]);
  });

  it("3A: cột chủng loại hàng theo MÃ của chuyến — hai mã trùng tên thành hai cột, không lấy nhầm mã cũ", () => {
    const s = KT_SPECS["KT-03A"];
    expect(crossDims(s).at(-1)).toBe("cargoTypeCode");
    // shift, vehicle, class, cargoType, 6 trường tuyến, cargoTypeCode — values: tripCount, totalM3, totalTon, totalTkm
    const keys = (code: string) => ["1", "99", "Đất", "Bùn trộn", "V", "-195", "250", "P11.", "Băng tải.", "4.45", code];
    const { lines } = toLines(s, [raw(keys("B.TRON"), [2, 40, 100, 400]), raw(keys("DBTron"), [1, 20, 50, 200])]);
    expect(lines.map((l) => l.col)).toEqual(["B.TRON", "DBTron"]);
    expect(buildCross(s, lines).columns.filter((c) => c.tag === "route").map((c) => c.h1)).toEqual(["B.TRON", "DBTron"]);
    // bảng tên → mã của trang có hai mã cùng tên "Bùn trộn" cũng không được đè mã của chuyến
    expect(buildCross(s, lines, false, { "Bùn trộn": "B.TRON.cũ" }).columns.filter((c) => c.tag === "route").map((c) => c.h1)).toEqual(["B.TRON", "DBTron"]);
  });

  it("B20: Đất SX = băng tải + bãi thải + ĐĐLT; bản không PA bỏ vỉa .PA", () => {
    const rows = [
      // day, product, unloadingPoint, cargoType, loadingPoint — values: totalM3, totalTon, totalTkm
      raw(["1", "Dat_SX", "Băng tải 1", "Đất nổ mìn", "V11"], [100, 250, 1000]),
      raw(["1", "Dat_SX", "Bãi thải Đông", "Đất nổ mìn", "V12"], [50, 125, 750]),
      raw(["1", "Dat_SX", "Bãi thải Đông", "Đất đá lẫn than vỉa", "V12"], [10, 25, 50]),
      raw(["1", "Dat_SX", "Băng tải 1", "Đất nổ mìn", "V13.PA"], [40, 100, 400]),
      raw(["1", "Dat_CN", "Đường 5", "Đất nổ mìn công nghệ (làm đường)", "V11"], [5, 12.5, 10]),
    ];
    const withPa = KT_SPECS["KT-B20"];
    // B20 lấy số THỐNG KÊ (2026-12-28), cả hai bản; biểu khác vẫn trắc địa
    for (const id of ["KT-B20", "KT-B20-NOPA"]) {
      expect(KT_SPECS[id].measures).toEqual(["totalM3", "totalTon", "totalTkm"]);
      expect(KT_SPECS[id].columns([]).flatMap((c) => c.measure).every((m) => m.startsWith("total"))).toBe(true);
    }
    expect(KT_SPECS["KT-B18"].measures).toContain("surveyM3");
    const t = buildCross(withPa, toLines(withPa, rows).lines);
    const h = t.columns.map((c) => `${c.h2}|${c.h3}`);
    const at = (name: string) => t.rows[0].cells[h.indexOf(name)];
    expect(at("Đất SX + ĐĐLT|m3")).toBe(200);
    expect(at("Trong đó: đổ băng tải|m3")).toBe(140);
    expect(at("Trong đó: đổ bãi thải|m3")).toBe(50);
    expect(at("Trong đó: ĐĐLT|m3")).toBe(10);
    expect(at("Trong đó: đổ băng tải|m3")! + at("Trong đó: đổ bãi thải|m3")! + at("Trong đó: ĐĐLT|m3")!).toBe(at("Đất SX + ĐĐLT|m3"));
    expect(at("Đất SX + ĐĐLT|CĐ")).toBeCloseTo(2200 / 500);
    const noPa = KT_SPECS["KT-B20-NOPA"];
    const t2 = buildCross(noPa, toLines(noPa, rows).lines);
    expect(t2.rows[0].cells[h.indexOf("Đất SX + ĐĐLT|m3")]).toBe(160);
    expect(t2.rows[0].cells[h.indexOf("Trong đó: đổ băng tải|m3")]).toBe(100);
  });

  it("B18: Đất SX + SPNT = băng tải + bãi thải + SPNT", () => {
    const s = KT_SPECS["KT-B18"];
    // day, class, product, unloadingPoint, cargoType — values: totalM3, totalTon, totalTkm
    const { lines } = toLines(s, [
      raw(["3", "Đất", "Dat_SX", "Băng tải", "Đất nổ mìn"], [20211, 50000, 187000]),
      raw(["3", "Đất", "Dat_SX", "Bãi thải", "Đất thải"], [3592, 9000, 63000]),
      raw(["3", "Đất", "Dat_SX", "Bãi thải", "XitLoại(Tu SPNT)"], [7, 18, 20]),
      raw(["3", "Than", "Than_SX", "Kho than", "Than vỉa nguyên khai"], [0, 588, 959]),
    ]);
    const t = buildCross(s, lines);
    const h = t.columns.map((c) => `${c.h1}|${c.h2}|${c.h3}`);
    const c = (k: string) => t.rows[0].cells[h.indexOf(k)];
    expect(c("ĐẤT SX|Đất SX + SPNT|m3")).toBe(23810);
    expect(c("ĐẤT SX|Tr.đó đổ băng tải|m3")! + c("ĐẤT SX|Tr.đó đổ bãi thải|m3")! + c("ĐẤT SX|Tr.đó SPNT|m3")!).toBe(23810);
    expect(c("THAN|Than SX Cao Sơn|Tấn")).toBe(588);
  });

  it("03A: mỗi tuyến một cột (tiêu đề nhiều dòng, có chiều cao nâng tải), xe rồi Cộng ca, cuối biểu Cộng cả ngày 3 dòng", () => {
    const s = KT_SPECS["KT-03A"];
    expect(s.measures).toEqual(["tripCount", "totalM3", "totalTon", "totalTkm"]); // 3A lấy số thống kê (2026-12-28)
    // shift, vehicle, class, cargoType, loadingPoint, loadFloor, routeLiftM, excavator, unloadingPoint, routeKm — values: tripCount, totalM3, totalTon, totalTkm
    const { lines } = toLines(s, [
      raw(["1", "935", "Đất", "Nổ mìn", "10TTCS", "-70", "120", "P14", "Băng tải", "2.5"], [5, 100, 250, 625]),
      raw(["1", "936", "Đất", "Nổ mìn", "10TTCS", "-70", "120", "P14", "Băng tải", "2.5"], [4, 80, 200, 500]),
      raw(["2", "935", "Than", "Than vỉa nguyên khai", "11ĐCS", "80", "60", "HT7", "Kho", "7.5"], [2, 0, 60, 450]),
    ]);
    const t = buildCross(s, lines);
    expect(t.columns.filter((c) => c.tag === "route")).toHaveLength(2);
    expect(t.columns[0].h2).toContain("Nâng tải 120 m");
    expect(t.rows.map((r) => r.label)).toEqual([
      "935", "936", "Cộng ca 1", "935", "Cộng ca 2", "Cộng cả ngày — Chuyến", "Cộng cả ngày — M3 đất, tấn than", "Cộng cả ngày — Tkm",
    ]);
    const [trips, qty, tkm] = t.rows.slice(-3);
    expect(trips.cells.slice(0, 2)).toEqual([9, 2]);
    // tuyến đất 180 m3, tuyến than 60 tấn; Tkm 1125 / 450
    expect(qty.cells.slice(0, 2)).toEqual([180, 60]);
    expect(tkm.cells.slice(0, 2)).toEqual([1125, 450]);
    expect(headerRows(t.columns)[0].length).toBeGreaterThan(0);
  });

  it("biểu cũ không đổi: 02A vẫn cùng trường gửi máy chủ", () => {
    expect(crossDims(CROSS_SPECS["02A"])).toEqual(["excavator", "class", "product"]);
    expect(crossDims(KT_SPECS["04B"])).toEqual(["vehicleTypeRankGroupKey", "vehicleName", "class", "product", "clh4a"]);
  });
});

describe("Biểu 4A theo chủng loại hàng, 5A/6A, 7B, 9", () => {
  it("Biểu 9: chỉ giữ chủng loại hàng làm đường; CĐBQ = Tkm ÷ tấn", () => {
    const s = KT_SPECS["KT-9"];
    expect(crossDims(s)).toEqual(["cargoType", "excavator", "vehicleType", "cargoTypeCode"]); // nhóm theo mã của chuyến (2026-12-28)
    // values: totalM3, totalTon, totalTkm
    const { lines } = toLines(s, [
      raw(["Đất nổ mìn công nghệ (làm đường)", "P14", "CAT777E_C"], [37, 96, 126]),
      raw(["Đất thải công nghệ (làm đường)", "P14", "CAT773E_C"], [22, 57, 23]),
      raw(["Đất nổ mìn", "P14", "CAT777E_C"], [1000, 2600, 9000]),
    ]);
    expect(lines).toHaveLength(2);
    const t = buildCross(s, lines);
    const total = t.rows.at(-1)!;
    const h = t.columns.map((c) => `${c.h1}|${c.h3}`);
    expect(total.cells[h.indexOf("TỔNG|M3")]).toBe(59);
    expect(total.cells[h.indexOf("TỔNG|CĐBQ")]).toBeCloseTo(149 / 153, 6);
  });

  it("7B: dòng = ngày; m3 chỉ đất, tấn chỉ than; số trắc địa ở cột cuối", () => {
    const s = KT_SPECS["KT-7B"];
    expect(crossDims(s)).toEqual(["day", "class", "excavator"]);
    // values: tripCount, totalM3, totalTon, surveyM3, surveyTon
    const { lines } = toLines(s, [raw(["1", "Đất", "PC750"], [10, 100, 260, 98, 255]), raw(["2", "Than", "PC750"], [3, 20, 30, 19, 29])]);
    const t = buildCross(s, lines);
    const h = t.columns.map((c) => `${c.h1}|${c.h3}`);
    const tot = t.rows.at(-1)!.cells;
    expect([tot[h.indexOf("Tổng|Chuyến")], tot[h.indexOf("Tổng|m3 (đất)")], tot[h.indexOf("Tổng|tấn (than)")]]).toEqual([13, 100, 30]);
    expect([tot[h.indexOf("Số TĐ|m3 (đất)")], tot[h.indexOf("Số TĐ|tấn (than)")]]).toEqual([98, 29]);
    expect(t.rows.map((r) => r.label)).toEqual(["1", "2", "Tổng cộng"]);
  });

  it("4A chi tiết: mỗi chủng loại hàng một cặp cột, đất trước than", () => {
    const s = KT_SPECS["KT-04A-CT"];
    const { lines } = toLines(s, [
      raw(["CAT777E_C", "964", "Đất", "Đất thải"], [2064, 5000, 16945]),
      raw(["CAT777E_C", "964", "Đất", "Đất nổ mìn"], [7849, 20000, 85804]),
      raw(["CAT777E_C", "964", "Than", "Than vỉa nguyên khai"], [0, 300, 900]),
    ]);
    const t = buildCross(s, lines);
    expect([...new Set(t.columns.map((c) => c.h2))].slice(0, 4)).toEqual(["Đất nổ mìn", "Đất thải", "Tổng đất", "Than vỉa nguyên khai"]);
  });

  it("5A / 6A theo chủng loại hàng: chỉ Đất / chỉ Than, dòng tổng ở trên cùng", () => {
    expect(KT_SPECS["KT-5A-CT"].fixedFilters).toEqual({ class: ["Đất"] });
    expect(KT_SPECS["KT-6A-CT"].fixedFilters).toEqual({ class: ["Than"] });
    expect(KT_SPECS["KT-5A-CT"].groupDim).toBe("cargoType");
  });

  it("tiêu đề mọi biểu kín ô: mỗi tầng phủ đủ số cột (không mất cột khi gộp ô)", () => {
    for (const s of [...Object.values(KT_SPECS), ...Object.values(CROSS_SPECS)]) {
      const dims = crossDims(s);
      const keys = (i: number) => dims.map((d) => (d === "class" ? (i % 2 ? "Than" : "Đất") : `${d}${i % 3}`));
      const { lines } = toLines({ ...s, keep: undefined }, Array.from({ length: 6 }, (_, i) => raw(keys(i), s.measures.map(() => i + 1))));
      const t = buildCross(s, lines);
      const heads = headerRows(t.columns);
      const filled = [0, 0, 0];
      heads.forEach((row, ri) => row.forEach((c) => { for (let k = 0; k < c.rowSpan; k++) filled[ri + k] += c.colSpan; }));
      expect(filled, s.id).toEqual([t.columns.length, t.columns.length, t.columns.length]);
      for (const r of t.rows) expect(r.cells, `${s.id} ${r.label}`).toHaveLength(t.columns.length);
    }
  });
});

describe("giá trị bỏ trống có nhãn rõ (rà soát biểu Kế toán 2026-12-20)", () => {
  it("chuyến không ghi máy xúc (PXVT6 bốc tại bãi, sàng): dòng / cột có tên, xếp cuối — không còn \"(trống)\"", () => {
    const s02 = specOf("02A");
    const lines = toLines(s02, [raw(["", "Than", "Than_CN"], [0, 50]), raw(["P10", "Đất", "Dat_SX"], [100, 0]), raw(["E12", "Đất", "Dat_SX"], [20, 0])]).lines;
    const t = buildCross(s02, lines);
    expect(t.rows.map((r) => r.label)).toEqual(["E12", "P10", "Không ghi máy xúc (bốc tại bãi, sàng)", "Tổng cộng"]);
    const s1a = specOf("KT-1A");
    const l1a = toLines(s1a, [raw(["Dat_SX", "11", "Đất", ""], [5, 0, 0, 0]), raw(["Dat_SX", "11", "Đất", "P10"], [7, 0, 0, 0])]).lines;
    const heads = buildCross(s1a, l1a).columns.map((c) => c.h1);
    expect(heads[0]).toBe("Máy P10");
    expect(heads).toContain("Không ghi máy xúc (bốc tại bãi, sàng)");
    expect(heads.join()).not.toContain("(trống)");
  });
});

describe("Mẫu 04A / 04B xếp cột theo giá trị cột 4a (2026-12-27)", () => {
  const lines = (s: CrossSpec, survey: boolean) =>
    toLines(s, [
      // keys: vehicleType, vehicle, class, product, clh4a — values: m3, tấn, Tkm
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "Dat HSB"], survey ? [100, 260, 1000] : [98, 255, 990]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "dat hsb"], [10, 26, 100]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "PCMB"], [50, 130, 400]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "PA"], [20, 52, 200]),
      raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "GCĐ"], [4, 10, 40]),
      raw(["CAT773E_C", "CAT-106", "Than", "Than_SX", "ThanSX"], [0, 70, 300]),
    ]);

  it("mỗi giá trị 4a một bộ (m3, tấn, Tkm); Tổng đất gồm cả 4a ngoài danh sách; than chỉ tấn + Tkm", () => {
    for (const [id, survey] of [["KT-04A", false], ["04B", true]] as const) {
      const s = KT_SPECS[id];
      const t = buildCross(s, lines(s, survey).lines);
      const h = t.columns.map((c) => `${c.h2 || c.h1}|${c.h3}`);
      const tot = t.rows[0].cells;
      const at = (k: string) => tot[h.indexOf(k)];
      expect([at("Đất HSB|m3"), at("Đất HSB|tấn"), at("Đất HSB|Tkm")]).toEqual(survey ? [110, 286, 1100] : [108, 281, 1090]);
      // ô không có số liệu trả null (hiển thị trống), không phải 0
      expect([at("Đất CN gia cố đường do sụt lún|m3"), at("Đất PA 513|m3"), at("Đất KPMB|m3")]).toEqual([54, 20, null]);
      expect([at("Tổng đất|m3"), at("Tổng đất|Tkm")]).toEqual(survey ? [184, 1740] : [182, 1730]);
      expect([at("Than nguyên khai sản xuất|Tấn"), at("Than nguyên khai sản xuất|Tkm")]).toEqual([70, 300]);
      expect(h).not.toContain("Than nguyên khai sản xuất|m3");
      expect(s.unitDim).toBe("vehicleUnitCode");
    }
  });
});

describe("Mẫu 04A / 04B — đá bunke và đất đổ bồi trộn bùn theo công thức Excel (2026-12-28)", () => {
  it("m3, tấn vào Đất công nghệ; Tkm vào Đất HSB; Tổng đất không đổi", () => {
    for (const id of ["KT-04A", "04B"]) {
      const s = KT_SPECS[id];
      const t = buildCross(
        s,
        toLines(s, [
          raw(["CAT773E_C", "CAT-106", "Đất", "Dat_SX", "Dat HSB"], [100, 260, 1000]),
          raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Dat.CN"], [50, 130, 400]),
          raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "DaBunKe"], [10, 25, 70]),
          raw(["CAT773E_C", "CAT-106", "Đất", "Dat_CN", "Dat.dbtb"], [5, 12, 30]),
        ]).lines,
      );
      const h = t.columns.map((c) => `${c.h2 || c.h1}|${c.h3}`);
      const at = (k: string) => t.rows[0].cells[h.indexOf(k)];
      expect([at("Đất HSB|m3"), at("Đất HSB|tấn"), at("Đất HSB|Tkm")]).toEqual([100, 260, 1100]);
      expect([at("Đất công nghệ|m3"), at("Đất công nghệ|tấn"), at("Đất công nghệ|Tkm")]).toEqual([65, 167, 400]);
      expect([at("Tổng đất|m3"), at("Tổng đất|tấn"), at("Tổng đất|Tkm")]).toEqual([165, 427, 1500]);
    }
  });
});
