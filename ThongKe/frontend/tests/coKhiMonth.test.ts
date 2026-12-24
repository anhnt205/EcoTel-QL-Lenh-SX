import { describe, expect, it } from "vitest";
import { calcMachine, dayKey, fmtMonthNum, isFuelCol, loadMonth, sameData, shiftData, shiftKey, sumDays, tickOf } from "../src/modules/deptentry/coKhiMonth";
import { MAX_DATA_KEYS, jobColsOf, jobColsOfEntries, type JobCol } from "../src/modules/deptentry/coKhiLogic";
import { CO_KHI_CONFIG, KHOAN_CONFIG, jobLabelData, withJobCols } from "../src/modules/deptentry/entryConfigs";
import { applyFormulas, configProblems, type DeptEntry } from "../src/modules/deptentry/entryLogic";

/**
 * Bảng nhập theo tháng của Cơ khí cầu đường (2026-12-16). Công thức đã so với toàn bộ sheet "Chi tiết giờ gạt" tháng 11
 * (34 máy × 31 ngày, 18.972 ô): khớp trừ 2 ô "so sánh" gõ đè tay trong file và 1 ô lệch làm tròn 0,015.
 * Lần 2 (cùng ngày): cột đơn vị / công việc thêm được, Tổng giờ HĐ, PV đơn vị khác theo ca, cột cuối gõ chữ.
 */
const prior = { kFactor: 1.06, coFactor: 1, fuelEnd: 440 };
const JOBS = jobColsOf({}, []);

