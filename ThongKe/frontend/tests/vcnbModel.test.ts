import { describe, expect, it } from "vitest";
import { buildVcnbModel, VCNB_UNITS, vcnbSources } from "../src/modules/report/sheet/vcnbModel";
import { boundCells, defaultSourcesFor, hasFixedColumns } from "../src/modules/report/sheet/sheetSources";
import { evaluator, prepare } from "../src/modules/report/sheet/sheetModel";
import { hasSheetModel, loadSheetModel } from "../src/modules/report/sheet/sheetModels";

// 2026-12-23: dựng lại theo mẫu chủ dự án gửi — số ngày 1/12 của PXVT-1 lấy trên máy chủ (khớp ảnh mẫu)
const day1 = (v: number) => ({ "1": v });
const values = {
  "vc-PXVT1-dsx-m3": day1(26721), "vc-PXVT1-dsx-tkm": day1(309883), "vc-PXVT1-dsx-t": day1(69750),
  "vc-PXVT1-bt-m3": day1(21829), "vc-PXVT1-bt-tkm": day1(234590), "vc-PXVT1-bt-t": day1(57125),
  "vc-PXVT1-bth-m3": day1(4168), "vc-PXVT1-bth-tkm": day1(67101), "vc-PXVT1-bth-t": day1(10970),
  "vc-PXVT1-spnt-m3": day1(725), "vc-PXVT1-spnt-tkm": day1(8192), "vc-PXVT1-spnt-t": day1(1655),
  "vc-PXVT1-dcn-m3": day1(515), "vc-PXVT1-dcn-tkm": day1(1590), "vc-PXVT1-dcn-t": day1(1348),
  "vc-PXVT4-dsx-m3": day1(1000),
};

describe("Vận chuyển nội bộ dựng lại theo mẫu (2026-12-23)", () => {
  const m = buildVcnbModel();
  const text = (r: number, c: number) => m.cells.find((x) => x[0] === r && x[1] === c)?.[4];

  it("mỗi PXVT một khối 27 cột cùng nhãn như mẫu, cuối là TỔNG SỐ; dòng 1–31 + TỔNG", () => {
    expect(VCNB_UNITS.map((u) => u.label)).toEqual(["PXVT- 1", "PXVT- 3", "PXVT- 4", "PXVT- 5", "PXVT- 6", "PXVT- 7", "PXVT- 9"]);
    for (let i = 0; i <= VCNB_UNITS.length; i++) {
      const b = 2 + i * 27;
      expect([text(1, b), text(2, b), text(2, b + 18), text(3, b), text(3, b + 12), text(3, b + 15), text(3, b + 18), text(3, b + 21), text(3, b + 24)]).toEqual([
        i < VCNB_UNITS.length ? VCNB_UNITS[i].label : "TỔNG SỐ", "ĐẤT", "THAN", "ĐẤT SX", "ĐẤT CN", "TỔNG ĐẤT (SX+CN)", "TỔNG THAN SX + CN", "THAN SX", "THAN CN",
      ]);
      expect([text(4, b), text(4, b + 3), text(4, b + 6), text(4, b + 9)]).toEqual(["Đất SX + SPNT", "Tr.đó đổ Băng tải", "Tr.đó bãi thải", "Tr.đó SPNT"]);
      expect([text(5, b), text(5, b + 1), text(5, b + 2), text(4, b + 17), text(4, b + 21)]).toEqual(["m3", "Cung độ", "Tkm", "CĐBQ", "Tấn"]);
    }
    expect(text(1, 1)).toBe("THỜI GIAN");
    expect(text(37, 1)).toBe("TỔNG");
    expect(m.dataStart).toBe(6);
  });

  it("cột cố định, mỗi cột lọc theo đơn vị vận tải + SPNT; băng tải / bãi thải theo nơi dỡ tải, SPNT theo loại hàng ĐĐLT.VIA", () => {
    expect(hasFixedColumns("KSX-VAN-CHUYEN-NOI-BO")).toBe(true);
    const items = defaultSourcesFor("KSX-VAN-CHUYEN-NOI-BO").items;
    expect(items).toEqual(vcnbSources());
    expect(new Set(items.map((s) => s.col)).size).toBe(items.length);
    const f = (id: string) => items.find((s) => s.id === id)!.filters;
    expect(f("vc-PXVT1-bt-m3")).toMatchObject({ units: ["PXVT1"], products: ["Dat_SX"], unloadingCodes: ["Băng tải."] });
    expect(f("vc-PXVT1-bth-m3")).toMatchObject({ unloadingCodes: ["BangNau.", "Khe Chàm."] });
    expect(f("vc-PXVT1-spnt-m3")).toMatchObject({ products: ["Dat_SX"], cargoCodes: ["ĐĐLT.VIA"] });
    expect(f("vc-PXVT9-tcn-t")).toMatchObject({ units: ["PXVT9"], products: ["Than_CN"] });
    for (const s of items.filter((x) => x.id.endsWith("-t") && !x.id.includes("tsx") && !x.id.includes("tcn"))) expect(m.hiddenCols).toContain(s.col);
  });

  it("số đổ đúng cột; cung độ = Tkm / tấn; tổng đất, TỔNG SỐ, dòng TỔNG tự cộng", async () => {
    expect(hasSheetModel("KSX-VAN-CHUYEN-NOI-BO")).toBe(true);
    expect((await loadSheetModel("KSX-VAN-CHUYEN-NOI-BO")).cols).toBe(m.cols);
    const bound = boundCells(m, { dayCol: 1, global: { areaIds: [], cargoIds: [], loadingIds: [], unloadingIds: [] }, items: vcnbSources() }, values, 2026, 12);
    const get = evaluator(prepare(m), bound, 2026, 12);
    expect(get(6, 2)).toBe(26721);
    expect(get(6, 5)).toBe(21829);
    expect(Number(get(6, 3)).toFixed(3)).toBe((309883 / 69750).toFixed(3));
    expect(Number(get(6, 12)).toFixed(2)).toBe("4.95"); // SPNT: 8192 / 1655 như mẫu
    expect(get(6, 17)).toBe(26721 + 515);
    expect(get(6, 18)).toBe(309883 + 1590);
    const total = 2 + 7 * 27;
    expect(get(6, total)).toBe(26721 + 1000);
    expect(get(37, 2)).toBe(26721);
    expect(get(37, total + 15)).toBe(26721 + 1000 + 515);
    expect(get(7, 3)).toBe(""); // ngày chưa có số: cung độ để trống, không #DIV/0!
  });

  it("CĐBQ (tổng đất, tổng than, than SX, than CN) là ô gõ tay ở mọi khối, cả dòng TỔNG", () => {
    for (const b of [2, 2 + 7 * 27])
      for (const o of [17, 20, 23, 26])
        for (const r of [6, 20, 37]) {
          const cell = m.cells.find((x) => x[0] === r && x[1] === b + o)!;
          expect(cell[3]).toBeUndefined();
        }
    expect(vcnbSources().some((s) => s.col < 2 + 8 * 27 && [17, 20, 23, 26].includes((s.col - 2) % 27))).toBe(false); // (cột tấn ẩn nằm sau các khối)
  });
});
