import { describe, expect, it } from "vitest";
import { createSelectionStore, selectionState } from "../src/components/table/rowSelection";

// 2026-12-08 — chủ dự án: "Khi tôi để 1 page tầm 200 dòng ấn chọn tất cả là treo luôn". Kho chọn ngoài: ô tick tự đăng ký,
// bảng không vẽ lại khi chọn. Kiểm tra đúng logic chọn + chỉ báo thay đổi khi thật sự đổi.
describe("kho chọn dòng", () => {
  it("chọn / bỏ chọn nhiều dòng trong MỘT lần báo, giữ dòng đã chọn ở trang khác", () => {
    const s = createSelectionStore();
    let calls = 0;
    s.subscribe(() => calls++);
    const page1 = Array.from({ length: 200 }, (_, i) => `t${i}`);
    s.setMany(page1, true);
    expect(s.get().size).toBe(200);
    expect(calls).toBe(1);
    s.toggle("p2_x");
    expect(s.get().size).toBe(201);
    s.setMany(page1, false); // bỏ chọn trang 1 — dòng trang 2 vẫn còn
    expect([...s.get()]).toEqual(["p2_x"]);
    expect(calls).toBe(3);
  });

  it("không báo khi không có gì đổi (không vẽ lại vô ích)", () => {
    const s = createSelectionStore();
    let calls = 0;
    s.subscribe(() => calls++);
    s.setMany(["a", "b"], false);
    s.clear();
    expect(calls).toBe(0);
    s.setMany(["a", "b"], true);
    s.setMany(["a"], true);
    expect(calls).toBe(1);
  });

  it("mỗi lần đổi là một tập MỚI (React nhận ra thay đổi), tập cũ giữ nguyên", () => {
    const s = createSelectionStore();
    const before = s.get();
    s.toggle("a");
    expect(s.get()).not.toBe(before);
    expect(before.size).toBe(0);
  });

  it("trạng thái ô chọn tất cả: tất cả / một phần / không", () => {
    const sel = new Set(["a", "b"]);
    expect(selectionState(sel, ["a", "b"])).toBe("all");
    expect(selectionState(sel, ["a", "c"])).toBe("some");
    expect(selectionState(sel, ["c"])).toBe("none");
    expect(selectionState(sel, [])).toBe("none");
  });
});