describe("Cơ khí — bảng tháng", () => {
  it("tồn đầu nối từ tồn cuối ca trước, tồn cuối trống = tồn đầu + lĩnh", () => {
    const cells = { [shiftKey(1, "1", "hours")]: "7", [shiftKey(1, "1", "coiCap")]: "7", [shiftKey(1, "1", "fuelEnd")]: "230", [shiftKey(1, "3", "fuelIssued")]: "100" };
    const [d1, d2] = calcMachine("155.12", 30, cells, prior, JOBS);
    expect(d1.shifts["1"]).toMatchObject({ begin: 440, end: 230, used: 210, norm: 200.34, duyTu: 0, total: 0, caHd: 1, has: true });
    expect(d1.shifts["2"]).toMatchObject({ begin: 230, end: 230, used: 0, total: null, has: false });
    expect(d1.shifts["3"]).toMatchObject({ begin: 230, issued: 100, end: 330, used: 0, has: true });
    expect(d2.shifts["1"].begin).toBe(330);
    expect(d1.sum).toMatchObject({ hours: 7, coiCap: 7, total: 0, used: 210, norm: 200.34, caHd: 1, issued: 100 });
    expect(d1).toMatchObject({ normAdj: 200.34, diff: 9.66, diffAdj: 9.66 });
  });

  it("hệ số gõ một ngày áp cho các ngày sau", () => {
    const calc = calcMachine("155.12", 30, { [dayKey(3, "kFactor")]: "1", [dayKey(5, "coFactor")]: "0.9" }, prior, JOBS);
    expect(calc.map((d) => d.kFactor).slice(0, 4)).toEqual([1.06, 1.06, 1, 1]);
    expect(calc[2].kTyped).toBe(true);
    expect(calc[3].kTyped).toBe(false);
    expect(calc.map((d) => d.coFactor).slice(3, 6)).toEqual([1, 0.9, 0.9]);
  });

  it("ca chỉ có số 0 (như file) không tạo bản ghi; ca có giờ thì lưu đủ khoá", () => {
    const calc = calcMachine("155.12", 30, { [shiftKey(2, "1", "hours")]: "0", [shiftKey(2, "2", "hours")]: "5", [shiftKey(2, "2", "fuelEnd")]: "400" }, prior, JOBS);
    expect(shiftData("155.12", "Máy gạt D155A", calc[1], "1", JOBS)).toBeNull();
    expect(shiftData("155.12", "Máy gạt D155A", calc[1], "2", JOBS)).toEqual({
      machine: "155.12", machineLine: "Máy gạt D155A", kFactor: 1.06, caHd: 1, hours: 5, duyTu: 5, fuelBegin: 440, fuelEnd: 400, fuelUsed: 40,
      fuelNorm: 90.1, coFactor: 1, fuelNormAdj: 90.1, fuelDiff: -50.1, fuelDiffAdj: -50.1,
    });
    expect(sumDays(calc).lastEnd).toBe(400);
  });

  it("đọc lại bản ghi: số tự lấy được không thành ô gõ; tháng trước cho số đầu tháng", () => {
    const e = (id: number, date: string, shift: string, data: Record<string, unknown>): DeptEntry => ({ id, reportDate: date, shiftName: shift, data });
    const l = loadMonth("2026-11", 30, [
      e(1, "2026-10-31", "3", { machine: "155.12", kFactor: 1.06, coFactor: 1, fuelEnd: 440 }),
      e(2, "2026-11-01", "1", { machine: "155.12", kFactor: 1.06, coFactor: 1, fuelBegin: 440, hours: 7, coiCap: 7, fuelEnd: 230 }),
      e(3, "2026-11-02", "Ca 1", { machine: "155.12", kFactor: 1.06, hours: 5, fuelBegin: 230, fuelEnd: 230 }),
    ]);
    expect(l.prior["155.12"]).toEqual(prior);
    expect(l.cells["155.12"]).toEqual({ [shiftKey(1, "1", "hours")]: "7", [shiftKey(1, "1", "coiCap")]: "7", [shiftKey(1, "1", "fuelEnd")]: "230", [shiftKey(2, "1", "hours")]: "5" });
    expect([...l.entries.keys()]).toEqual(["155.12|1|1", "155.12|2|1"]);
    expect(l.jobs.map((j) => j.label)).toEqual(["CTKT1", "CTKT2", "CTKT3", "STTT", "CTK", "Phòng chống mưa bão", "Sửa chữa", "Di chuyển", "Bãi thải", "Cơi, cạp đầu đường, mở đường, làm đường, đổ đất", "Đơn vị khác"]);
  });

  it("cột thêm: đơn vị tính định mức như khai thác, công việc như duy tu; trừ khỏi duy tu; lưu tên cột; đọc lại đúng thứ tự", () => {
    const unit: JobCol = { key: "dv_a1", label: "PXVT1", kind: "unit", bucket: "xuc" };
    const work: JobCol = { key: "cv_b2", label: "Gạt bãi chứa", kind: "work", bucket: "duyTu" };
    const jobs = [...JOBS.slice(0, 5), unit, ...JOBS.slice(5), work];
    const cells = { [shiftKey(1, "1", "hours")]: "8", [shiftKey(1, "1", "dv_a1")]: "3", [shiftKey(1, "1", "cv_b2")]: "2", [dayKey(1, "pvOther")]: "1.5", [dayKey(1, "dayNote")]: "máy hỏng ca 3" };
    const [d1] = calcMachine("155.12", 30, cells, prior, jobs);
    // duy tu = 8 − 3 − 2 = 3; ĐM = (3×18 + 2×17 + 3×17) × 1,06 = 147,34
    expect(d1.shifts["1"]).toMatchObject({ duyTu: 3, total: 0, norm: 147.34 });
    expect(d1.pv).toBe(1.5);
    expect(d1.shifts["2"].has).toBe(false);
    expect(d1.sum).toMatchObject({ pv: 1.5, dv_a1: 3, cv_b2: 2 });
    const data = shiftData("155.12", "Máy gạt D155A", d1, "1", jobs)!;
    expect(data).toMatchObject({ dv_a1: 3, cv_b2: 2, duyTu: 3, pvOther: 1.5, dayNote: "máy hỏng ca 3", lbl_dv_a1: "PXVT1", lbl_cv_b2: "Gạt bãi chứa" });
    // cột có sẵn chưa đổi tên không lưu tên; máy chủ chỉ nhận giá trị chữ / số (không đối tượng lồng)
    expect(data).not.toHaveProperty("lbl_kt1");
    expect(data).not.toHaveProperty("cols");
    expect(data).not.toHaveProperty("hoursTotal"); // cột soát = 0 không lưu
    expect(shiftData("155.12", "Máy gạt D155A", d1, "2", jobs)).toBeNull();

    const l = loadMonth("2026-11", 30, [{ id: 9, reportDate: "2026-11-01", shiftName: "1", data: { ...data, lbl_pcmb: "PCMB" } }]);
    expect(l.jobs.map((j) => j.key)).toEqual(["kt1", "kt2", "kt3", "sttt", "khoan", "dv_a1", "pcmb", "suaChua", "diChuyen", "baiThai", "coiCap", "dvKhac", "cv_b2"]);
    expect(l.jobs.find((j) => j.key === "pcmb")?.label).toBe("PCMB");
    expect(l.jobs.find((j) => j.key === "dv_a1")).toMatchObject({ label: "PXVT1", kind: "unit", bucket: "xuc" });
    expect(l.jobs.find((j) => j.key === "cv_b2")).toMatchObject({ label: "Gạt bãi chứa", kind: "work", bucket: "duyTu" });
    expect(l.cells["155.12"]).toMatchObject({ [shiftKey(1, "1", "dv_a1")]: "3", [shiftKey(1, "1", "cv_b2")]: "2", [dayKey(1, "dayNote")]: "máy hỏng ca 3", [dayKey(1, "pvOther")]: "1.5" });
  });

  // 2026-12-17, chủ dự án (ảnh file "Chi tiết giờ gạt"): PV đơn vị # là MỘT cột (BK), TỔNG GIỜ HĐ = cột BJ (soát), dòng CỘNG cộng từng cột ca
  it("PV một ô / ngày (bản cũ theo ca được cộng lại); Tổng giờ HĐ = việc + duy tu − Giờ; cộng từng ca", () => {
    const e = (id: number, shift: string, data: Record<string, unknown>): DeptEntry => ({ id, reportDate: "2026-11-03", shiftName: shift, data: { machine: "155.12", ...data } });
    const l = loadMonth("2026-11", 30, [e(1, "1", { hours: 5, pvOther: 1 }), e(2, "2", { hours: 6, pvOther: 2.5 })]);
    expect(l.cells["155.12"][dayKey(3, "pvOther")]).toBe("3.5");
    const cells = { [shiftKey(1, "1", "hours")]: "5", [shiftKey(1, "2", "hours")]: "6", [shiftKey(1, "2", "kt1")]: "2", [shiftKey(2, "1", "kt1")]: "4", [shiftKey(2, "2", "hours")]: "7" };
    const calc = calcMachine("155.12", 30, cells, prior, JOBS);
    expect(calc[0].sum.total).toBe(0); // có Giờ → soát = 0
    expect(calc[1].shifts["1"].total).toBe(4); // giờ công việc mà chưa nhập Giờ → lệch, tô đỏ
    const t = sumDays(calc);
    expect(t.byShift).toMatchObject({ "hours|1": 5, "hours|2": 13, "kt1|1": 4, "kt1|2": 2, "caHd|1": 1, "caHd|2": 2 });
    expect(t.sum.hours).toBe(18);
  });

  it("so dữ liệu lưu không phân biệt chữ / số; tên cột so theo nội dung", () => {
    expect(sameData({ machine: "155.12", hours: 7 }, { hours: "7.0", machine: "155.12", fuelIssued: null })).toBe(true);
    expect(sameData({ machine: "155.12", hours: 7 }, { machine: "155.12", hours: 6 })).toBe(false);
    expect(sameData({ cols: { kt1: "CTKT1" } }, { cols: { kt1: "CTKT1" } })).toBe(true);
    expect(sameData({ cols: { kt1: "CTKT1" } }, { cols: { kt1: "KT1" } })).toBe(false);
    expect(sameData({ lbl_kt1: "PXSC1" }, { lbl_kt1: "PXSC2" })).toBe(false);
  });

  // 2026-12-16: bản đầu lưu tên cột ở `data.cols` (đối tượng lồng) — máy chủ (DeptEntryValidator.cleanData) trả 400 cho mọi ca có giờ
  // công việc. Kiểm đúng luật máy chủ: khoá ^[A-Za-z0-9_]{1,40}$, giá trị chữ / số / đúng-sai / null, tối đa 60 khoá.
  it("dữ liệu một ca hợp luật máy chủ (không đối tượng lồng, khoá hợp lệ, ≤ 60 khoá)", () => {
    const extra: JobCol[] = Array.from({ length: 10 }, (_, i) => ({ key: `cv_x${i}`, label: `Việc ${i}`, kind: "work", bucket: "duyTu" }));
    const jobs = [...JOBS.slice(0, 4).map((j) => ({ ...j, label: `${j.label} mới` })), ...JOBS.slice(4), ...extra];
    const cells: Record<string, string> = { [shiftKey(1, "1", "hours")]: "20", [dayKey(1, "pvOther")]: "1", [shiftKey(1, "1", "fuelIssued")]: "50", [dayKey(1, "dayNote")]: "ghi chú" };
    for (const j of jobs) cells[shiftKey(1, "1", j.key)] = "0.5";
    const data = shiftData("155.12", "Máy gạt D155A", calcMachine("155.12", 30, cells, prior, jobs)[0], "1", jobs)!;
    expect(Object.keys(data).length).toBeLessThanOrEqual(MAX_DATA_KEYS);
    for (const [k, v] of Object.entries(data)) {
      expect(k).toMatch(/^[A-Za-z0-9_]{1,40}$/);
      expect(["string", "number", "boolean"]).toContain(typeof v);
    }
    expect(data).toMatchObject({ lbl_kt1: "CTKT1 mới", lbl_cv_x3: "Việc 3" });
    expect(data).not.toHaveProperty("lbl_khoan");
  });
});

