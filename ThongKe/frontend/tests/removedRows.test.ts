import { describe, expect, it } from "vitest";
import { chooseRemovedRows } from "../src/modules/dataentry/shared/removedRows";

// 2026-12-09 (chủ dự án: "khi tôi tải lên, id dòng nào bị xóa thì ở pm cũng sẽ bị xóa") — luôn hỏi trước khi xoá
type Options = Parameters<Parameters<typeof chooseRemovedRows>[1]>[0];
const answer = (how: "yes" | "alt" | "cancel", seen: Options[] = []) => (options: Options) => {
  seen.push(options);
  if (how === "alt") options.onAlt?.();
  return Promise.resolve(how === "yes");
};
const data = { pendingDeleteCount: 12, pendingDeletes: ["07/12/2026 · ca 1 · xe 106 (mã 5)"] };

describe("chooseRemovedRows", () => {
  it("đồng ý → xoá; nút thứ ba → nhập không xoá; huỷ → không ghi gì", async () => {
    expect(await chooseRemovedRows(data, answer("yes"))).toBe("DELETE");
    expect(await chooseRemovedRows(data, answer("alt"))).toBe("KEEP");
    expect(await chooseRemovedRows(data, answer("cancel"))).toBeNull();
  });

  it("hộp hỏi ghi rõ số chuyến và chuyến nào, kể cả phần không liệt kê hết", async () => {
    const seen: Options[] = [];
    await chooseRemovedRows(data, answer("cancel", seen));
    expect(seen[0].title).toContain("12 chuyến");
    expect(seen[0].description).toContain("xe 106");
    expect(seen[0].description).toContain("và 11 chuyến nữa");
  });

  it("không đủ quyền xoá → chỉ cho nhập không xoá hoặc huỷ", async () => {
    const seen: Options[] = [];
    expect(await chooseRemovedRows({ ...data, deleteNote: "Chỉ người nhập chuyến mới được xoá" }, answer("yes", seen))).toBe("KEEP");
    expect(seen[0].altText).toBeUndefined();
    expect(seen[0].description).toContain("Chỉ người nhập");
  });
});
