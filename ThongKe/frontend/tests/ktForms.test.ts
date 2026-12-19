import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCross, crossDims, CROSS_SPECS, headerRows, toLines, type CrossSpec } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { GROUP_III, KT_REPORTS } from "../src/modules/report/stat/ktReports";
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

describe("Thư mục III — biểu phòng Kế toán", () => {
  it("19 biểu 3.1…3.19, URL KT-3.x; 13 biểu Bảng 5 giữ nguyên", () => {
    expect(KT_REPORTS.map((r) => r.code)).toEqual(Array.from({ length: 19 }, (_, i) => `3.${i + 1}`));
    expect(KT_REPORTS.every((r) => r.group === GROUP_III)).toBe(true);
    expect(STAT_REPORTS).toHaveLength(13);
    expect(ALL_STAT_REPORTS).toHaveLength(32);
    expect(slugOf(KT_REPORTS[0])).toBe("KT-3.1");
    expect(statBySlug("kt-3.10")?.name).toMatch(/Tổng hợp đất theo ngày/);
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

  it("03A: mỗi tuyến một cột (tiêu đề nhiều dòng), nhóm = Ca, dòng tổng = cả ngày", () => {
    const s = KT_SPECS["KT-03A"];
    // shift, vehicle, class, cargoType, loadingPoint, loadFloor, excavator, unloadingPoint, routeKm — values: tripCount, totalM3, totalTon, totalTkm
    const { lines } = toLines(s, [
      raw(["1", "935", "Đất", "Nổ mìn", "10TTCS", "-70", "P14", "Băng tải", "2.5"], [5, 100, 250, 625]),
      raw(["1", "936", "Đất", "Nổ mìn", "10TTCS", "-70", "P14", "Băng tải", "2.5"], [4, 80, 200, 500]),
      raw(["2", "935", "Than", "Than vỉa nguyên khai", "11ĐCS", "80", "HT7", "Kho", "7.5"], [2, 0, 60, 450]),
    ]);
    const t = buildCross(s, lines);
    expect(t.columns.filter((c) => c.measure === "tripCount" && c.h1 !== "TỔNG ĐẤT" && c.h1 !== "TỔNG THAN")).toHaveLength(2);
    expect(t.columns[0].h2).toContain("\n");
    expect(t.rows.map((r) => r.label)).toEqual(["Ca 1", "935", "936", "Ca 2", "935", "Tổng cộng"]);
    expect(t.rows.at(-1)!.cells.slice(0, 2)).toEqual([9, 2]);
    expect(headerRows(t.columns)[0].length).toBeGreaterThan(0);
  });

  it("biểu cũ không đổi: 02A vẫn cùng trường gửi máy chủ", () => {
    expect(crossDims(CROSS_SPECS["02A"])).toEqual(["excavator", "class", "product"]);
    expect(crossDims(CROSS_SPECS["04B"])).toEqual(["vehicleType", "vehicle", "class", "product"]);
  });
});
