import { describe, expect, it } from "vitest";
import { parseQuickItem, validateFields, type QuickCatalogs, type QuickValueCol } from "../src/modules/catalog/std/stdQuickParse";

// Danh mục mô phỏng theo dữ liệu thật: nhóm vỉa có "_" và dấu cách trong mã, máy xúc có dấu chấm cuối, hậu tố nhiều đoạn…
const cat: QuickCatalogs = {
  seamGroups: [{ code: "13-1." }, { code: "12." }, { code: "10." }, { code: "PAXlyBunMoong2026_13-1." }, { code: "PASutLun2026_13-1." }, { code: "Ngoài Ktr" }],
  excavators: [{ code: "P16." }, { code: "P11." }, { code: "P9." }, { code: "P15." }, { code: "P29." }],
  excavationAreas: [{ code: "CS" }, { code: "KC" }],
  mudMarks: [{ name: "Dbun" }, { name: "Bun" }],
  suffixes: [{ suffix: "BK" }, { suffix: "dthai" }, { suffix: "SPNT" }],
};
const cols: QuickValueCol[] = [
  { key: "m3", label: "Đất (m3)" },
  { key: "vtke", label: "V Tke" },
];
const parse = (text: string, nums: string[] = []) => parseQuickItem({ text, nums }, cat, cols);

describe("parseQuickItem — tách khoá dựa vào danh mục", () => {
  it("khoá chuẩn 4 phần", () => {
    const p = parse("13-1._75_P16._CS");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toEqual({ seamGroup: "13-1.", benchGroup: "75", excavator: "P16.", mudMark: "", excavationArea: "CS", suffix: "" });
  });
  it("không phân biệt hoa/thường và dấu chấm cuối → trả về mã chuẩn của danh mục", () => {
    const p = parse("13-1._75_p16_cs");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ excavator: "P16.", excavationArea: "CS" });
  });
  it("nhóm vỉa có dấu _ trong mã (PAXlyBunMoong2026_13-1.)", () => {
    const p = parse("PAXlyBunMoong2026_13-1._-165_p11._CS");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ seamGroup: "PAXlyBunMoong2026_13-1.", benchGroup: "-165", excavator: "P11.", excavationArea: "CS" });
  });
  it("nhóm vỉa có dấu cách trong mã (Ngoài Ktr)", () => {
    const p = parse("Ngoài Ktr_45_P9._CS");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ seamGroup: "Ngoài Ktr", benchGroup: "45", excavator: "P9.", excavationArea: "CS" });
  });
  it("nhóm vỉa ngắn không bị nhầm với nhóm vỉa dài chứa nó", () => {
    expect(parse("PASutLun2026_13-1._75_P16._CS").row.fields.seamGroup).toBe("PASutLun2026_13-1.");
    expect(parse("13-1._75_P16._CS").row.fields.seamGroup).toBe("13-1.");
  });
  it("hậu tố nhiều đoạn BK_dthai", () => {
    const p = parse("12._150_P15._CS_BK_dthai");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ excavationArea: "CS", suffix: "BK_dthai", mudMark: "" });
  });
  it("hậu tố đơn, và ô trống ở giữa (hai dấu gạch dưới liền nhau) không làm lệch ký hiệu bùn/khu vực", () => {
    expect(parse("12._150_P15._CS_BK").row.fields).toMatchObject({ excavationArea: "CS", suffix: "BK" });
    const p = parse("13-1._75_P16._CS__SPNT");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ excavationArea: "CS", suffix: "SPNT", mudMark: "" });
  });
  it("có ký hiệu bùn", () => {
    const p = parse("10._-195_p29._Dbun_CS_BK");
    expect(p.ok).toBe(true);
    expect(p.row.fields).toMatchObject({ excavator: "P29.", mudMark: "Dbun", excavationArea: "CS", suffix: "BK" });
  });
  it("giá trị chưa có trong danh mục → đỏ + gợi ý tạo", () => {
    const p = parse("13-1._75_P99._CS");
    expect(p.ok).toBe(false);
    expect(p.missing).toEqual([{ kind: "excavator", value: "P99." }]);
  });
  it("thiếu phần → báo lỗi chứ không ném lỗi", () => {
    expect(parse("13-1._75").ok).toBe(false);
  });
  it("ô số liệu theo thứ tự cột; không phải số thì đỏ", () => {
    const ok = parse("13-1._75_P16._CS", ["11.8", "12,02"]);
    expect(ok.row.values).toEqual({ m3: "11.8", vtke: "12.02" });
    expect(parse("13-1._75_P16._CS", ["abc"]).ok).toBe(false);
  });
});

describe("validateFields — người dùng gõ tay đè ô khoá", () => {
  const f = { seamGroup: "13-1.", benchGroup: "75", excavator: "p16", mudMark: "", excavationArea: "cs", suffix: "bk_dthai" };
  it("khớp danh mục thì đổi về mã chuẩn (kể cả hậu tố nhiều đoạn)", () => {
    const v = validateFields(f, cat);
    expect(v.problems).toEqual([]);
    expect(v.fields).toMatchObject({ excavator: "P16.", excavationArea: "CS", suffix: "BK_dthai" });
  });
  it("thiếu ô bắt buộc / sai số / chưa có trong danh mục", () => {
    expect(validateFields({ ...f, excavationArea: "" }, cat).problems.join()).toContain("Thiếu khu vực xúc");
    expect(validateFields({ ...f, benchGroup: "x" }, cat).problems.join()).toContain("không phải số");
    const v = validateFields({ ...f, excavator: "Zzz" }, cat);
    expect(v.missing).toEqual([{ kind: "excavator", value: "Zzz" }]);
  });
});

// 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ"): mỗi lỗi kèm ô liên quan để bảng xem trước tô đỏ đúng ô
describe("issues — lỗi kèm ô khoá / ô số liên quan", () => {
  it("cùng chữ, cùng thứ tự với problems", () => {
    const p = parse("13-1._75_P99._CS", ["abc"]);
    expect(p.issues.map((x) => x.msg)).toEqual(p.problems);
    expect(p.issues.find((x) => x.msg.startsWith("Máy xúc"))?.fields).toEqual(["excavator"]);
    expect(p.issues.find((x) => x.msg.startsWith("Ô số liệu"))?.nums).toEqual([0]);
  });
  it("khoá thiếu phần → ô khoá ghép", () => {
    expect(parse("13-1._75").issues[0].fields).toEqual(["key"]);
  });
  it("validateFields: ô gõ tay sai → đúng ô đó", () => {
    const v = validateFields({ seamGroup: "13-1.", benchGroup: "x", excavator: "P16.", mudMark: "", excavationArea: "", suffix: "" }, cat);
    expect(v.issues.map((x) => x.msg)).toEqual(v.problems);
    expect(v.issues.flatMap((x) => x.fields)).toEqual(["benchGroup", "excavationArea"]);
  });
});