describe("Cơ khí — cột thêm ở bảng danh sách / Excel", () => {
  const rec = (d: Record<string, unknown>) => ({ machine: "155.12", hours: 8, ...d });

  it("lấy cột thêm và tên cột từ các dòng (tên gặp nhiều nhất), chèn trước cột duy tu", () => {
    const jobs = jobColsOfEntries([rec({ kt1: 2, lbl_kt1: "PXSC1", cv_b2: 1, lbl_cv_b2: "Gạt bãi chứa" }), rec({ kt1: 1, lbl_kt1: "PXSC1" }), rec({ kt1: 1 }), rec({ dv_a1: "3", lbl_dv_a1: "PXVT1" })]);
    expect(jobs.find((j) => j.key === "kt1")?.label).toBe("PXSC1");
    const cfg = withJobCols(CO_KHI_CONFIG, jobs);
    const keys = cfg.fields.map((f) => f.key);
    expect(keys.slice(keys.indexOf("kt1"), keys.indexOf("duyTu") + 2)).toEqual(["kt1", "kt2", "kt3", "sttt", "khoan", "dv_a1", "pcmb", "suaChua", "diChuyen", "baiThai", "coiCap", "dvKhac", "cv_b2", "duyTu", "hoursTotal"]);
    expect(cfg.fields.find((f) => f.key === "cv_b2")).toMatchObject({ label: "Gạt bãi chứa", group: "Giờ hoạt động theo công việc", type: "number" });
    expect(cfg.fields.find((f) => f.key === "kt1")?.label).toBe("PXSC1");
    expect(configProblems(cfg)).toEqual([]);
    expect(withJobCols(KHOAN_CONFIG, jobs)).toBe(KHOAN_CONFIG);
  });

  it("Tải lên: duy tu / tổng giờ / định mức tính cả cột thêm; tên cột thêm lưu kèm", () => {
    const cfg = withJobCols(CO_KHI_CONFIG, [{ key: "cv_b2", label: "Gạt bãi chứa", kind: "work", bucket: "duyTu" }]);
    const row: Record<string, string> = { machine: "155.12", kFactor: "1.06", hours: "8", kt1: "3", cv_b2: "2" };
    const out = applyFormulas(cfg, row, undefined);
    // duy tu = 8 − 3 − 2 = 3; ĐM = (3×18 + 2×17 + 3×17) × 1,06 = 147,34
    expect(out).toMatchObject({ duyTu: "3", hoursTotal: "0", fuelNorm: "147.34" });
    expect(jobLabelData(cfg, { kt1: 3, cv_b2: 2, kt2: null })).toEqual({ lbl_cv_b2: "Gạt bãi chứa" });
  });
});

