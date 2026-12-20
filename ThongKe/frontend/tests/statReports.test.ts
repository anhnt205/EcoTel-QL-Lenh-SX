import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { buildCross, crossDims, CROSS_SPECS, headerRows, toLines } from "../src/modules/report/stat/crossForm";
import { ALL_STAT_REPORTS, GROUP_I, GROUP_II, hasData, slugOf, statBySlug, STAT_REPORTS } from "../src/modules/report/stat/statReports";
import { cell, DP_SPECS, dpParams } from "../src/modules/report/stat/dpReports";

const dpRoutes = readFileSync(resolve(__dirname, "../../../WebApp/Backend/routes/contractReport.routes.js"), "utf8");

describe("Biểu phần Lệnh — API /api/contract-reports của Điều phối", () => {
  it("mọi endpoint dùng đều có route bên Điều phối", () => {
    for (const s of Object.values(DP_SPECS)) expect(dpRoutes, s.endpoint).toContain(`router.get("/${s.endpoint}"`);
  });

  it("tham số: khoảng ngày tối đa 62 ngày, biểu đầu ca chỉ một ngày", () => {
    expect(dpParams(DP_SPECS["1.2"], "2026-12-01", "2026-12-19", "2").params).toEqual({ from: "2026-12-01", to: "2026-12-19", limit: "2000", shift: "2" });
    expect(dpParams(DP_SPECS["1.2"], "2026-10-01", "2026-12-19", "").error).toMatch(/62/);
    expect(dpParams(DP_SPECS["1.2"], "2026-12-19", "2026-12-01", "").error).toBeTruthy();
    expect(dpParams(DP_SPECS["1.1"], "2026-12-19", "", "").params).toMatchObject({ date: "2026-12-19" });
  });

  it("ô: mảng nối dấu phẩy, ngày dd/mm/yyyy, rỗng → trống", () => {
    expect(cell(["964", null, "965"])).toBe("964, 965");
    expect(cell("2026-12-19")).toBe("19/12/2026");
    expect(cell("")).toBeNull();
    expect(cell([])).toBeNull();
    expect(cell(3.5)).toBe(3.5);
  });

  it("1.1: mỗi thiết bị huy động / nghỉ một dòng, dòng cộng ghi tổng", () => {
    const [t] = DP_SPECS["1.1"].tables({
      rows: [{ donVi: "PXVT1", huyDong: [{ ma: "964", loai: "xe", bienSo: "14C" }], nghi: [{ ma: "970", bienSo: null, lyDo: "Sửa chữa / bảo dưỡng" }] }],
      totals: { huyDong: 1, nghi: 1 },
    } as never);
    expect(t.rows).toEqual([["PXVT1", "964", "xe", "14C", "Huy động", null], ["PXVT1", "970", null, null, "Nghỉ / sửa chữa", "Sửa chữa / bảo dưỡng"]]);
    expect(t.total?.[0]).toBe("Huy động: 1 — Nghỉ: 1");
  });

  it("1.8: bảng tổng hợp cộng số lần và giờ dừng", () => {
    const [sum] = DP_SPECS["1.8"].tables({ thongKe: [{ thietBi: "964", donVi: "PXVT1", soLan: 2, tongGioDung: 1.5 }, { thietBi: "965", donVi: "PXVT1", soLan: 1, tongGioDung: 0.25 }] });
    expect(sum.total).toEqual(["Cộng", null, 3, 1.75]);
  });

  it("2.3: có cột giờ lũy kế đồng hồ; giờ sửa chữa nhập ngoài 0–24 ghi 'Nhập bất thường' kèm ghi chú số dòng", () => {
    const [sum, detail] = DP_SPECS["2.3"].tables({
      tongHop: [{ thietBi: "964", donVi: "PXVT1", soCa: 2, tongGioHoatDong: 14, tongGioSuaChua: 1, gioLuyKeCuoi: 59548 }],
      rows: [
        { ngay: "2026-11-09", ca: 1, thietBi: "964", gioLuyKe: 59541, gioHoatDong: null, gioSuaChua: 1, kmChay: 80 },
        { ngay: "2026-11-10", ca: 1, thietBi: "964", gioLuyKe: 59548, gioHoatDong: 7, gioSuaChua: null, nhapBatThuong: true, kmChay: 90 },
      ],
    });
    expect(sum.columns.at(-1)).toMatch(/lũy kế/);
    expect(sum.rows[0].at(-1)).toBe(59548);
    expect(sum.total).toHaveLength(sum.columns.length);
    expect(detail.rows[0].slice(6)).toEqual([59541, null, 1, 80]);
    expect(detail.rows[1].slice(6)).toEqual([59548, 7, "Nhập bất thường", 90]);
    expect(detail.note).toMatch(/^1 dòng/);
    expect(detail.rows.every((r) => r.length === detail.columns.length)).toBe(true);
  });

  it("1.8 / 2.5: giờ dừng nhập bất thường ghi rõ; số cột khớp tiêu đề", () => {
    const data = { thongKe: [], rows: [{ thietBi: "964", gioDung: null, nhapBatThuong: true, nguon: "Báo cáo ca" }, { thietBi: "965", gioDung: 2 }] };
    for (const id of ["1.8", "2.5"]) {
      const t = DP_SPECS[id].tables(data).at(-1)!;
      expect(t.rows.every((r) => r.length === t.columns.length), id).toBe(true);
      expect(t.rows[0]).toContain("Nhập bất thường");
      expect(t.rows[1]).toContain(2);
      expect(t.note).toMatch(/^1 dòng/);
    }
  });

  it("2.1: tình trạng thiết bị gộp vào một ô, trạng thái lệnh ra tiếng Việt", () => {
    const [t] = DP_SPECS["2.1"].tables({ data: [{ ngay: "2026-12-19", ca: 1, tinhTrangThietBi: [{ thietBi: "964", tinhTrang: "Hỏng", ghiChu: "nổ lốp" }, { thietBi: "965", tinhTrang: "Tốt" }], trangThai: "completed" }] });
    expect(t.rows[0][8]).toBe("964: Hỏng (nổ lốp); 965: Tốt");
    expect(t.rows[0].at(-1)).toBe("Hoàn thành");
  });
});

