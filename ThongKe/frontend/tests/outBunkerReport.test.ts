import ExcelJS from "exceljs";
import { describe, expect, it } from "vitest";
import { fillOutSheet } from "@/modules/report/conveyor/outExcel";
import { buildOutSheet, defaultOutDoc, parseDensity, type OutRow } from "@/modules/report/conveyor/outLogic";
import { normalizeDoc } from "@/modules/report/conveyor/conveyorLogic";

const r = (day: number, excavator: string, unit: string, vehicle: string, trips: number, m3: number): OutRow => ({
  date: `2026-01-${String(day).padStart(2, "0")}`, excavator, unit, vehicle, trips, m3, pending: 0,
});
// số liệu y như file Excel mẫu của chủ dự án (ngày 16, 17, 29)
const rows: OutRow[] = [
  r(16, "HT6.", "VT5", "101", 20, 440), r(16, "HT6.", "VT5", "118", 17, 374), r(16, "HT6.", "VT9", "69", 2, 44), r(16, "HT6.", "VT9", "505", 18, 396),
  r(17, "HT6.", "VT9", "69", 10, 220), r(17, "HT6.", "VT9", "424", 12, 264),
  r(29, "P10.", "VT5", "96", 8, 176), r(29, "P10.", "VT5", "116", 21, 308.7),
];

describe("báo cáo Đá xúc ra khỏi bunke băng tải", () => {
  it("cộng theo ngày, ghi ngày / máy xúc / PXVT chỉ ở dòng đầu, tấn = tròn(thể trọng × m3)", () => {
    const s = buildOutSheet(rows, undefined, 2.637);
    const kinds = s.lines.map((l) => l.kind);
    expect(kinds).toEqual(["item", "item", "item", "item", "day", "item", "item", "day", "item", "item", "day"]);
    expect(s.lines[0]).toMatchObject({ day: "16", excavator: "HT6.", unit: "VT5", vehicle: "101", trips: 20, m3: 440, ton: 1160 });
    expect(s.lines[1]).toMatchObject({ day: "", excavator: "", unit: "", vehicle: "118" });
    expect(s.lines[2]).toMatchObject({ unit: "VT9", vehicle: "69" });
    expect(s.lines[4]).toMatchObject({ kind: "day", day: "Ngày 16", trips: 57, m3: 1254, ton: 3307 });
    expect(s.total.trips).toBe(57 + 22 + 29);
    expect(s.total.ton).toBe(Math.round(2.637 * (1254 + 484 + 484.7)));
  });

  it("lọc máy xúc / PXVT / số xe thì bảng và tổng chỉ tính phần còn hiện", () => {
    const s = buildOutSheet(rows, { areas: ["VT9"], floors: [], excavators: [] }, 2.637);
    expect(s.total.trips).toBe(20 + 17 + 8 + 21);
    expect(s.options.units).toEqual(["VT5", "VT9"]);
    const none = buildOutSheet(rows, { areas: [], floors: [], excavators: ["P10."] }, 2.637);
    expect(none.lines.filter((l) => l.kind === "day").map((l) => l.day)).toEqual(["Ngày 16", "Ngày 17"]);
  });

  it("chưa có thể trọng thì tấn = 0; thể trọng gõ kiểu Việt Nam hay quốc tế đều đọc được", () => {
    expect(buildOutSheet(rows, undefined, null).total.ton).toBe(0);
    expect(parseDensity("2,637")).toBe(2.637);
    expect(parseDensity(" 2.637 ")).toBe(2.637);
    expect(parseDensity("")).toBeNull();
    expect(parseDensity("abc")).toBeNull();
  });

  it("giữ thể trọng khi đọc lại bản lưu, và bản lưu cũ chưa có thể trọng lấy mặc định", () => {
    const base = defaultOutDoc(2026, 1);
    expect(normalizeDoc({ density: "2,7" }, false, base, 2026, 1).density).toBe("2,7");
    expect(normalizeDoc({}, false, base, 2026, 1).density).toBe("2,637");
  });

  it("Excel: công thức tham chiếu ô thể trọng D1, tổng cộng khớp số trên màn hình", async () => {
    const doc = defaultOutDoc(2026, 1);
    const s = buildOutSheet(rows, undefined, 2.637);
    const wb = new ExcelJS.Workbook();
    const ws = fillOutSheet(wb, s, doc, 2026, 1);
    expect(ws.getCell("D1").value).toBe(2.637);
    expect(ws.getCell("A10").value).toBe("NGÀY");
    expect((ws.getCell("G11").value as { formula: string }).formula).toBe("$D$1");
    expect((ws.getCell("H11").value as { formula: string }).formula).toBe("ROUND(G11*F11,0)");
    const total = 11 + s.lines.length;
    expect(ws.getCell(`A${total}`).value).toBe("Tổng cộng");
    expect((ws.getCell(`E${total}`).value as { result: number }).result).toBe(s.total.trips);
    expect((ws.getCell(`H${total}`).value as { result: number }).result).toBe(s.total.ton);
    const buf = await wb.xlsx.writeBuffer();
    expect(buf.byteLength).toBeGreaterThan(1000);
  });
});