describe("Cơ khí — CA HĐ tick (2026-12-16: \"cột Ca tách thành Ca 1, Ca 2, Ca 3 để người dùng tick, paste số 1 = tick\")", () => {
  const JOBS = jobColsOf({}, []);
  it("dán 1 = tick, 0 = bỏ, trống = theo giờ; CỘNG + LŨY KẾ đếm ca", () => {
    expect([tickOf("1"), tickOf("x"), tickOf(" 0 "), tickOf(""), tickOf(undefined)]).toEqual([true, true, false, null, null]);
    const cells = {
      [shiftKey(1, "1", "caHd")]: "1",
      [shiftKey(1, "2", "hours")]: "3", // không tick nhưng có giờ → tự tính có làm
      [shiftKey(2, "3", "caHd")]: "1",
      [shiftKey(2, "1", "hours")]: "2",
      [shiftKey(2, "1", "caHd")]: "0", // bỏ tick dù có giờ
    };
    const calc = calcMachine("155.12", 3, cells, undefined, JOBS);
    expect(calc.map((d) => [d.shifts["1"].caHd, d.shifts["2"].caHd, d.shifts["3"].caHd, d.sum.caHd, d.caCum])).toEqual([
      [1, 1, 0, 2, 2],
      [0, 0, 1, 1, 3],
      [0, 0, 0, 0, 3],
    ]);
    // ca chỉ tick (chưa có giờ) vẫn lưu bản ghi Ca HĐ
    expect(shiftData("155.12", "Máy gạt D155A", calc[1], "3", JOBS)).toEqual({ machine: "155.12", machineLine: "Máy gạt D155A", caHd: 1 });
    expect(shiftData("155.12", "Máy gạt D155A", calc[2], "1", JOBS)).toBeNull();
  });
});

