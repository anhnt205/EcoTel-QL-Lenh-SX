import { describe, expect, it } from "vitest";
import type { DeptEntry } from "../src/modules/deptentry/entryLogic";
import { LINES, addDay, blankCard, calcLines, cardProblems, cardRowOf, emptyLine, loadCard, nextCard, nextDayAfter, openingLine, pasteGrid, planSave, tonHidden, totalsOf, type Card } from "../src/modules/deptentry/theKho";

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

  it("dán khối bắt đầu ở Ngày (không STT) và từ giữa dòng; quá số dòng của tờ thì cắt; '-' là trống", () => {
    const a = pasteGrid(blankCard().lines, 5, 0, [["03/12/2026", "-", "PX02"]]);
    expect(a.lines[5]).toMatchObject({ ngay: "03/12/2026", ctNhap: "", ctXuat: "PX02" });
    const b = pasteGrid(blankCard().lines, 4, 4, [["10", "2"], ["20", "3"]]);
    expect(b.lines[4]).toMatchObject({ nhap: "10", xuat: "2" });
    expect(b.lines[5]).toMatchObject({ nhap: "20", xuat: "3" });
    const c = pasteGrid(blankCard().lines, LINES - 1, 0, [["01/12/2026"], ["02/12/2026"]]);
    expect(c.count).toBe(1);
  });
});

describe("Thẻ kho — thêm ngày như thẻ giấy", () => {
  it("một ngày = 3 dòng: Nhập sau CB (N-), Nhập bù ẩm nghiền (N-), Xuất tiêu thụ (X-); ngày kế tiếp nối sau dòng cuối", () => {
    const base = blankCard().lines;
    base[0] = openingLine();
    base[0].ton = "1500";
    const a = addDay(base, "01/10/2026");
    expect(a?.at).toBe(1);
    expect(a?.lines.slice(1, 4)).toEqual([
      line({ ngay: "01/10/2026", ctNhap: "N-", noiDung: "Nhập sau CB" }),
      line({ ngay: "01/10/2026", ctNhap: "N-", noiDung: "Nhập bù ẩm nghiền" }),
      line({ ngay: "01/10/2026", ctXuat: "X-", noiDung: "Xuất tiêu thụ" }),
    ]);
    expect(nextDayAfter(a!.lines, "")).toBe("02/10/2026");
    const b = addDay(a!.lines, nextDayAfter(a!.lines, ""));
    expect(b?.at).toBe(4);
    expect(b?.lines[4].ngay).toBe("02/10/2026");
    // dòng tồn đầu kỳ giữ nguyên số tồn gõ tay làm gốc cho các dòng sau
    expect(calcLines(a!.lines.map((l, i) => (i === 1 ? { ...l, nhap: "2016,22" } : l)))[1].ton).toBe(3516.22);
  });

  it("chưa có dòng nào có ngày thì lấy ngày dự phòng; tờ không đủ 3 dòng trống thì không thêm", () => {
    expect(nextDayAfter(blankCard().lines, "05/10/2026")).toBe("05/10/2026");
    const full = blankCard().lines;
    full[LINES - 2] = line({ noiDung: "x" });
    expect(addDay(full, "01/10/2026")).toBeNull();
    // đủ 16 ngày + dòng đầu kỳ trong một tờ (thẻ giấy in 2 mặt)
    let cur = blankCard().lines;
    cur[0] = openingLine();
    for (let d = 0; d < 16; d++) cur = addDay(cur, "01/10/2026")!.lines;
    expect(addDay(cur, "17/10/2026")).toBeNull();
  });
});

