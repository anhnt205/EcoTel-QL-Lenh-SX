import { describe, expect, it } from "vitest";
import type { DeptEntry } from "../src/modules/deptentry/entryLogic";
import { LINES, blankCard, calcLines, cardProblems, cardRowOf, emptyLine, loadCard, nextCard, pasteGrid, planSave, totalsOf, type Card } from "../src/modules/deptentry/theKho";

const line = (o: Partial<ReturnType<typeof emptyLine>>) => ({ ...emptyLine(), ...o });
const entry = (id: number, date: string, data: Record<string, unknown>): DeptEntry => ({ id, reportDate: date, shiftName: "", data });

describe("Thẻ kho — tồn", () => {
  it("tồn = tồn dòng trước + nhập − xuất, dòng đầu từ 0; dòng trống không có tồn", () => {
    const lines = [line({ nhap: "100" }), line({ xuat: "30" }), emptyLine(), line({ nhap: "5,5", xuat: "1" })];
    const c = calcLines(lines);
    expect(c.map((x) => x.ton)).toEqual([100, 70, null, 74.5]);
    expect(totalsOf(lines, c)).toEqual({ nhap: 105.5, xuat: 31, tonCuoi: 74.5 });
  });

  it("gõ số vào ô Tồn đặt lại số tồn, các dòng sau tính tiếp từ đó", () => {
    const lines = [line({ ton: "500", noiDung: "Tồn đầu kỳ" }), line({ nhap: "10" }), line({ ton: "200" }), line({ xuat: "50" })];
    const c = calcLines(lines);
    expect(c.map((x) => x.ton)).toEqual([500, 510, 200, 150]);
    expect(c.map((x) => x.typed)).toEqual([true, false, true, false]);
  });
});

