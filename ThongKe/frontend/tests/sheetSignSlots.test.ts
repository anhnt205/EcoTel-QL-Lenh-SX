// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import SheetGrid from "../src/modules/report/sheet/SheetGrid";
import { findSignSlots, isSignTitle } from "../src/modules/report/sheet/sheetSignSlots";
import { signatureStyle } from "../src/modules/sign/signDoc";

const dir = resolve(__dirname, "../src/modules/report/sheet/models");
const slotsOf = (file: string) => {
  const model = JSON.parse(readFileSync(resolve(dir, file), "utf8"));
  const html = renderToStaticMarkup(createElement(SheetGrid, { model, overrides: {}, year: 2026, month: 12, readOnly: true }));
  return [...html.matchAll(/<td data-sign-slot="([^"]*)"[^>]*>(?:<span data-sign-name="true">([^<]*)<\/span>)?/g)].map((m) => ({ title: m[1].replace(/\n/g, " / "), name: (m[2] ?? "").trim() }));
};

describe("chỗ ký có sẵn trong tờ mẫu", () => {
  it("nhận chức danh, bỏ dòng Nơi nhận và ghi chú", () => {
    for (const t of ["Quản đốc ", "   Phòng KT", "Phó Phòng", "KT. GIÁM ĐỐC", "K/T KẾ TOÁN TRƯỞNG", "Người lập biểu", "Phòng Vật Tư"]) expect(isSignTitle(t)).toBe(true);
    for (const t of ["- Giám Đốc, Các PGĐ (e-copy);", "-Phòng TCLĐ (e-copy);", "Phạm Đăng Linh", "NLĐM được tính theo QĐ số 1828/QĐ-TCS-HĐQT"]) expect(isSignTitle(t)).toBe(false);
  });

  it("ghép chức danh nhiều dòng với tên đứng dưới; chưa có tên thì chừa ô trống cùng hàng", () => {
    const cell = (id: number, row: number, col: number, text: string) => ({ id, row, col, span: 1, text });
    const slots = findSignSlots([cell(1, 10, 1, "Quản đốc"), cell(2, 10, 8, "Phòng KT"), cell(3, 11, 8, "Phó Phòng"), cell(4, 16, 1, "Nguyễn Văn A")]);
    expect(slots.map((s) => [s.title, s.name, s.nameRow])).toEqual([["Quản đốc", "Nguyễn Văn A", 16], ["Phòng KT\nPhó Phòng", "", 16]]);
  });

  it("Công trường STTT: đúng các chức danh đang hiện", () => {
    expect(slotsOf("NTNL-CTR-STTT.json")).toEqual([
      { title: "Quản đốc", name: "Ngô Đình Đức" },
      { title: "Phòng KT / Phó Phòng", name: "Phạm Đăng Linh" },
      { title: "Phòng CV", name: "Nguyễn Thế Tùng" },
      { title: "Phòng Vật tư", name: "Nguyễn Ánh Dương" },
    ]);
  });

  it("\"Phó Phòng\" thuộc khối thẳng cột ngay trên, không thuộc khối bên cạnh", () => {
    expect(slotsOf("NTNL-CTR-KT2.json").map((s) => s.title)).toEqual(["Quản đốc", "Phòng KT / Phó Phòng", "Phòng CV", "Phòng Vật Tư"]);
  });

  it("chữ ký co theo cỡ chữ của tờ và không cao quá khoảng trống giữa chức danh với tên", () => {
    const model = JSON.parse(readFileSync(resolve(dir, "NTNL-CTR-STTT.json"), "utf8"));
    const html = renderToStaticMarkup(createElement(SheetGrid, { model, overrides: {}, year: 2026, month: 12, readOnly: true }));
    const rooms = [...html.matchAll(/data-sign-room="(\d+)"/g)].map((m) => Number(m[1]));
    expect(rooms).toHaveLength(4);
    for (const room of rooms) expect(room).toBeGreaterThanOrEqual(40);
    expect(signatureStyle(true, rooms[0])).toContain(`height:min(3.6em,${rooms[0]}px)`);
    expect(signatureStyle(true, 10)).toContain("min(3.6em,28px)");
    expect(signatureStyle(false)).toContain("height:3.6em;max-width:12em");
  });

  it("mọi tờ mẫu có khối ký đều ra chỗ ký", () => {
    const all = Object.fromEntries(readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => [f.replace(".json", ""), slotsOf(f).map((s) => `${s.title}: ${s.name || "—"}`)]));
    for (const [name, slots] of Object.entries(all)) if (!name.startsWith("KSX-")) expect(slots.length, name).toBeGreaterThan(1);
  });
});
