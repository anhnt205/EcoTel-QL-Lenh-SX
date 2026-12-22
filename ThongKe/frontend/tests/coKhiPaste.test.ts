import { describe, expect, it } from "vitest";
import { pasteStart, sumLinesOf, type PasteCol } from "../src/modules/deptentry/coKhiLogic";
import { parseNumber } from "../src/modules/deptentry/entryLogic";
import { planMonthMove } from "../src/modules/deptentry/coKhiMonth";

// 2026-12-22 (chủ dự án: "copy đang bị nhảy cột, user sẽ cop cả cột disable nên bạn tự nhảy nhé")
const g = (group: string, input = true): PasteCol => ({ group, input: input ? {} : undefined });
const sum = (group: string): PasteCol => ({ group, sumCol: true });
// đoạn cột nhiên liệu của biểu: LĨNH (nhập) | ĐỊNH MỨC (tự tính) | HS cty (nhập) | ĐM×HS | TIÊU THỤ (tự tính) | TỒN CUỐI (nhập)
const layout: PasteCol[] = [
  g("LĨNH"), g("LĨNH"), g("LĨNH"), sum("LĨNH"), // 0-3
  g("ĐM", false), g("ĐM", false), g("ĐM", false), sum("ĐM"), // 4-7
  { input: {} }, // 8 Hệ số cty điều chỉnh
  {}, // 9 ĐM × HS
  g("TT", false), g("TT", false), g("TT", false), sum("TT"), // 10-13
  g("TỒN CUỐI"), g("TỒN CUỐI"), g("TỒN CUỐI"), // 14-16
];

describe("Dán khối Cơ khí tháng — tự căn khi khối copy bắt đầu ở cột tự tính", () => {
  it("copy từ cột ĐỊNH MỨC (khoá) rồi dán ở ô Hệ số cty → lùi về đúng cột ĐM CA1", () => {
    const grid = [
      ["129,32", "", "", "129,32", "1,00", "129,32", "-200", "729", "129", "658", "400"],
      ["", "50", "70", "120", "1,00", "120", "10", "20", "30", "60", "300"],
    ];
    expect(pasteStart(grid, layout, 8, parseNumber)).toBe(4);
  });

  it("copy đúng từ ô đang đứng → giữ nguyên", () => {
    const grid = [["1,00", "129,32", "-200", "729", "129", "658", "400"]];
    expect(pasteStart(grid, layout, 8, parseNumber)).toBe(8);
  });

  it("không có cột CỘNG để đối chiếu → giữ nguyên vị trí", () => {
    expect(pasteStart([["5", "6"]], layout, 8, parseNumber)).toBe(8);
  });

  it("ô bên trái là ô nhập → không lùi", () => {
    expect(pasteStart([["1", "2", "3", "6"]], layout, 1, parseNumber)).toBe(1);
  });
});

describe("Dán khối Cơ khí tháng — nhận ra dòng CỘNG cuối mỗi máy", () => {
  // CA HĐ CA1 CA2 CA3 CỘNG | LŨY KẾ | Giờ CA1 CA2 CA3 CỘNG (như file "Chi tiết giờ gạt")
  const day = (c: string[], cum: string, h: string[]) => [...c, String(c.filter(Boolean).length), cum, ...h];
  it("dòng cộng bằng tổng các dòng trên → nhận ra (cột lũy kế không phải tổng vẫn nhận)", () => {
    const grid = [
      day(["1", "1", ""], "2", ["6,5", "4,5", "", "11,0"]),
      day(["1", "", ""], "3", ["7,0", "", "", "7,0"]),
      day(["", "", ""], "3", ["", "", "", ""]),
      ["2", "1", "0", "3", "3", "13,5", "4,5", "0", "18,0"], // CỘNG
      day(["1", "1", "1"], "3", ["6,5", "6,0", "6,0", "18,5"]),
      day(["1", "1", "1"], "6", ["6,5", "6,5", "6,0", "19,0"]),
    ];
    expect([...sumLinesOf(grid, parseNumber)]).toEqual([3]);
  });
  it("máy trống cả tháng (dòng cộng toàn 0) giữa hai máy có số → vẫn nhận dòng cộng theo bước lặp 31 ngày + 1", () => {
    const machine = (h: string[] | null): string[][] => {
      const rowsOf = Array.from({ length: 31 }, (_, i) => (h && i < 2 ? ["1", h[i], h[i]] : ["", "", ""]));
      const tot = h ? ["2", String(Number(h[0]) + Number(h[1])), String(Number(h[0]) + Number(h[1]))] : ["0", "0", "0"];
      return [...rowsOf, tot];
    };
    const grid = [...machine(["6", "7"]), ...machine(["5", "4"]), ...machine(null), ...machine(["3", "2"]), ...machine(null)];
    expect([...sumLinesOf(grid, parseNumber)].sort((a, b) => a - b)).toEqual([31, 63, 95, 127, 159]);
  });
  it("dòng có chữ Cộng → nhận ra; hai ngày giống nhau liền nhau → không nhầm là dòng cộng", () => {
    expect([...sumLinesOf([["5", "5"], ["5", "5"], ["Cộng", "10"]], parseNumber)]).toEqual([2]);
    expect([...sumLinesOf([["1", "7"], ["1", "7"], ["1", "7"]], parseNumber)]).toEqual([]);
  });
});

describe("Chuyển số liệu bảng tháng sang tháng khác (nhập nhầm tháng)", () => {
  const calc = (() => [{ kFactor: 1.06, coFactor: 1, shifts: { "1": { begin: 440 } } }]) as unknown as Parameters<typeof planMonthMove>[1];
  it("mang ô sang, ghi rõ hệ số + tồn đầu ngày 1; báo trùng máy / ngày và ngày vượt tháng", () => {
    const cells = { "155.12": { "3.1.caHd": "1", "3.1.hours": "2", "31.1.hours": "5" }, "155.13": { "2.1.hours": "6" }, "155.14": {} };
    const target = { entries: new Map([["155.13|2|1", {} as never]]) };
    const p = planMonthMove(cells, calc, target, 30);
    expect(Object.keys(p.carried)).toEqual(["155.12", "155.13"]);
    expect(p.carried["155.12"]["1.kFactor"]).toBe("1.06");
    expect(p.carried["155.12"]["1.1.fuelBegin"]).toBe("440");
    expect(p.overflow).toEqual(["155.12 ngày 31"]);
    expect(p.clash).toEqual(["155.13 ngày 2"]);
  });
});
