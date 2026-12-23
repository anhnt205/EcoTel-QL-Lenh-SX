import { describe, expect, it } from "vitest";
import { buildPaModel, cleanLayout, cleanPick, paChoices, paCombos, paLayout, paSources, pickedMachines, pickedUnits } from "../src/modules/report/sheet/paDynamic";
import { boundCells } from "../src/modules/report/sheet/sheetSources";
import { evaluator, prepare } from "../src/modules/report/sheet/sheetModel";
import { standardFonts } from "../src/modules/report/sheet/sheetPaperHead";
import kt from "../src/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import type { SheetModel } from "../src/modules/report/sheet/sheetModel";
import { PT } from "../src/lib/paperHeading";

// máy chủ trả: tổng "pa" + từng cặp "pa|đơn vị|máy" (ngày → m3)
const values = {
  pa: { "1": 100 },
  "pa|CTKT1|P17": { "1": 60, "2": 10 },
  "pa|CTKT1|P10": { "2": 0 }, // tháng không có số thật → không thành cột
  "pa|CTKT3|P19": { "1": 37 },
  "pa|CTKT1|P9": { "3": 5 },
};
const names = { CTKT1: "Công trường Khai thác 1", CTKT3: "Công trường Khai thác 3" };

describe("PA tự sinh cột theo đơn vị × máy xúc có số trong tháng (2026-12-23)", () => {
  it("nhóm theo đơn vị (tên danh mục, KT3 trước KT1 như mẫu giấy), máy có số mới thành cột", () => {
    const all = paCombos(values, names);
    expect(all.map((u) => [u.code, u.name, u.machines])).toEqual([
      ["CTKT3", "Công trường Khai thác 3", ["P19"]],
      ["CTKT1", "Công trường Khai thác 1", ["P9", "P17"]],
    ]);
    expect(paLayout(all, { units: ["CTKT1"], machines: [] }).map((u) => u.code)).toEqual(["CTKT1"]);
    expect(paLayout(all, { units: [], machines: ["P17"] }).map((u) => [u.code, u.machines])).toEqual([["CTKT1", ["P17"]]]);
  });

  it("tờ: NGÀY | đơn vị (máy…, TỔNG) | TỔNG — số đổ đúng cột, TỔNG tự cộng, cỡ chữ chuẩn", () => {
    const layout = paLayout(paCombos(values, names), { units: [], machines: [] });
    const m = buildPaModel(layout);
    // B = P19, C = TỔNG KT3, D = P9, E = P17, F = TỔNG KT1, G = TỔNG
    expect(m.cols).toBe(7);
    const text = (r: number, c: number) => m.cells.find((x) => x[0] === r && x[1] === c)?.[4];
    expect([text(2, 2), text(2, 4), text(3, 5), text(3, 6), text(1, 7)]).toEqual(["Công trường Khai thác 3", "Công trường Khai thác 1", "P17", "TỔNG", "TỔNG"]);
    expect(m.merges).toContainEqual([2, 4, 2, 6]);
    const bound = boundCells(m, paSources(layout), values, 2026, 12);
    expect(bound["4,2"]).toBe(37);
    expect(bound["4,5"]).toBe(60);
    const get = evaluator(prepare(m), bound, 2026, 12);
    expect(get(4, 3)).toBe(37);
    expect(get(4, 6)).toBe(60);
    expect(get(4, 7)).toBe(97);
    expect(get(m.rows, 7)).toBe(112); // 37 + 60 + 10 + 5
    expect(new Set(m.styles.map((s) => s.sz))).toEqual(new Set([PT.colHead, PT.body]));
    expect(paSources(layout).items.find((s) => s.col === 5)!.filters).toMatchObject({ excavatorUnits: ["CTKT1"], excavators: ["P17", "P17."], loadingSuffix: ".PA" });
  });

  it("ô chọn đổ đủ danh mục (Khai thác 1, 2, 3 + mọi máy xúc), cái có số tick sẵn; tick thêm máy chưa có số → cột trống", () => {
    const data = paCombos(values, names);
    const catalog = { CTKT1: ["P9", "P10", "P17", "P30"], CTKT2: ["E10", "U1"], CTKT3: ["P19", "P11"], STTT: ["H1"] };
    const choices = paChoices(data, catalog, ["CTKT1", "CTKT2", "CTKT3"], { ...names, CTKT2: "Công trường Khai thác 2" });
    expect(choices.map((u) => [u.code, u.name, u.machines])).toEqual([
      ["CTKT3", "Công trường Khai thác 3", ["P11", "P19"]],
      ["CTKT1", "Công trường Khai thác 1", ["P9", "P10", "P17", "P30"]],
      ["CTKT2", "Công trường Khai thác 2", ["E10", "U1"]],
    ]);
    expect(paChoices(data, catalog, []).map((u) => u.code)).toEqual(["CTKT3", "CTKT1", "CTKT2", "STTT"]); // PA: mọi đơn vị có máy xúc
    // chưa chọn: tick sẵn đơn vị / máy có số
    expect(pickedUnits(choices, {}, data)).toEqual(["CTKT3", "CTKT1"]);
    expect(pickedMachines(choices, {}, data).sort()).toEqual(["P17", "P19", "P9"]);
    expect(paLayout(choices, {}, data).map((u) => [u.code, u.machines])).toEqual([["CTKT3", ["P19"]], ["CTKT1", ["P9", "P17"]]]);
    // tick thêm Khai thác 2 + máy E10 (chưa có số) → nhóm cột mới, cột trống
    const more = paLayout(choices, { units: ["CTKT3", "CTKT1", "CTKT2"], machines: ["P19", "P9", "P17", "E10"] }, data);
    expect(more.map((u) => [u.code, u.machines])).toEqual([["CTKT3", ["P19"]], ["CTKT1", ["P9", "P17"]], ["CTKT2", ["E10"]]]);
    expect(cleanPick({ units: ["CTKT2"] })).toEqual({ units: ["CTKT2"] });
    expect(cleanPick({})).toEqual({});
  });

  it("tháng chưa có số: chỉ NGÀY + TỔNG; bố cục lưu kèm bản đọc lại an toàn", () => {
    expect(buildPaModel([]).cols).toBe(2);
    expect(cleanLayout([{ code: "CTKT1", name: "X", machines: ["P17", 3] }, { code: "Y", machines: [] }, null])).toEqual([{ code: "CTKT1", name: "X", machines: ["P17"] }]);
    expect(cleanLayout(undefined)).toBeNull();
  });

  it("cỡ chữ chung trong bảng các tờ ĐKSX: tiêu đề cột 14, thân bảng 12", () => {
    const K = standardFonts(kt as unknown as SheetModel);
    const sz = (r: number, c: number) => { const x = K.cells.find((y) => y[0] === r && y[1] === c)!; return K.styles[x[2] - 1].sz; };
    expect(sz(K.dataStart - 1, 2)).toBe(PT.colHead);
    expect(sz(K.dataStart + 1, 2)).toBe(PT.body);
  });
});