describe("Thẻ kho — tên phiên bản (2026-12-20)", () => {
  it("tên phiên bản được lưu ở bản ghi đầu tờ, đọc lại đúng, hiện ở danh sách; bản mới (id trống) tạo tờ riêng, không đụng tờ gốc", () => {
    const c = blankCard({ ngayLap: "05/12/2026", toSo: "3", tenBan: "Chốt tháng 12" });
    c.lines[0] = line({ ngay: "01/12/2026", nhap: "100" });
    const { id, plan } = planSave(c, []);
    expect(plan.creates[0].data.tenBan).toBe("Chốt tháng 12");
    const saved = plan.creates.map((p, i) => entry(i + 1, "2026-12-05", p.data));
    expect(loadCard(saved)?.head.tenBan).toBe("Chốt tháng 12");
    expect(cardRowOf(saved[0]).tenBan).toBe("Chốt tháng 12");
    // lưu thành bản mới: cùng số liệu, id trống, base rỗng → chỉ tạo mới, không sửa / xoá bản ghi nào của tờ gốc
    const copy: Card = { ...loadCard(saved)!, id: "", head: { ...loadCard(saved)!.head, tenBan: "Bản nháp" } };
    const r = planSave(copy, []);
    expect(r.id).not.toBe(id);
    expect(r.plan.updates).toHaveLength(0);
    expect(r.plan.deletes).toHaveLength(0);
    expect(r.plan.creates[0].data.tenBan).toBe("Bản nháp");
  });

  it("tờ tiếp theo không mang tên phiên bản cũ", () => {
    expect(nextCard(blankCard({ tenBan: "Bản A", toSo: "1" }), null).head.tenBan).toBe("");
  });
});

describe("Thẻ kho — thành phần ký động (2026-12-23)", () => {
  it("tờ mới có 5 chức danh theo mẫu, họ tên trống", async () => {
    const { DEFAULT_SIGNER_TITLES, signersOf } = await import("../src/modules/deptentry/theKho");
    expect(signersOf(blankCard()).map((x) => x.title)).toEqual(DEFAULT_SIGNER_TITLES);
    expect(signersOf(blankCard()).every((x) => x.name === "")).toBe(true);
  });

  it("sửa / thêm / bớt người ký được lưu ở bản ghi đầu tờ và đọc lại đúng thứ tự; tờ tiếp theo giữ thành phần ký", async () => {
    const { signersOf } = await import("../src/modules/deptentry/theKho");
    const c = blankCard({ ngayLap: "05/12/2026", toSo: "3" }, [
      { title: "THỦ KHO", name: "Nguyễn Văn A" },
      { title: "KẾ TOÁN TRƯỞNG", name: "" },
      { title: "GIÁM ĐỐC", name: "Trần B" },
    ]);
    const { plan } = planSave(c, []);
    const head = plan.creates[0].data;
    expect(head.kySo).toBe(3);
    expect(head.kyT2).toBe("KẾ TOÁN TRƯỞNG");
    expect(head.kyN1).toBe("Nguyễn Văn A");
    expect(head.kyN2).toBeUndefined(); // ô trống không lưu
    const saved = plan.creates.map((p, i) => entry(i + 1, "2026-12-05", p.data));
    const back = loadCard(saved) as Card;
    expect(signersOf(back)).toEqual(c.signers);
    expect(signersOf(nextCard(back, null))).toEqual(c.signers);
  });

  it("bỏ hết người ký vẫn lưu được (không quay về mẫu); tờ lưu trước khi có thành phần ký → mặc định theo mẫu", async () => {
    const { DEFAULT_SIGNER_TITLES, signersOf } = await import("../src/modules/deptentry/theKho");
    const none = planSave(blankCard({ ngayLap: "05/12/2026" }, []), []);
    expect(signersOf(loadCard(none.plan.creates.map((p, i) => entry(i + 1, "2026-12-05", p.data)))!)).toEqual([]);
    const old = loadCard([entry(1, "2026-12-05", { hdr: 1, card: "x", toSo: "1" })])!;
    expect(signersOf(old).map((x) => x.title)).toEqual(DEFAULT_SIGNER_TITLES);
  });

  it("Excel: 5 người ký giữ đúng cột của mẫu (A, D, E, G, I); số người khác dàn đều A…I", async () => {
    const { signerColumn } = await import("../src/modules/deptentry/theKhoExcel");
    expect([0, 1, 2, 3, 4].map((i) => signerColumn(i, 5)).join("")).toBe("ADEGI");
    expect([0, 1, 2].map((i) => signerColumn(i, 3)).join("")).toBe("AEI");
    expect(signerColumn(0, 1)).toBe("A");
  });
});