describe("Cơ khí — tên cột Gạt duy tu gõ được (2026-12-16: \"Gạt duy tu, sửa chữa đường, nền đường cái này là dạng nhập text mà\")", () => {
  const JOBS = jobColsOf({}, []);
  it("tên khác mặc định thì lưu lbl_duyTu và đọc lại được", () => {
    const calc = calcMachine("155.12", 1, { [shiftKey(1, "1", "hours")]: "4" }, undefined, JOBS);
    const data = shiftData("155.12", "Máy gạt D155A", calc[0], "1", JOBS, "Gạt nền đường")!;
    expect(data.lbl_duyTu).toBe("Gạt nền đường");
    expect(shiftData("155.12", "Máy gạt D155A", calc[0], "1", JOBS)!.lbl_duyTu).toBeUndefined();
    const l = loadMonth("2026-12", 31, [{ id: 1, reportDate: "2026-12-01", shiftId: 1, data } as never]);
    expect(l.duyTuLabel).toBe("Gạt nền đường");
  });
});

describe("Cơ khí — bảng tháng: số nhiên liệu làm tròn (2026-12-24)", () => {
  it("cột nhiên liệu hiện số nguyên, nửa làm tròn ra xa 0; cột khác giữ 2 số lẻ", () => {
    expect(fmtMonthNum(171.72, true)).toBe("172");
    expect(fmtMonthNum(81241.75, true)).toBe("81.242");
    expect(fmtMonthNum(-28.72, true)).toBe("-29");
    expect(fmtMonthNum(-28.5, true)).toBe("-29");
    expect(fmtMonthNum(-0.4, true)).toBe("0");
    expect(fmtMonthNum(0, true)).toBe("");
    expect(fmtMonthNum(1.06, false)).toBe("1,06");
  });

  it("nhận đúng cột nhiên liệu, không đụng Hệ số loại / HS công ty / giờ / duy tu", () => {
    for (const id of ["b1", "b3", "li1", "liS", "dm2", "dmS", "dmhs", "tt3", "ttS", "e1", "e3", "ss", "sshs"]) expect(isFuelCol(id)).toBe(true);
    for (const id of ["k", "co", "h1", "hS", "dt1", "dtS", "ca1", "caS", "cum", "tg", "pv", "day", "name", "note", "j_coiCap_1"]) expect(isFuelCol(id)).toBe(false);
  });
});