const backend = resolve(__dirname, "../../backend/src/main");
const pivot = readFileSync(resolve(backend, "java/com/ecotel/thong_ke_cao_son/service/PivotBuilderService.java"), "utf8");
const ids = (re: RegExp) => new Set([...pivot.matchAll(re)].map((m) => m[1]));
const DIMS = ids(/new Dim\("([A-Za-z0-9]+)"/g);
const MEASURES = ids(/new Measure\("([A-Za-z0-9]+)"/g);

describe("Báo cáo thống kê — 13 biểu Bảng 5 HĐ 9197", () => {
  it("đủ 13 biểu theo thứ tự 1.1…1.8, 2.1…2.5; 8 ở thư mục I, 5 ở thư mục II", () => {
    expect(STAT_REPORTS.map((r) => r.code)).toEqual(["1.1", "1.2", "1.3", "1.4", "1.5", "1.6", "1.7", "1.8", "2.1", "2.2", "2.3", "2.4", "2.5"]);
    expect(STAT_REPORTS.filter((r) => r.group === GROUP_I)).toHaveLength(8);
    expect(STAT_REPORTS.filter((r) => r.group === GROUP_II)).toHaveLength(5);
  });

  it("URL theo mã HD9197-x.y, không phân biệt hoa thường", () => {
    expect(slugOf(STAT_REPORTS[3])).toBe("HD9197-1.4");
    expect(statBySlug("hd9197-2.2")?.name).toBe("Báo cáo chuyến, sản lượng của đơn vị");
    expect(statBySlug("1.4")).toBeUndefined();
  });

  it("cả 13 biểu đều có số; 6 biểu phần Lệnh đọc API Điều phối, mỗi biểu có định nghĩa cột", () => {
    expect(STAT_REPORTS.filter((r) => !hasData(r))).toEqual([]);
    const dp = STAT_REPORTS.filter((r) => r.forms.some((f) => f.kind === "dp"));
    expect(dp.map((r) => r.code)).toEqual(["1.1", "1.2", "1.8", "2.1", "2.3", "2.5"]);
    for (const r of dp) for (const f of r.forms) if (f.kind === "dp") expect(DP_SPECS[f.spec], f.spec).toBeTruthy();
  });

  it("mọi biểu dựng theo mẫu giấy đều có spec và chỉ dùng trường / cột số máy chủ Báo cáo động có", () => {
    for (const r of STAT_REPORTS)
      for (const f of r.forms)
        if (f.kind === "cross") {
          const s = CROSS_SPECS[f.spec];
          expect(s, f.spec).toBeTruthy();
          for (const d of [...crossDims(s), s.unitDim, ...Object.keys(s.fixedFilters ?? {})]) expect(DIMS, `${f.spec}: ${d}`).toContain(d);
          for (const m of s.measures) expect(MEASURES, `${f.spec}: ${m}`).toContain(m);
        }
  });
});

describe("Mẫu 02A-CTKT: máy xúc × (Đất đá m3 | Than tấn)", () => {
  const spec = CROSS_SPECS["02A"];
  // keys: excavator, class, product — values: totalM3, totalTon
  const raw = [
    { keys: ["P9", "Đất", "Dat_SX"], values: [100, 250] },
    { keys: ["P9", "Đất", "Dat_CN"], values: [20, 50] },
    { keys: ["P9", "Than", "Than_SX"], values: [5, 12] },
    { keys: ["HT4", "Đất", "Dat_SX"], values: [30, 75] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);

  it("Đất lấy m3, Than lấy tấn; Tổng cộng của mỗi khối cộng đúng", () => {
    expect(t.columns.map((c) => c.h3)).toEqual(["Tổng cộng", "Dat_CN", "Dat_SX", "Tổng cộng", "Than_SX"]);
    const p9 = t.rows.find((r) => r.label === "P9")!;
    expect(p9.cells).toEqual([120, 20, 100, 12, 12]);
    const total = t.rows.at(-1)!;
    expect(total.kind).toBe("total");
    expect(total.cells).toEqual([150, 20, 130, 12, 12]);
  });

  it("máy xúc xếp theo tên tự nhiên, đánh số 1, 2…", () => {
    expect(t.rows.filter((r) => r.kind === "row").map((r) => `${r.no}:${r.label}`)).toEqual(["1:HT4", "2:P9"]);
  });

  it("tiêu đề 3 tầng: 'Sản lượng thực hiện' trùm hết, khối Đất đá / Than, rồi từng cột", () => {
    const [r1, r2, r3] = headerRows(t.columns);
    expect(r1).toEqual([{ text: "Sản lượng thực hiện", colSpan: 5, rowSpan: 1 }]);
    expect(r2.map((c) => `${c.text}/${c.colSpan}`)).toEqual(["Đất đá (m3)/3", "Than (tấn)/2"]);
    expect(r3).toHaveLength(5);
  });
});

describe("Mẫu 5a PXVT: nhóm SP nghiệm thu › máy xúc; cột chủng loại xe × (Chuyến, m3, Tkm) + TỔNG", () => {
  const spec = CROSS_SPECS["5A"];
  const raw = [
    { keys: ["SPNT", "P9", "CAT777E"], values: [10, 300, 900] },
    { keys: ["SPNT", "P9", "CAT773E"], values: [4, 80, 200] },
    { keys: ["Dat_CBSX", "HT7", "CAT777E"], values: [6, 180, 500] },
    { keys: ["__TRUNCATED__"], values: [] },
  ];
  const { lines, truncated } = toLines(spec, raw);
  const t = buildCross(spec, lines, truncated);

  it("chỉ lấy Đất (lọc cố định), dòng Tổng cộng ở trên cùng như mẫu, dòng nhóm cộng các máy xúc", () => {
    expect(spec.fixedFilters).toEqual({ class: ["Đất"] });
    expect(t.truncated).toBe(true);
    expect(t.rows[0]).toMatchObject({ kind: "total", cells: [4, 80, 200, 16, 480, 1400, 20, 560, 1600] });
    const spnt = t.rows.find((r) => r.kind === "group" && r.label === "SPNT")!;
    expect(spnt.cells.slice(-3)).toEqual([14, 380, 1100]);
  });

  it("tiêu đề: tên loại xe trùm 3 cột Chuyến / m3 / Tkm (gộp dọc qua tầng 3)", () => {
    const [r1, r2] = headerRows(t.columns);
    expect(r1.map((c) => `${c.text}/${c.colSpan}`)).toEqual(["CAT773E/3", "CAT777E/3", "TỔNG/3"]);
    expect(r2.slice(0, 3).map((c) => `${c.text}/${c.rowSpan}`)).toEqual(["Chuyến/2", "m3/2", "Tkm/2"]);
  });
});

describe("Mẫu 04B PXVT: số trắc địa theo xe, CĐBQ = Tkm ÷ tấn", () => {
  const spec = CROSS_SPECS["04B"];
  // keys: vehicleType, vehicle, class, product — values: surveyM3, surveyTon, surveyTkm
  const raw = [
    { keys: ["CAT777E", "964", "Đất", "Dat_SX"], values: [100, 250, 500] },
    { keys: ["CAT777E", "964", "Than", "Than_SX"], values: [0, 50, 250] },
  ];
  const t = buildCross(spec, toLines(spec, raw).lines);
  it("đất M3 + Tkm, Tổng đất, than Tấn + Tkm, CĐBQ của dòng = 750 Tkm ÷ 300 tấn", () => {
    expect(t.columns.map((c) => `${c.h1}|${c.h3}`)).toEqual(["Dat_SX|M3", "Dat_SX|Tkm", "Tổng đất|M3", "Tổng đất|Tkm", "Than_SX|Tấn", "Than_SX|Tkm", "Cung độ BQ (km)|"]);
    const xe = t.rows.find((r) => r.label === "964")!;
    expect(xe.cells).toEqual([100, 500, 100, 500, 50, 250, 2.5]);
  });
});

// 2026-12-20: các biểu I–IV là thư mục của màn Đầu báo cáo (/bao-cao/dau-bao-cao/<mã biểu>) — mã biểu không được trùng dạng id số
// của đầu báo cáo, và mỗi mã mở đúng biểu của nó.
describe("biểu thống kê trong Đầu báo cáo", () => {
  it("mã biểu không phải số, không trùng, mở đúng biểu", () => {
    const slugs = ALL_STAT_REPORTS.map(slugOf);
    expect(new Set(slugs).size).toBe(slugs.length);
    for (const r of ALL_STAT_REPORTS) {
      expect(/^\d+$/.test(slugOf(r))).toBe(false);
      expect(statBySlug(slugOf(r))).toBe(r);
    }
    expect(new Set(ALL_STAT_REPORTS.map((r) => r.group)).size).toBe(4);
  });
});
