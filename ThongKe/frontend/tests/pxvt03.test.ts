import { describe, it, expect, vi } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Workbook } from "exceljs";
import { Daily3aTable, exportDaily3a } from "../src/modules/report/stat/Pxvt03Table";
import { buildCross, toLines } from "../src/modules/report/stat/crossForm";
import { KT_SPECS } from "../src/modules/report/stat/ktForms";
import { daily3a } from "../src/modules/report/stat/pxvt03";

const saved = vi.hoisted(() => ({ wb: null as null | Workbook }));
vi.mock("@/lib/excelBook", () => ({ saveWorkbook: async (wb: Workbook) => void (saved.wb = wb) }));

const raw = (keys: string[], values: number[]) => ({ keys, values });

describe("Mẫu 3A đúng tờ mẫu: mỗi thuộc tính tuyến một hàng tiêu đề, gộp ô Ca, Cộng cả ngày 3 dòng", () => {
  // shift, vehicle, class, cargoType, loadingPoint, loadFloor, routeLiftM, excavator, unloadingPoint, routeKm — values: tripCount, m3, tấn, tkm
  const { lines } = toLines(KT_SPECS["KT-03A"], [
    raw(["1", "935", "Đất", "Nổ mìn", "10TTCS", "-70", "125", "P14", "Băng tải", "2.5"], [5, 100, 250, 625]),
    raw(["1", "936", "Đất", "Nổ mìn", "10TTCS", "-70", "125", "P14", "Băng tải", "2.5"], [4, 80, 200, 500]),
    raw(["2", "935", "Than", "Than NK", "11ĐCS", "80", "230", "HT7", "220", "7.5"], [2, 0, 60, 450]),
  ]);
  const m = daily3a(buildCross(KT_SPECS["KT-03A"], lines, false, { "Nổ mìn": "Nô mìn" }));

  it("cột tuyến mang đủ 7 giá trị, chủng loại hàng theo mã, cung độ viết dấu phẩy", () => {
    expect(m.routes).toEqual([
      ["Nô mìn", "10TTCS", "-70", "125", "P14", "Băng tải", "2,5"],
      ["Than NK", "11ĐCS", "80", "230", "HT7", "220", "7,5"],
    ]);
    expect(m.groups).toEqual([{ name: "TỔNG ĐẤT", span: 3 }, { name: "TỔNG THAN", span: 3 }]);
    expect(m.totals.map((t) => t.label)).toEqual(["Số chuyến", "M3", "Tkm", "Số chuyến", "Tấn", "Tkm"]);
  });

  it("mỗi ca một khối xe + Cộng ca; cuối biểu Chuyến / M3 đất, tấn than / Tkm", () => {
    expect(m.blocks.map((b) => [b.ca, b.rows.map((r) => r.label), b.sum.label])).toEqual([
      ["Ca 1", ["935", "936"], "Cộng ca 1"],
      ["Ca 2", ["935"], "Cộng ca 2"],
    ]);
    expect(m.day.map((d) => [d.label, d.cells.slice(0, 2)])).toEqual([["Chuyến", [9, 2]], ["M3 đất, tấn than", [180, 60]], ["Tkm", [1125, 450]]]);
  });
});

describe("Mẫu 3A: bảng trên màn hình và file Excel khớp nhau về ô gộp", () => {
  const { lines } = toLines(KT_SPECS["KT-03A"], [
    raw(["1", "935", "Đất", "Nổ mìn", "10TTCS", "-70", "125", "P14", "Băng tải", "2.5"], [5, 100, 250, 625]),
    raw(["1", "936", "Đất", "Nổ mìn", "10TTCS", "-70", "125", "P14", "Băng tải", "2.5"], [4, 80, 200, 500]),
    raw(["2", "935", "Than", "Than NK", "11ĐCS", "80", "230", "HT7", "220", "7.5"], [2, 0, 60, 450]),
  ]);
  const table = buildCross(KT_SPECS["KT-03A"], lines);
  const width = 2 + table.columns.length;

  it("mọi hàng phủ đủ số cột, không ô nào chồng lên ô gộp", () => {
    const html = renderToStaticMarkup(createElement(Daily3aTable, { table, empty: "" }));
    const used = new Set<string>();
    const rows = [...html.matchAll(/<tr[^>]*>(.*?)<\/tr>/g)].map((m) => [...m[1].matchAll(/<t[hd]([^>]*)>/g)].map((c) => ({
      cs: Number(/colspan="(\d+)"/i.exec(c[1])?.[1] ?? 1), rs: Number(/rowspan="(\d+)"/i.exec(c[1])?.[1] ?? 1),
    })));
    rows.forEach((cells, r) => {
      let c = 0;
      for (const cell of cells) {
        while (used.has(`${r}:${c}`)) c++;
        for (let i = 0; i < cell.rs; i++) for (let j = 0; j < cell.cs; j++) used.add(`${r + i}:${c + j}`);
        c += cell.cs;
      }
    });
    rows.forEach((_, r) => expect([...used].filter((k) => k.startsWith(`${r}:`)).length, `hàng ${r}`).toBe(width));
    // 7 hàng thuộc tính + "Số xe" + 2 xe + Cộng ca 1 + 1 xe + Cộng ca 2 + 3 dòng cả ngày
    expect(rows).toHaveLength(16);
  });

  it("xuất Excel không lỗi gộp ô, đúng nhãn và số", async () => {
    await exportDaily3a(table, { unit: "PXVT1", formCode: "MẪU 03A-PXVT-KT", title: "BÁO CÁO" }, "Ghi chú", ["Người lập biểu", "Quản đốc"], [], "a.xlsx");
    const ws = saved.wb!.worksheets[0];
    expect(ws.getCell(6, 1).value).toBe("Chủng loại hàng");
    expect(ws.getCell(13, 1).value).toBe("Số xe");
    expect([ws.getCell(14, 1).value, ws.getCell(14, 2).value, ws.getCell(14, 3).value]).toEqual(["Ca 1", "935", 5]);
    expect(ws.getCell(16, 1).value).toBe("Cộng ca 1");
    expect(ws.getCell(19, 1).value).toBe("Cộng cả ngày");
    expect(ws.getCell(21, 2).value).toBe("Tkm");
  });
});
