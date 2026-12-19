import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { strayCols, visibleMerges, type SheetModel } from "../src/modules/report/sheet/sheetModel";

const dir = resolve(__dirname, "../src/modules/report/sheet/models");
const models = readdirSync(dir).filter((f) => f.endsWith(".json")).map((f) => [f, JSON.parse(readFileSync(resolve(dir, f), "utf8")) as SheetModel] as const);

/** Dựng lưới đúng như SheetGrid vẽ: mỗi ô hiện phải được phủ đúng MỘT lần (không lấn, không thiếu ô). */
function grid(model: SheetModel, showHidden: boolean) {
  const hiddenCols = new Set(showHidden ? [] : [...model.hiddenCols, ...strayCols(model)]);
  const hiddenRows = new Set(model.hiddenRows);
  const cols = Array.from({ length: model.cols }, (_, i) => i + 1).filter((c) => !hiddenCols.has(c));
  const rows = Array.from({ length: model.rows }, (_, i) => i + 1).filter((r) => !hiddenRows.has(r));
  const { at, covered } = visibleMerges(model, hiddenCols, hiddenRows);
  const hits = rows.map(() => cols.map(() => 0));
  rows.forEach((r, ri) =>
    cols.forEach((c, ci) => {
      const i = r * 4096 + c;
      if (covered.has(i)) return;
      const [rs, cs] = at.get(i) ?? [1, 1];
      for (let a = 0; a < rs; a++) for (let b = 0; b < cs; b++) if (hits[ri + a]) hits[ri + a][ci + b] = (hits[ri + a][ci + b] ?? 0) + 1;
    }),
  );
  return { hits, cols };
}

describe("Biểu mẫu bảng tính: ô gộp khi có cột / dòng ẩn (bảng không vỡ)", () => {
  it.each(models)("%s: mỗi ô hiện được phủ đúng một lần, không ô nào lấn ra ngoài bảng", (_f, model) => {
    for (const showHidden of [false, true]) {
      const { hits, cols } = grid(model, showHidden);
      for (const row of hits) {
        expect(row).toHaveLength(cols.length);
        expect(row.every((n) => n === 1), JSON.stringify(row)).toBe(true);
      }
    }
  });

  it("NTNL-CTR-STTT: tiêu đề \"SẢN LƯỢNG\" (gộp cột 4–10, cột 6–7 ẩn) chỉ gộp 5 cột đang hiện", () => {
    const model = models.find(([f]) => f === "NTNL-CTR-STTT.json")![1];
    const { at } = visibleMerges(model, new Set(model.hiddenCols), new Set());
    expect(at.get(6 * 4096 + 4)?.slice(0, 2)).toEqual([1, 5]);
  });
});
