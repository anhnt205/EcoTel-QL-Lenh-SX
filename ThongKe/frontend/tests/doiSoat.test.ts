import { describe, expect, it } from "vitest";
import { buildDoiSoat, handlingOf, isLocked, levelOf, totalOf, YELLOW_MAX_PCT } from "@/modules/report/stat/doiSoat";
import { STAT_REPORTS } from "@/modules/report/stat/statReports";

describe("Biểu 1.3 — đối soát số liệu và xử lý sai lệch", () => {
  it("mức sai lệch: khớp xanh, lệch ít vàng, lệch nhiều hoặc thiếu bên đỏ", () => {
    expect(levelOf(10, 10)).toMatchObject({ pct: 0, level: "Xanh" });
    expect(levelOf(10, 9)).toMatchObject({ pct: 10, level: "Vàng", reason: "Vận tải nhiều hơn" });
    expect(levelOf(8, 10)).toMatchObject({ pct: 20, level: "Đỏ", reason: "Khai thác nhiều hơn" });
    expect(levelOf(null, 5)).toMatchObject({ pct: null, level: "Đỏ", reason: "Vận tải chưa báo" });
    expect(levelOf(5, null)).toMatchObject({ level: "Đỏ", reason: "Khai thác chưa báo" });
    expect(YELLOW_MAX_PCT).toBe(10);
  });

  it("trạng thái xử lý ưu tiên việc còn tồn", () => {
    expect(handlingOf(["APPROVED", "REVISION_REQUESTED"])).toBe("Yêu cầu sửa");
    expect(handlingOf(["APPROVED", "AWAITING_REAPPROVAL"])).toBe("Chờ duyệt lại");
    expect(handlingOf(["APPROVED", "APPROVED"])).toBe("Đã duyệt");
    expect(handlingOf(["APPROVED", "PENDING"])).toBe("Chờ duyệt");
    expect(handlingOf([])).toBe("Chờ duyệt");
  });

  it("gộp theo Ngày + Ca, chi tiết đỏ trước, lọc ca", () => {
    const summary = [
      { reportDate: "2026-12-01", shiftName: "1", vehicleCode: "62", excavatorName: "P10", transportTrips: 10, excavationTrips: 10 },
      { reportDate: "2026-12-01", shiftName: "1", vehicleCode: "63", excavatorName: "P10", transportTrips: 8, excavationTrips: 10 },
      { reportDate: "2026-12-01", shiftName: "2", vehicleCode: "64", excavatorName: "P11", transportTrips: 5, excavationTrips: null },
    ];
    const rec = [
      { reportDate: "2026-12-01", shiftName: 1, vehicleCode: "62", excavatorName: "P10", status: "APPROVED" },
      { reportDate: "2026-12-01", shiftName: 1, vehicleCode: "63", excavatorName: "P10", status: "REVISION_REQUESTED" },
    ];
    const { days, detail } = buildDoiSoat(summary, rec);
    expect(days).toHaveLength(2);
    expect(days[0]).toMatchObject({ shift: "1", pairs: 2, vt: 18, kt: 20, diff: -2, pct: 10, green: 1, yellow: 0, red: 1, approved: 1, revision: 1 });
    expect(days[1]).toMatchObject({ shift: "2", pairs: 1, red: 1, pending: 1 });
    expect(detail.map((d) => d.vehicle)).toEqual(["63", "62", "64"]);
    expect(detail[0]).toMatchObject({ level: "Đỏ", handling: "Yêu cầu sửa" });
    expect(totalOf(days)).toMatchObject({ pairs: 3, vt: 23, kt: 20, diff: 3, green: 1, red: 2 });
    expect(buildDoiSoat(summary, rec, "2").detail).toHaveLength(1);
  });

  it("khoá sổ: tháng M khoá khi đã qua ngày khoá của tháng M+1", () => {
    expect(isLocked("2026-11-15", 5, new Date(2026, 11, 6))).toBe(true);
    expect(isLocked("2026-11-15", 5, new Date(2026, 11, 5, 12))).toBe(false);
    expect(isLocked("2026-12-01", 5, new Date(2026, 11, 20))).toBe(false);
    expect(isLocked("2026-11-15", null, new Date(2027, 0, 1))).toBe(false);
  });

  it("mục 1.3 mở tờ báo cáo trước, màn Đối chiếu là tab thứ hai", () => {
    const r = STAT_REPORTS.find((x) => x.code === "1.3")!;
    expect(r.forms.map((f) => f.kind)).toEqual(["doiSoat", "embed"]);
  });
});
