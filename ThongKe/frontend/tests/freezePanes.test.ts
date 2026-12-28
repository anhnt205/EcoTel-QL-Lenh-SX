import { describe, expect, it } from "vitest";
import { FREEZE_OFF, freezeRole, frozenRowCount, gridPositions, isFreezeOn, parseFreeze, stickyInset } from "../src/modules/report/freezeLogic";

/** Cố định hàng tiêu đề / cột đầu cho mọi báo cáo (2026-12-24). */
describe("Cố định hàng / cột của báo cáo", () => {
  it("khung cuộn có đệm: tiêu đề dính sát mép khung, không hở dải để số cuộn lộ ra", () => {
    expect(stickyInset(0, 16)).toBe(-16); // hàng tiêu đề đầu
    expect(stickyInset(34, 16)).toBe(18); // hàng dưới vẫn cách hàng trên đúng 34
    expect(stickyInset(34, 0)).toBe(34);
  });

  it("cột bắt đầu của ô tính cả ô gộp hàng (rowSpan) và gộp cột (colSpan) phía trên", () => {
    // | STT (2 hàng) | Tên (2 hàng) | NHIÊN LIỆU (3 cột)  |
    // |              |              | CA1 | CA2 | CỘNG    |
    // | 1            | Máy A        | 1   | 2   | 3       |
    const pos = gridPositions([
      [{ colSpan: 1, rowSpan: 2 }, { colSpan: 1, rowSpan: 2 }, { colSpan: 3, rowSpan: 1 }],
      [{ colSpan: 1, rowSpan: 1 }, { colSpan: 1, rowSpan: 1 }, { colSpan: 1, rowSpan: 1 }],
      [1, 1, 1, 1, 1].map(() => ({ colSpan: 1, rowSpan: 1 })),
    ]);
    expect(pos[0].map((p) => p.col)).toEqual([0, 1, 2]);
    expect(pos[1].map((p) => p.col)).toEqual([2, 3, 4]); // CA1 đứng sau 2 ô gộp hàng
    expect(pos[2].map((p) => p.col)).toEqual([0, 1, 2, 3, 4]);
  });

  it("cố định 2 cột: ô trong 2 cột đầu bám trái; ô gộp vượt ra ngoài thì không; N hàng đầu bám trên", () => {
    const pos = gridPositions([
      [{ colSpan: 5, rowSpan: 1 }],
      [1, 1, 1, 1, 1].map(() => ({ colSpan: 1, rowSpan: 1 })),
    ]);
    expect(freezeRole(pos[0][0], 1, 2)).toEqual({ top: true, left: false }); // tiêu đề gộp cả 5 cột
    expect(freezeRole(pos[1][0], 1, 2)).toEqual({ top: false, left: true });
    expect(freezeRole(pos[1][1], 1, 2)).toEqual({ top: false, left: true });
    expect(freezeRole(pos[1][2], 1, 2)).toEqual({ top: false, left: false });
  });

  it("'Hàng tiêu đề bảng' = số hàng trong thead; số hàng không vượt quá số hàng của bảng", () => {
    expect(frozenRowCount("head", 3, 40)).toBe(3);
    expect(frozenRowCount(5, 3, 40)).toBe(5);
    expect(frozenRowCount(10, 0, 4)).toBe(4);
  });

  it("đọc lựa chọn đã nhớ; hỏng / trống → tắt", () => {
    expect(parseFreeze(JSON.stringify({ rows: "head", cols: 2 }))).toEqual({ rows: "head", cols: 2 });
    expect(parseFreeze("{bad")).toEqual(FREEZE_OFF);
    expect(parseFreeze(null)).toEqual(FREEZE_OFF);
    expect(parseFreeze(JSON.stringify({ rows: -1, cols: 1.5 }))).toEqual(FREEZE_OFF);
    expect(isFreezeOn(FREEZE_OFF)).toBe(false);
    expect(isFreezeOn({ rows: 0, cols: 1 })).toBe(true);
  });
});
