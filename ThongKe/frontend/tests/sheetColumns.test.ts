import { describe, expect, it } from "vitest";
import model from "../src/modules/report/sheet/models/KSX-BC-KHAI-THAC.json";
import { expandColumns, FLEX_COLUMNS, remapCol, remapOverrides, resolveGroups } from "../src/modules/report/sheet/sheetColumns";
import { evaluator, prepare, tableBox, type SheetModel } from "../src/modules/report/sheet/sheetModel";
import { headerLabel } from "../src/modules/report/sheet/sheetSources";

const base = model as unknown as SheetModel;
const anchors = FLEX_COLUMNS["KSX-BC-KHAI-THAC"];
const cell = (m: SheetModel, r: number, c: number) => m.cells.find((x) => x[0] === r && x[1] === c);

describe("mẫu PA 2026-12-22 — cột tự nhập sửa tiêu đề / thêm cột (J, L, N)", () => {
  it("mẫu: tiêu đề động, bỏ đá sàng / mx / đá to bunke (hết ở AC = Tổng than SX), ẩn E, hiện AA (Than SX CTKT2)", () => {
    expect(cell(base, 3, 1)?.[4]).toBe("ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ");
    expect(cell(base, 4, 1)?.[4]).toMatch(/^THÁNG [0-9]+ NĂM [0-9]{4}$/); // tháng năm đặt giữa, dưới tiêu đề
    expect(base.cells.some((x) => x[0] === 1 && x[1] > 1 && x[3] === "t")).toBe(false);
    expect(base.cols).toBe(29);
    expect(cell(base, 5, 29)?.[4]).toBe("Tổng Than SX (HSB)");
    expect(base.cells.some((x) => x[1] > 29)).toBe(false);
    expect(base.merges).toContainEqual([3, 1, 3, 29]); // tiêu đề giữa tờ, ngoài bảng
    expect(base.merges).toContainEqual([4, 1, 4, 29]);
    expect(cell(base, 5, 1)?.[4]).toBe("Ngày");
    const st = (r: number, c: number) => base.styles[(cell(base, r, c)?.[2] ?? 1) - 1];
    expect(st(3, 1).sz).toBe(16);
    expect(st(4, 1).sz).toBe(14);
    expect(st(1, 1).sz).toBe(14); // Công ty 14
    expect(st(2, 1).sz).toBe(12); // Đơn vị 12
    expect(st(7, 2).sz).toBe(12);
    expect(st(20, 6).bg).toBe("#F8CBAD"); // Tổng đất SX tô cam như ảnh
    for (let r = 3; r <= 38; r++) for (let c = 1; c <= 29; c++) expect(st(r, c).bd ?? 0, `ô ${r},${c}`).toBe(r <= 4 ? 0 : 15); // bảng từ hàng tiêu đề cột: kẻ đủ khung; tiêu đề trên bảng không kẻ
    expect(cell(base, 5, 26)?.[4]).toBe("THAN SX"); // Than SX cùng hàng tiêu đề đất
    expect(base.merges).toContainEqual([5, 26, 5, 28]);
    expect(cell(base, 5, 6)?.[4]).toBe("Tổng Đất SX");
    for (const x of base.cells) if (x[0] >= 3 && x[0] <= 6 && x[3] === "t") expect(base.styles[x[2] - 1].h, `tiêu đề ${x[0]},${x[1]}`).toBe("center");
    expect(base.hiddenCols).toContain(5);
    expect(base.hiddenCols).not.toContain(27);
    expect(resolveGroups(base, anchors)).toEqual({ "10": ["KT3-CN-PCMB"], "12": ["ĐCN-H6-CKCĐ"], "14": ["CTNB/ KT3-P19"] });
  });

  it("không thêm cột = đúng mẫu", () => {
    const m = expandColumns(base, anchors, resolveGroups(base, anchors));
    expect(m.cols).toBe(base.cols);
    expect(cell(m, 8, 11)?.[4]).toBe("+G8+H8+I8+J8");
  });

  it("thêm 1 cột sau J và 2 cột sau L: tiêu đề mới, tổng đất CN / tổng nội bộ cộng cả cột thêm, dòng TỔNG của cột thêm", () => {
    const groups = { "10": ["KT3-cn-PCMB", "KT1-cn"], "12": ["ĐCN-H6-CKCĐ", "X", "Y"], "14": ["KT3-p19 mới"] };
    const m = expandColumns(base, anchors, groups);
    expect(m.cols).toBe(base.cols + 3);
    expect(cell(m, 5, 11)?.[4]).toBe("KT1-cn"); // K = cột thêm sau J (tiêu đề J5:J6 gộp như cột mốc)
    expect(m.merges).toContainEqual([5, 11, 6, 11]);
    expect(m.merges).toContainEqual([3, 1, 3, 32]); // tiêu đề giữa tờ kéo dài qua các cột thêm
    expect(cell(m, 8, 12)?.[4]).toBe("+G8+H8+I8+(J8+K8)"); // Tổng đất CN dời sang L
    expect(cell(m, 5, 13)?.[4]).toBe("ĐCN-H6-CKCĐ"); // nhóm L dời sang M
    expect(cell(m, 5, 14)?.[4]).toBe("X");
    expect(cell(m, 8, 16)?.[4]).toBe("F8+L8+(M8+N8+O8)"); // Tổng nội bộ
    expect(cell(m, 5, 17)?.[4]).toBe("KT3-p19 mới"); // N cũ → Q
    expect(cell(m, 38, 11)?.[4]).toBe("SUM(K7:K37)");
    expect(cell(m, 38, 10)?.[4]).toBe("SUM(J7:J37)");
    expect(m.merges).toContainEqual([5, 14, 6, 14]); // tiêu đề 2 dòng như cột mốc L
    const get = evaluator(prepare(m), { "8,10": 1, "8,11": 2, "8,7": 10, "8,13": 5, "8,15": 7 }, 2026, 12);
    expect(get(8, 12)).toBe(13);
    expect(get(8, 16)).toBe(25); // F (0) + Tổng đất CN 13 + 5 + 7
  });

  it("nhóm N: cột thêm có tiêu đề riêng gộp 2 dòng như CTNB/ KT3-P19", () => {
    const m = expandColumns(base, anchors, { "14": ["CTNB/ KT3-P19", "KT1-p9"] });
    expect(m.merges).toContainEqual([5, 14, 6, 14]);
    expect(m.merges).toContainEqual([5, 15, 6, 15]);
    expect(cell(m, 5, 15)?.[4]).toBe("KT1-p9");
  });

  it("thêm / bỏ cột: số đã nhập dời theo cột, cột bị bỏ thì bỏ số", () => {
    const one = resolveGroups(base, anchors);
    const two = { ...one, "10": ["KT3-cn-PCMB", "Mới"] };
    const map = (c: number) => remapCol(base, anchors, one, two, c);
    expect(remapOverrides({ "8,10": 1, "8,12": 2, "8,30": 3 }, map)).toEqual({ "8,10": 1, "8,13": 2, "8,31": 3 });
    const back = (c: number) => remapCol(base, anchors, two, one, c);
    expect(remapOverrides({ "8,10": 1, "8,11": 9, "8,13": 2 }, back)).toEqual({ "8,10": 1, "8,12": 2 });
  });

  it("chữ tiêu đề đúng như chủ dự án viết; đơn vị ghi tắt CTKT", () => {
    const at = (c: number) => cell(base, 5, c)?.[4];
    expect([2, 7, 6, 11, 13, 10, 12, 14, 29].map(at)).toEqual([
      "Đất SX (bao gồm cả SPNT)",
      "Đất CN (Cạp đường CN)",
      "Tổng Đất SX",
      "Tổng Đất CN",
      "Tổng nội bộ (Đất SX + Đất CN)",
      "KT3-CN-PCMB",
      "ĐCN-H6-CKCĐ",
      "CTNB/ KT3-P19",
      "Tổng Than SX (HSB)",
    ]);
    expect([2, 3, 4, 7, 8, 9, 26, 27, 28].map((c) => cell(base, 6, c)?.[4])).toEqual(["CTKT1", "CTKT2", "CTKT3", "CTKT1", "CTKT2", "CTKT3", "CTKT1", "CTKT2", "CTKT3"]);
  });

  it("tên cột ở khung Số liệu tự động gọn: bỏ dòng công ty và tên báo cáo (ĐẤT ĐÁ BỐC XÚC TOÀN CÔNG TY NỘI BỘ)", () => {
    expect(headerLabel(base, 1)).toBe("Ngày");
    expect(tableBox(base)?.top).toBe(5); // bảng bắt đầu từ hàng tiêu đề cột — dòng ĐƠN VỊ, tiêu đề, tháng không kẻ khung
    expect(headerLabel(base, 2)).toBe("Đất SX (bao gồm cả SPNT) › CTKT1");
    expect(headerLabel(base, 9)).toBe("Đất CN (Cạp đường CN) › CTKT3");
    expect(headerLabel(base, 27)).toBe("THAN SX › CTKT2");
    expect(headerLabel(base, 10)).toBe("KT3-CN-PCMB");
  });
});
