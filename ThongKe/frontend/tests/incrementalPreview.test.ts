import { describe, expect, it } from "vitest";
import { createIncrementalPreview } from "../src/modules/dataentry/shared/incrementalPreview";

// 2026-12-09 — form Khai thác chỉ hỏi máy chủ những dòng vừa đổi.
describe("tính trước tăng dần", () => {
  const make = (clock = { t: 0 }) => {
    const calls: number[][] = [];
    const p = createIncrementalPreview<{ n: number }, string>(
      async (items) => {
        calls.push(items.map((i) => i.n));
        return items.map((i) => `kq${i.n}`);
      },
      1000,
      () => clock.t,
    );
    return { p, calls };
  };

  it("lần đầu hỏi hết (gộp dòng giống nhau), sửa một dòng chỉ hỏi dòng đó, thứ tự giữ nguyên", async () => {
    const { p, calls } = make();
    expect(await p.resolve([{ n: 1 }, { n: 2 }, { n: 1 }])).toEqual(["kq1", "kq2", "kq1"]);
    expect(await p.resolve([{ n: 1 }, { n: 3 }, { n: 1 }])).toEqual(["kq1", "kq3", "kq1"]);
    expect(await p.resolve([{ n: 1 }, { n: 3 }])).toEqual(["kq1", "kq3"]);
    expect(calls).toEqual([[1, 2], [3]]);
  });

  it("quá hạn hoặc clear() thì hỏi lại", async () => {
    const clock = { t: 0 };
    const { p, calls } = make(clock);
    await p.resolve([{ n: 1 }]);
    clock.t = 1500;
    await p.resolve([{ n: 1 }]);
    p.clear();
    await p.resolve([{ n: 1 }]);
    expect(calls.length).toBe(3);
  });
});