describe("Thẻ kho — thêm ngày theo khoảng từ ngày – đến ngày", () => {
  it("mỗi ngày trong khoảng (gồm hai đầu) được 3 dòng, nối sau dòng cuối", async () => {
    const { addDayRange, daysBetween } = await import("../src/modules/deptentry/theKho");
    expect(daysBetween("2026-12-30", "2027-01-02")).toEqual(["2026-12-30", "2026-12-31", "2027-01-01", "2027-01-02"]);
    expect(daysBetween("2026-12-05", "2026-12-01")).toEqual([]);
    const r = addDayRange(Array.from({ length: LINES }, emptyLine), "2026-12-01", "2026-12-03")!;
    expect(r.days).toBe(3);
    expect(r.lines.slice(0, 9).map((l) => l.ngay)).toEqual(["01/12/2026", "01/12/2026", "01/12/2026", "02/12/2026", "02/12/2026", "02/12/2026", "03/12/2026", "03/12/2026", "03/12/2026"]);
    expect(r.lines[9].ngay).toBe("");
  });
  it("khoảng dài hơn chỗ trống của tờ (16 ngày/tờ) thì không thêm gì", async () => {
    const { addDayRange, daysThatFit } = await import("../src/modules/deptentry/theKho");
    const empty = Array.from({ length: LINES }, emptyLine);
    expect(daysThatFit(empty)).toBe(16);
    expect(addDayRange(empty, "2026-12-01", "2026-12-16")?.days).toBe(16);
    expect(addDayRange(empty, "2026-12-01", "2026-12-17")).toBeNull();
  });
});

describe("Thẻ kho — tồn chỉ hiện cuối ngày", () => {
  it("dòng «Nhập CB» không hiện tồn tự tính, dòng «Xuất tiêu thụ» cuối ngày thì hiện", () => {
    const lines = Array.from({ length: LINES }, () => emptyLine());
    lines[0] = line({ noiDung: "Số tồn đầu kỳ", ton: "100" });
    lines[1] = line({ ngay: "2026-12-01", noiDung: "Nhập CB" });
    lines[2] = line({ noiDung: "Xuất tiêu thụ", xuat: "10" });
    lines[3] = line({ ngay: "2026-12-02", noiDung: "Nhập CB", nhap: "5" });
    lines[4] = line({ noiDung: "Xuất tiêu thụ" });
    const h = tonHidden(lines);
    expect(h.slice(0, 6)).toEqual([false, true, false, true, false, false]);
    expect(calcLines(lines)[4].ton).toBe(95); // vẫn cộng dồn đủ
  });
  it("thẻ không ghi ngày thì hiện tồn ở mọi dòng", () => {
    const lines = Array.from({ length: LINES }, () => emptyLine());
    lines[0] = line({ nhap: "5" });
    lines[1] = line({ xuat: "2" });
    expect(tonHidden(lines).some(Boolean)).toBe(false);
  });
});

describe("Thẻ kho — dán Tồn từ Excel", () => {
  it("số tồn dán trùng số tự tính thì bỏ, số tồn đầu kỳ và số khác tự tính thì giữ", () => {
    const base = Array.from({ length: LINES }, () => emptyLine());
    const grid = [
      ["", "", "", "Số tồn đầu kỳ", "", "", "100", ""],
      ["Ngày 01", "", "", "Nhập CB", "", "", "100", ""],
      ["", "", "", "Xuất tiêu thụ", "", "10", "90", ""],
      ["Ngày 02", "", "", "Nhập CB", "", "", "90", ""],
      ["", "", "", "Xuất tiêu thụ", "", "5", "80", ""], // lệch số tự tính (85) → giữ như số gõ tay
    ];
    const { lines } = pasteGrid(base, 0, 0, grid);
    expect(lines.map((l) => l.ton).slice(0, 5)).toEqual(["100", "", "", "", "80"]);
  });
});
