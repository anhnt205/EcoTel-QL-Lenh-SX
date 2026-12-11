import ExcelJS from "exceljs";
import * as XLSX from "xlsx";
import { describe, expect, it } from "vitest";
import { KHOAN_CONFIG } from "@/modules/deptentry/entryConfigs";
import type { DeptEntry, RowCtx } from "@/modules/deptentry/entryLogic";
import { fillKhoanWorkbook, monthRoster, planKhoanImport, readKhoanSheets } from "@/modules/deptentry/khoanWorkbook";

const machines = [
  { value: "CBW 9 - Loại C", group: "Máy khoan điện" },
  { value: "CBW 10 - Loại C", group: "Máy khoan điện" },
  { value: "DML K04 - Loại C", group: "Máy khoan DML" },
];
const factors = new Map([["máy khoan dml", 3.65]]);
const entry = (id: number, day: string, shift: string, drillName: string, data: Record<string, unknown>, note = ""): DeptEntry => ({
  id,
  reportDate: `2026-12-${day}`,
  shiftName: shift,
  note,
  data: { drillName, machineType: machines.find((m) => m.value === drillName)!.group, sheetOrder: id, ...data },
});
const entries = [
  entry(1, "01", "1", "CBW 9 - Loại C", { drillingPoint: "+35/NCS", hardness: 12, planMeters: 60, meters: 118, hours: 6.5 }),
  entry(2, "01", "1", "CBW 10 - Loại C", {}, "Trung tu"),
  entry(3, "01", "2", "DML K04 - Loại C", { planMeters: 112, meters: 80, fuelActual: 434 }),
];
const ctx: RowCtx = {
  shifts: ["1", "2", "3"].map((v) => ({ value: v, label: `Ca ${v}` })),
  opts: { drillName: machines.map((m) => ({ value: m.value, label: m.value })), drillingPoint: [{ value: "+35/NCS", label: "+35/NCS" }] },
  factors,
};

const build = () => {
  const wb = new ExcelJS.Workbook();
  fillKhoanWorkbook(wb, KHOAN_CONFIG, { year: 2026, month: 12, shifts: ["1", "2", "3"], machines, latest: [], entries, factors });
  return wb;
};
/** đọc như trình duyệt: SheetJS → bảng chữ */
const grids = (buf: ArrayBuffer) => {
  const book = XLSX.read(buf, { type: "array" });
  return book.SheetNames.map((name) => ({
    name,
    grid: XLSX.utils.sheet_to_json<unknown[]>(book.Sheets[name], { header: 1, defval: "", raw: true, blankrows: true, range: 0 }).map((l) => Array.from(l, (v) => String(v ?? "").trim())),
  }));
};
const readBack = async (wb: ExcelJS.Workbook) => readKhoanSheets(KHOAN_CONFIG, grids((await wb.xlsx.writeBuffer()) as ArrayBuffer), machines);
const shiftId = (name: string) => Number(name) * 10;

describe("file Excel Công trường Khoan theo tháng", () => {
  it("mỗi ngày một sheet, 3 ca, số đúng chỗ; ngày chưa nhập chỉ có tên máy", () => {
    const wb = build();
    expect(wb.worksheets).toHaveLength(31 + 2);
    expect(wb.worksheets.map((w) => w.name).slice(29)).toEqual(["30-12", "31-12", "TỔNG HỢP T12", "TH"]);
    const ws = wb.getWorksheet("01-12")!;
    expect(ws.getCell("A3").value).toBe("Ca 1, Ngày 01 tháng 12 năm 2026");
    expect([ws.getCell("B7").value, ws.getCell("C7").value, ws.getCell("F7").value, ws.getCell("N7").value]).toEqual(["CBW 9 - Loại C", "+35/NCS", 118, 1]);
    expect(ws.getCell("M8").value).toBe("Trung tu");
    const dml = [...Array(30).keys()].map((i) => i + 1).find((r) => ws.getCell(r, 2).value === "DML K04 - Loại C")!;
    expect((ws.getCell(dml, 8).value as { formula: string }).formula).toContain(`+N(I${dml})`); // NL ĐM cộng di chuyển
    const empty = wb.getWorksheet("02-12")!;
    expect([empty.getCell("B7").value, empty.getCell("C7").value, empty.getCell("D7").value, empty.getCell("E7").value]).toEqual(["CBW 9 - Loại C", null, null, null]);
    expect(monthRoster(KHOAN_CONFIG, { machines, latest: [], entries: [...entries, entry(9, "01", "1", "CBW 9 - Loại C", {})] })[0].count).toBe(2);
  });

  it("tải lại nguyên file: không đổi gì; sửa một ô thì cập nhật đúng bản ghi; gõ thêm thì tạo mới đúng ngày / ca", async () => {
    const wb = build();
    const same = planKhoanImport(KHOAN_CONFIG, (await readBack(wb)).lines, entries, ctx, shiftId);
    expect([same.creates.length, same.updates.length, same.unchanged, same.errors]).toEqual([0, 0, 3, []]);

    wb.getWorksheet("01-12")!.getCell("F7").value = 90;
    const d2 = wb.getWorksheet("02-12")!;
    d2.getCell("F7").value = 60;
    d2.getCell("E7").value = 60;
    const read = await readBack(wb);
    const plan = planKhoanImport(KHOAN_CONFIG, read.lines, entries, ctx, shiftId);
    expect(plan.errors).toEqual([]);
    expect(plan.updates.map((u) => [u.id, u.payload.data.meters, u.payload.data.sheetOrder])).toEqual([[1, 90, 1]]);
    expect(plan.creates.map((c) => [c.reportDate, c.shiftId, c.data.drillName, c.data.meters, c.data.ratio])).toEqual([["2026-12-02", 10, "CBW 9 - Loại C", 60, 100]]);
    expect(read.unknown).toEqual([]);
  });

  it("file tự làm (không có mã): ô trống không xoá số đang có; chỉ để sẵn vị trí / ĐM thì bỏ qua; trùng tiêu đề ca báo lỗi", () => {
    const sheet = (name: string, title: string, f: string, extra = "") => ({
      name,
      grid: [[title], ["STT", "Tên TB"], ["A", "Khoan điện"], ["1", "CBW 9 - Loại C", "+35/NCS", "", "60", f, "", "", "", "", "", "", extra], ["", "TỔNG NGÀY"], ["1", "CBW 10 - Loại C", "", "", "", "999"]],
    });
    const title = "Ca 1, Ngày  01  tháng  12  năm 2026".replace(/\s+/g, " ");
    const keep = readKhoanSheets(KHOAN_CONFIG, [sheet("a", title, "", "Chờ điện")], machines);
    expect(keep.lines).toHaveLength(1); // dòng dưới "TỔNG NGÀY" không tính
    const plan = planKhoanImport(KHOAN_CONFIG, keep.lines, entries, ctx, shiftId);
    expect(plan.updates.map((u) => [u.id, u.payload.data.meters, u.payload.note])).toEqual([[1, 118, "Chờ điện"]]);
    const nothing = readKhoanSheets(KHOAN_CONFIG, [sheet("b", "Ca 3, Ngày 05 tháng 12 năm 2026", "")], machines);
    expect(planKhoanImport(KHOAN_CONFIG, nothing.lines, entries, ctx, shiftId).creates).toHaveLength(0);
    const twice = readKhoanSheets(KHOAN_CONFIG, [sheet("a", title, "1"), sheet("b", title, "2")], machines);
    expect(planKhoanImport(KHOAN_CONFIG, twice.lines, entries, ctx, shiftId).errors[0]).toContain("cùng ghi Ca 1");
  });
});
