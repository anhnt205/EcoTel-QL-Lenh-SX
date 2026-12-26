import { describe, expect, it } from "vitest";
import { cleanPivot, type PivotLine } from "@/modules/report/conveyor/dynamicLogic";
import { buildUnitView, CA_XE_PIVOT, DIFF_PIVOT, OVER_PIVOT, RAIN_PIVOT, requestPivot, UNIT_REPORT_UNITS, unitName } from "@/modules/report/conveyor/unitViews";

const L = (keys: string[], ...values: (number | null)[]): PivotLine => ({ keys, values });

describe("biểu theo đơn vị (Hệ số ngày mưa / Chênh lệch trắc địa / Ca xe sản xuất)", () => {
  it("chỉ lấy PXVT1, 4, 5, 6, 9 (bỏ 3, 7) và đặt tên Phân xưởng VT n", () => {
    expect(UNIT_REPORT_UNITS).toEqual(["PXVT1", "PXVT4", "PXVT5", "PXVT6", "PXVT9"]);
    expect(unitName("PXVT4")).toBe("Phân xưởng VT 4");
    expect(unitName("CKCĐ")).toBe("CKCĐ");
  });

  it("cấu hình view / cột giữ nguyên qua cleanPivot", () => {
    expect(cleanPivot(RAIN_PIVOT).view).toBe("rain");
    expect(cleanPivot(CA_XE_PIVOT)).toMatchObject({ view: "xtab", cols: ["day", "shift"] });
    expect(cleanPivot({ rows: ["a"], measures: ["b"], view: "bậy" }).view).toBeUndefined();
  });

  it("hệ số ngày mưa: xin thêm chiều Ngày mưa; tổng = không mưa + mưa, tỷ lệ = mưa ÷ tổng, có dòng Cộng", () => {
    expect(requestPivot(RAIN_PIVOT)).toMatchObject({ rows: ["vehicleUnitCode", "rainy"], measures: ["surveyTkm"] });
    const t = buildUnitView([L(["PXVT1", "Có"], 100), L(["PXVT1", "Không"], 900), L(["PXVT4", "Không"], 500)], RAIN_PIVOT, null);
    expect(t.heads).toEqual(["TT", "Đơn vị"]);
    expect(t.measures.map((m) => m.label)).toEqual(["Tổng số", "Ngày không mưa", "Ngày mưa", "Tỷ lệ khuyến khích (mưa ÷ tổng)"]);
    expect(t.rows[0]).toMatchObject({ cells: ["1", "Phân xưởng VT 1"], values: [1000, 900, 100, 0.1] });
    expect(t.rows[1].values).toEqual([500, 500, null, null]);
    const grand = t.rows[2];
    expect(grand).toMatchObject({ kind: "grand", cells: ["", "Cộng"] });
    expect(grand.values).toEqual([1500, 1400, 100, 100 / 1500]);
  });

  it("chênh lệch trắc địa: nghiệm thu − thống kê, tỷ lệ % theo nghiệm thu", () => {
    expect(requestPivot(DIFF_PIVOT)).toMatchObject({ rows: ["vehicleUnitCode"], measures: ["totalTkm", "surveyTkm"] });
    const t = buildUnitView([L(["PXVT1"], 1000, 1100), L(["PXVT5"], 200, 200)], DIFF_PIVOT, null);
    expect(t.measures.map((m) => m.label)).toEqual(["Sản lượng thống kê (Tkm)", "Sản lượng nghiệm thu (Tkm)", "Chênh lệch (Tkm)", "Tỷ lệ (%)"]);
    expect(t.rows[0].values[2]).toBe(100);
    expect(t.rows[0].values[3]).toBeCloseTo((100 / 1100) * 100);
    expect(t.rows[2].values).toEqual([1200, 1300, 100, (100 / 1300) * 100]);
  });

  it("ca xe sản xuất: bảng chéo Ngày › Ca, ngày sắp theo số (2 trước 10), cột Tổng và dòng Tổng cộng", () => {
    expect(requestPivot(CA_XE_PIVOT).rows).toEqual(["vehicle", "vehicleType", "vehicleRank", "day", "shift"]);
    const t = buildUnitView(
      [L(["CAT-106", "CAT773E", "C", "10", "1"], 5), L(["CAT-106", "CAT773E", "C", "2", "1"], 8), L(["CAT-106", "CAT773E", "C", "2", "3"], 4), L(["CAT-107", "CAT773E", "C", "2", "1"], 6)],
      CA_XE_PIVOT,
      null,
    );
    expect(t.heads).toEqual(["vehicle", "vehicleType", "vehicleRank"]);
    expect(t.groups).toEqual([{ label: "2", span: 2 }, { label: "10", span: 1 }, { label: "Tổng", span: 1 }]);
    expect(t.measures.map((m) => m.label)).toEqual(["1", "3", "1", "Tổng"]);
    expect(t.rows[0]).toMatchObject({ cells: ["CAT-106", "CAT773E", "C"], values: [8, 4, 5, 17] });
    expect(t.rows[1].values).toEqual([6, null, null, 6]);
    expect(t.rows[2]).toMatchObject({ kind: "grand", values: [14, 4, 5, 23] });
    expect(t.compact).toBe(true);
  });

  it("vượt máy xúc (966): m3 / ĐM / m3 vượt từng ca, dòng Tổng mỗi máy, ô máy chỉ ở dòng đầu; chưa có ĐM thì để trống", () => {
    expect(requestPivot(OVER_PIVOT)).toMatchObject({ view: "over", measures: ["m3Excess"] });
    expect(requestPivot({ ...OVER_PIVOT, measures: ["tripCount"] }).measures).toEqual(["m3Excess"]); // chỉ m3
    const t = buildUnitView(
      [
        L(["P28.", "KomatsuPC850", "B", "1", "1"], 847, 1000, 0),
        L(["P28.", "KomatsuPC850", "B", "1", "2"], 1013.37, 1000, 13.37),
        L(["P28.", "KomatsuPC850", "B", "2", "3"], 1119.84, 1000, 119.84),
        L(["P29.", "X", "C", "1", "1"], 500, null, null),
      ],
      OVER_PIVOT,
      null,
    );
    expect(t.measures.map((m) => m.label)).toEqual(["m3Excess", "ĐM xúc QĐ 966 (m3/ca)", "M3 vượt"]);
    expect(t.rows[0]).toMatchObject({ cells: ["P28.", "KomatsuPC850", "B", "1", "1"], values: [847, 1000, 0] });
    expect(t.rows[1].cells).toEqual(["", "", "", "", "2"]); // cùng máy, cùng ngày
    expect(t.rows[2].cells).toEqual(["", "", "", "2", "3"]);
    const sub = t.rows[3];
    expect(sub).toMatchObject({ kind: "subtotal", cells: ["Tổng P28.", "", "", "", ""] });
    expect(sub.values[0]).toBeCloseTo(2980.21);
    expect(sub.values[2]).toBeCloseTo(133.21);
    expect(t.rows[4]).toMatchObject({ cells: ["P29.", "X", "C", "1", "1"], values: [500, null, null] });
    expect(t.rows[6]).toMatchObject({ kind: "grand" });
    expect(t.rows[6].values[0]).toBeCloseTo(3480.21);
  });
});

describe("vượt máy xúc: bộ lọc đơn vị", () => {
  it("lọc theo mã phòng ban của máy xúc (CTKT1/2/3, CKCĐ, STTT), không theo tên", () => {
    expect(Object.keys(OVER_PIVOT.filters)).toEqual(["excavatorUnitCode", "class"]);
  });
});
