import { describe, expect, it } from "vitest";
import sttt from "../src/modules/report/sheet/models/NTNL-CTR-STTT.json";
import khoan from "../src/modules/report/sheet/models/NTNL-CT-KHOAN.json";
import ckcd from "../src/modules/report/sheet/models/NTNL-CKCD.json";
import { buildRowDynModel, cleanRowLayout, remapRows, ROW_DYN_SPECS, rowDynLayout, rowDynRequest, rowDynSources, type Device } from "../src/modules/report/sheet/rowDynamic";
import { boundCells } from "../src/modules/report/sheet/sheetSources";
import type { CellRec, SheetModel } from "../src/modules/report/sheet/sheetModel";

const dev = (code: string, unit: string, machineType: string | null, excavatorType: string | null = null): Device => ({ code, unit, machineType, excavatorType });
const at = (m: SheetModel, r: number, c: number) => m.cells.find((x: CellRec) => x[0] === r && x[1] === c);

describe("biểu NTNL dựng hàng theo danh mục máy (2026-12-23)", () => {
  it("đổi số hàng trong công thức, giữ ô cố định hàng ($)", () => {
    expect(remapRows("SUM(D20:D28)+$T20*O19+A$5", (r) => r + 10)).toBe("SUM(D30:D38)+$T30*O29+A$5");
    expect(remapRows("IFERROR(AE20/AB20*100,0)", (r) => r - 1)).toBe("IFERROR(AE19/AB19*100,0)");
  });

  it("STTT: nhóm theo loại máy, Máng sàng 1/2/3 chung một nhóm, máy đơn vị khác bị bỏ", () => {
    const spec = ROW_DYN_SPECS["NTNL-CTR-STTT"];
    const groups = rowDynLayout(spec, [
      dev("V5.", "STTT", "Máy xúc", "Volvol L180G"), dev("V10.", "STTT", "Máy xúc", "Volvol L180G"), dev("DS1.", "STTT", "Máy xúc", "Dosan"),
      dev("MS1.", "STTT", "Máy xúc", "Máng sàng 1"), dev("MS2.", "STTT", "Máy xúc", "Máng sàng 2"), dev("P9.", "CTKT1", "Máy xúc", "Komatsu"),
    ]);
    expect(groups).toEqual([
      { name: "Dosan", machines: ["DS1"] },
      { name: "Volvol L180G", machines: ["V5", "V10"] },
      { name: "Máng sàng", machines: ["MS1", "MS2"] },
    ]);
  });

  it("STTT: dòng nhóm cộng đúng các máy, dòng máy dùng công thức mẫu, phần cố định và khối ký dời xuống, dòng Tổng cộng cộng các nhóm", () => {
    const spec = ROW_DYN_SPECS["NTNL-CTR-STTT"];
    const groups = [{ name: "Dosan", machines: ["DS1", "DS2"] }, { name: "Volvol L180G", machines: ["V5", "V6", "V7"] }];
    const m = buildRowDynModel(sttt as unknown as SheetModel, spec, groups);
    // Dosan: nhóm 10, máy 11–12; Volvo: nhóm 13, máy 14–16; phần cố định (Sàng…) bắt đầu từ 17 (mẫu 34 → +17−34)
    expect(at(m, 10, 2)?.[4]).toBe("Dosan");
    expect(at(m, 10, 4)?.[4]).toBe("SUM(D11:D12)");
    expect(at(m, 11, 2)?.[4]).toBe("DS1");
    expect(at(m, 11, 15)?.[4]).toBe("O10"); // định mức lấy theo dòng nhóm
    expect(at(m, 13, 4)?.[4]).toBe("SUM(D14:D16)");
    expect(at(m, 14, 4)?.[4]).toBe("J14+I14+H14");
    expect(at(m, 15, 15)?.[4]).toBe("O13"); // mọi máy lấy định mức của dòng nhóm
    expect(at(m, 17, 2)?.[4]).toBe("Sàng");
    expect(at(m, 17, 4)?.[4]).toBe("D18+D19+D20+D21");
    expect(at(m, 9, 4)?.[4]).toBe("D10+D13");
    expect(at(m, 9, 33)?.[4]).toBe("AG10+AG13+AG17+AG23+AG22+AG24"); // dầu nhờn: + Sàng, Băng tải, Nghiền, Máng ga như mẫu
    expect(m.rows).toBe((sttt as unknown as SheetModel).rows + (17 - 34));
    expect(m.cells.some((x) => x[0] === 51 + 17 - 34 && String(x[4]).startsWith("Ngô Đình Đức"))).toBe(true);
  });

  it("STTT: Than NK / Than CN + Xít của từng máy lấy theo đơn vị × máy; định mức nhóm điền sẵn", () => {
    const spec = ROW_DYN_SPECS["NTNL-CTR-STTT"];
    const req = rowDynRequest(spec);
    expect(req.map((r) => r.id)).toEqual(["st-nk", "st-cn"]);
    expect(req.every((r) => r.split && r.filters.excavatorUnits[0] === "STTT")).toBe(true);
    const groups = [{ name: "Volvol L180G", machines: ["V5"] }];
    const src = rowDynSources(spec, groups);
    const m = buildRowDynModel(sttt as unknown as SheetModel, spec, groups);
    const out = boundCells(m, src, { "st-cn|STTT|V5": { "1": 100, "2": 50 } }, 2026, 11);
    expect(out["11,10"]).toBe(150);
    expect(out["10,15"]).toBe(13); // Volvo: lít/giờ PV
    expect(out["10,18"]).toBe(52);
    expect(out["11,20"]).toBe(1.07);
  });

  it("Khoan: máy điện dùng dòng mẫu khoan điện (sản lượng vào cột D), khoan dầu chia theo độ cứng; ẩn các cột hệ số cuối", () => {
    const spec = ROW_DYN_SPECS["NTNL-CT-KHOAN"];
    const groups = rowDynLayout(spec, [dev("CBW 9", "CTK", "Máy khoan điện"), dev("DML K04", "CTK", "Máy khoan DML"), dev("DPI1", "CTK", "Máy khoan Sanndvick DP1100i")]);
    expect(groups.map((g) => g.name)).toEqual(["Máy khoan điện", "Máy khoan Sanndvick DP1100i", "Máy khoan DML"]);
    const src = rowDynSources(spec, groups);
    expect(src.items.find((s) => s.id === "kh-mks|CTK|CBW 9")).toMatchObject({ row: 12, col: 4 });
    expect(src.items.find((s) => s.id === "kh-f3|CTK|DML K04")).toMatchObject({ row: 16, col: 8, filters: { classes: ["12≤F<12,5"] } });
    const m = buildRowDynModel(khoan as unknown as SheetModel, spec, groups);
    expect(at(m, 16, 2)?.[4]).toBe("DML K04");
    expect(at(m, 16, 18)?.[4]).toBe("R15");
    expect(m.hiddenCols).toEqual(expect.arrayContaining([50, 51, 52, 53]));
  });

  it("CKCĐ: giờ theo nhóm việc + hệ số + tiêu thụ; định mức theo dòng máy; dòng nhóm không cộng định mức", () => {
    const spec = ROW_DYN_SPECS["NTNL-CKCD"];
    const groups = rowDynLayout(spec, [dev("D8R.3", "CKCĐ", "Máy gạt"), dev("155.12", "CKCĐ", "Máy gạt"), dev("D8R.11", "CKCĐ", "Máy gạt")]);
    expect(groups).toEqual([{ name: "Máy gạt D155A", machines: ["155.12"] }, { name: "Máy gạt CAT D8", machines: ["D8R.3", "D8R.11"] }]);
    const src = rowDynSources(spec, groups);
    const m = buildRowDynModel(ckcd as unknown as SheetModel, spec, groups);
    const out = boundCells(m, src, { "ck-bt|CKCĐ|D8R.3": { "2": 18.5 }, "ck-nl|CKCĐ|D8R.3": { "2": 4748 } }, 2026, 11);
    expect(out["13,3"]).toBe(18.5);
    expect(out["13,25"]).toBe(4748);
    expect(out["13,12"]).toBe(23); // D8: gạt bãi thải 23 lít/giờ
    expect(out["13,13"]).toBe(28);
    expect(at(m, 12, 12)?.[3]).toBeUndefined(); // dòng nhóm: cột định mức để trống
    expect(at(m, 13, 9)?.[4]).toBe("SUM(C13:H13)");
    expect(m.hiddenCols).toEqual([38, 39, 40]);
  });

  it("bố cục lưu kèm bản đọc lại an toàn", () => {
    expect(cleanRowLayout([{ name: "A", machines: ["x", 2] }, { name: "", machines: ["y"] }, null])).toEqual([{ name: "A", machines: ["x", "2"] }]);
    expect(cleanRowLayout("x")).toBeNull();
  });
});

describe("cột hệ số chỉ để nhập (2026-12-23: 'cho nhập tay nhé, nhưng không đưa vào báo cáo')", () => {
  it("vẫn nằm trong cột ẩn của báo cáo, được đánh dấu để màn nhập hiện ra", async () => {
    const kt1 = (await import("../src/modules/report/sheet/models/NTNL-CTR-KT1.json")).default as unknown as SheetModel;
    expect(kt1.inputCols).toEqual([51, 52, 53]); // BA hiện hành, AY điều chỉnh công ty, AZ điều chỉnh đơn vị
    expect(kt1.hiddenCols).toEqual(expect.arrayContaining([51, 52, 53]));
    for (const [code, tpl, cols] of [["NTNL-CTR-STTT", sttt, [43]], ["NTNL-CT-KHOAN", khoan, [50]], ["NTNL-CKCD", ckcd, [38, 39]]] as const) {
      const m = buildRowDynModel(tpl as unknown as SheetModel, ROW_DYN_SPECS[code], [{ name: "X", machines: ["A"] }]);
      expect(m.inputCols).toEqual(cols);
      expect(m.hiddenCols).toEqual(expect.arrayContaining([...cols]));
    }
  });
});
