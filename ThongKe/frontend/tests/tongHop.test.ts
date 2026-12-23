import { describe, expect, it } from "vitest";
import kt1 from "../src/modules/report/sheet/models/NTNL-CTR-KT1.json";
import kt2 from "../src/modules/report/sheet/models/NTNL-CTR-KT2.json";
import sttt from "../src/modules/report/sheet/models/NTNL-CTR-STTT.json";
import tpl from "../src/modules/report/sheet/models/NTNL-TONG-HOP-DNMM.json";
import { evaluator, prepare, type CellRec, type Overrides, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { buildRowDynModel, ROW_DYN_SPECS } from "../src/modules/report/sheet/rowDynamic";
import { buildTongHopModel, cleanThLayout, TH_HIDDEN_COLS, tongHopBound, unitGroups, UNIT_SPECS, type ThSection } from "../src/modules/report/sheet/tongHop";

const spec = (code: string) => UNIT_SPECS.find((s) => s.code === code)!;
const at = (m: SheetModel, r: number, c: number) => m.cells.find((x: CellRec) => x[0] === r && x[1] === c);
const run = (m: SheetModel, o: Overrides) => evaluator(prepare(m), o, 2026, 12);

describe("Báo cáo quyết toán NL Khai thác lấy số từ các biểu đơn vị (2026-12-23)", () => {
  it("Ctr KT-1: máy có số thành dòng, đủ công thức của biểu đơn vị; máy không có số bị bỏ; máy phát (dòng có TT, không có máy) giữ số của chính nó", () => {
    const m = kt1 as SheetModel;
    // P9 (dòng 14): đất 9<F<20 gõ tay 1000, NLTH tự động 500, dầu nhờn VH 3 + BD 2; máy phát (dòng 28): giờ 40
    const o: Overrides = { "14,6": 1000, "14,38": 500, "14,41": 3, "14,43": 2, "28,14": 40 };
    const groups = unitGroups(spec("NTNL-CTR-KT1"), m, run(m, o));
    expect(groups.map((g) => [g.name, g.machines.map((x) => x.name)])).toEqual([
      ["Loại PC 1250-8", ["P9 (Loai C1)"]],
      ["Máy phát 100KVA", []],
    ]);
    // cột tổng hợp: D Sản lượng (E của KT1 = F+G+…), I NLTH, Q dầu nhờn VH, S BD, T Tổng (AR = AQ+AO+AP)
    expect(groups[0].machines[0].v).toMatchObject({ 4: 1000, 9: 500, 17: 3, 19: 2, 20: 5 });
    expect(groups[0].v).toEqual({}); // dòng nhóm tổng hợp tự cộng các máy
    expect(groups[1].v).toMatchObject({ 4: 40, 5: 40 }); // máy phát: Sản lượng của biểu KT1 = giờ (E28 = N28)
  });

  it("Ctr KT2: chỉ có các cột của biểu (SL, dầu nhờn, dầu lọc, mỡ)", () => {
    const m = kt2 as SheetModel;
    const groups = unitGroups(spec("NTNL-CTR-KT2"), m, run(m, { "15,4": 200, "15,14": 7 }));
    expect(groups).toEqual([{ name: "Loại 8U", v: {}, machines: [{ name: "8u-2 - Loại C", v: { 4: 200, 30: 7, 33: 7 } }] }]);
  });

  it("STTT dựng theo danh mục: đọc nhóm / máy theo bố cục đã lưu, rồi các dòng cố định cuối bảng", () => {
    const dyn = ROW_DYN_SPECS["NTNL-CTR-STTT"];
    const layout = [{ name: "Volvol L180G", machines: ["V5", "V10"] }];
    const m = buildRowDynModel(sttt as SheetModel, dyn, layout);
    // dòng 10 = nhóm, 11 = V5, 12 = V10; phần cuối bảng (Sàng…) bắt đầu ở dòng 13
    expect(at(m, 11, 2)?.[4]).toBe("V5");
    const groups = unitGroups(spec("NTNL-CTR-STTT"), m, run(m, { "11,4": 900, "11,30": 120, "13,11": 0, "14,13": 6 }), layout);
    expect(groups[0]).toEqual({ name: "Volvol L180G", v: {}, machines: [{ name: "V5", v: expect.objectContaining({ 4: 900, 9: 120 }) }] });
    expect(groups.some((g) => g.name === "Sàng" && g.machines.length === 1 && g.machines[0].name === "Sàng 1")).toBe(true);
  });

  it("dựng tờ tổng hợp: công trường → nhóm → máy, dòng nhóm cộng máy, công trường cộng nhóm, phần phân xưởng dời xuống, dòng TỔNG cộng đủ", () => {
    const sections: ThSection[] = [
      { code: "NTNL-CTR-KT1", from: "Ver.01", groups: [{ name: "Loại PC 1250-8", v: {}, machines: [{ name: "P9", v: { 4: 1000, 9: 500 } }, { name: "P10", v: { 4: 2000 } }] }, { name: "Máy phát", v: { 5: 40 }, machines: [] }] },
      { code: "NTNL-CKCD", from: "Ver.02", groups: [{ name: "Gạt D8R", v: {}, machines: [{ name: "D8R-1", v: { 5: 100, 9: 900, 7: 800 } }] }] },
    ];
    const m = buildTongHopModel(tpl as SheetModel, sections);
    // 17 CTKT1, 18 nhóm PC1250, 19 P9, 20 P10, 21 Máy phát, 22 CTKT2, 23 CTKT3, 24 Khoan, 25 CKCĐ, 26 nhóm, 27 D8R-1, 28 STTT; PX SC2 (mẫu 173) → 29
    expect([17, 22, 23, 24, 25, 28].map((r) => at(m, r, 2)?.[4])).toEqual(["CTKT1", "CTKT 2", "CTKT3", "CT KHOAN (mks)", "CT CKCĐ", "CT STTT"]);
    expect(at(m, 18, 4)?.[4]).toBe("D19+D20");
    expect(at(m, 17, 9)?.[4]).toBe("I18+I21");
    expect(at(m, 19, 1)?.[4]).toBe("1.1");
    expect(at(m, 27, 10)?.[4]).toBe('IFERROR(I27/E27,"")'); // CKCĐ: lít/giờ
    expect(at(m, 22, 4)).toEqual([22, 4, expect.any(Number)]); // công trường chưa có biểu đơn vị: để trống
    expect(String(at(m, 29, 2)?.[4])).toMatch(/^PX SC2/);
    const total = m.cells.find((c) => c[1] === 1 && c[3] === "t" && c[4] === "TỔNG")![0];
    expect(total).toBe(198 - 173 + 29);
    expect(at(m, total, 9)?.[4]).toBe(`I17+I22+I23+I24+I25+I28+I${29}+I${185 - 173 + 29}+I${192 - 173 + 29}+I${197 - 173 + 29}`);
    expect(m.hiddenCols).toEqual(TH_HIDDEN_COLS);
    expect(m.hiddenCols).toContain(35);

    const vals = run(m, tongHopBound(sections));
    expect(vals(18, 4)).toBe(3000);
    expect(vals(17, 9)).toBe(500);
    expect(vals(21, 5)).toBe(40);
    expect(vals(27, 10)).toBe(9); // 900 lít / 100 giờ
    expect(vals(27, 11)).toBe(100); // TH − ĐM
    expect(vals(19, 11)).toBe(""); // chưa có ĐM → để trống
    expect(vals(total, 9)).toBe(1400);
  });

  it("bố cục đã lưu: bỏ phần không đúng kiểu", () => {
    expect(cleanThLayout("x")).toBeNull();
    expect(cleanThLayout([{ code: "NTNL-CTR-KT1", from: null, groups: [{ name: "A", v: { 4: 1, 5: "x" }, machines: [{ name: "P9", v: { 9: 2 } }, 3] }] }])).toEqual([
      { code: "NTNL-CTR-KT1", from: null, groups: [{ name: "A", v: { 4: 1 }, machines: [{ name: "P9", v: { 9: 2 } }] }] },
    ]);
  });
});