describe("Thẻ kho — lưu / đọc", () => {
  const card = (): Card => {
    const c = blankCard({ ngayLap: "05/12/2026", toSo: "3", khoThan: "Kho 1", chungLoai: "Than cục 2", nguoiLap: "Nguyễn A" });
    c.lines[0] = line({ ngay: "01/12/2026", ctNhap: "PN01", noiDung: "Nhập kho", nhap: "100" });
    c.lines[1] = line({ ngay: "02/12/2026", ctXuat: "PX01", noiDung: "Xuất bán", xuat: "30,5" });
    return c;
  };

  it("tờ mới: một bản ghi đầu tờ + mỗi dòng có số một bản ghi, cùng mã tờ và ngày lập", () => {
    const { id, plan } = planSave(card(), []);
    expect(plan.updates).toEqual([]);
    expect(plan.deletes).toEqual([]);
    expect(plan.creates).toHaveLength(3);
    expect(plan.creates.every((p) => p.reportDate === "2026-12-05" && p.data.card === id)).toBe(true);
    expect(plan.creates[0].data).toMatchObject({ hdr: 1, toSo: "3", khoThan: "Kho 1", dvt: "Tấn", soDong: 2, tongNhap: 100, tongXuat: 30.5, tonCuoi: 69.5 });
    expect(plan.creates[2].data).toMatchObject({ stt: 2, ngay: "2026-12-02", ctXuat: "PX01", xuat: 30.5 });
    // dữ liệu hợp luật máy chủ: ≤ 60 ô, khoá chữ-số-gạch dưới, giá trị phẳng
    for (const p of plan.creates) {
      expect(Object.keys(p.data).length).toBeLessThanOrEqual(60);
      for (const [k, v] of Object.entries(p.data)) {
        expect(k).toMatch(/^[A-Za-z0-9_]{1,40}$/);
        expect(["string", "number"]).toContain(typeof v);
      }
    }
  });

  it("đọc lại đúng tờ; sửa thì cập nhật bản ghi cũ, dòng thừa bị xoá, dòng thêm được tạo", () => {
    const first = planSave(card(), []);
    const saved = first.plan.creates.map((p, i) => entry(100 + i, p.reportDate, p.data));
    const back = loadCard(saved) as Card;
    expect(back.id).toBe(first.id);
    expect(back.head).toMatchObject({ ngayLap: "05/12/2026", toSo: "3", khoThan: "Kho 1", dvt: "Tấn" });
    expect(back.lines[0]).toMatchObject({ ngay: "01/12/2026", ctNhap: "PN01", nhap: "100" });
    expect(back.lines[1]).toMatchObject({ ctXuat: "PX01", xuat: "30.5" });
    expect(back.lines[2]).toEqual(emptyLine());
    expect(back.lines).toHaveLength(LINES);

    // sửa: bỏ dòng 2, thêm dòng 3 → 1 cập nhật đầu tờ + 1 cập nhật dòng + 1 xoá hoặc tạo
    back.lines[1] = emptyLine();
    back.lines[2] = line({ nhap: "7" });
    const second = planSave(back, saved);
    expect(second.id).toBe(first.id);
    expect(second.plan.updates.map(([id]) => id)).toEqual([100, 101, 102]);
    expect(second.plan.creates).toEqual([]);
    expect(second.plan.deletes).toEqual([]);
    back.lines[2] = emptyLine();
    const third = planSave(back, saved);
    expect(third.plan.updates.map(([id]) => id)).toEqual([100, 101]);
    expect(third.plan.deletes).toEqual([102]);
  });

  it("danh sách lấy từ bản ghi đầu tờ; kiểm lỗi trước khi lưu", () => {
    const { plan } = planSave(card(), []);
    const row = cardRowOf(entry(1, "2026-12-05", plan.creates[0].data));
    expect(row).toMatchObject({ ngayLap: "05/12/2026", toSo: "3", soDong: "2", tonCuoi: "69.5", khoThan: "Kho 1" });
    expect(cardProblems(card())).toEqual([]);
    const bad = card();
    bad.head.ngayLap = "";
    bad.lines[3] = line({ ngay: "31/02/2026", nhap: "abc" });
    expect(cardProblems(bad)).toHaveLength(3);
  });

  it("tờ tiếp theo: Tờ số + 1, giữ thông tin đầu tờ, dòng đầu mang số tồn sang", () => {
    const n = nextCard(card(), 69.5);
    expect(n.head).toMatchObject({ toSo: "4", ngayLap: "", khoThan: "Kho 1", chungLoai: "Than cục 2", nguoiLap: "Nguyễn A" });
    expect(n.id).toBe("");
    expect(n.lines[0]).toMatchObject({ noiDung: "Tồn chuyển sang", ton: "69.5" });
    expect(calcLines(n.lines)[0].ton).toBe(69.5);
  });
});

describe("Thẻ kho — dán từ Excel", () => {
  it("dán cả dòng có cột STT: bỏ STT, kể cả khi ô trống cuối dòng đã bị cắt", () => {
    const { lines, count } = pasteGrid(blankCard().lines, 0, 0, [["1", "01/12/2026", "PN01", "", "Nhập kho", "100"], ["2", "02/12/2026", "", "PX01", "Xuất bán", "", "30,5"]]);
    expect(count).toBe(2);
    expect(lines[0]).toMatchObject({ ngay: "01/12/2026", ctNhap: "PN01", noiDung: "Nhập kho", nhap: "100" });
    expect(lines[1]).toMatchObject({ ctXuat: "PX01", xuat: "30,5" });
  });

  it("dán khối bắt đầu ở Ngày (không STT) và từ giữa dòng; quá 33 dòng thì cắt; '-' là trống", () => {
    const a = pasteGrid(blankCard().lines, 5, 0, [["03/12/2026", "-", "PX02"]]);
    expect(a.lines[5]).toMatchObject({ ngay: "03/12/2026", ctNhap: "", ctXuat: "PX02" });
    const b = pasteGrid(blankCard().lines, 4, 4, [["10", "2"], ["20", "3"]]);
    expect(b.lines[4]).toMatchObject({ nhap: "10", xuat: "2" });
    expect(b.lines[5]).toMatchObject({ nhap: "20", xuat: "3" });
    const c = pasteGrid(blankCard().lines, LINES - 1, 0, [["01/12/2026"], ["02/12/2026"]]);
    expect(c.count).toBe(1);
  });
});
