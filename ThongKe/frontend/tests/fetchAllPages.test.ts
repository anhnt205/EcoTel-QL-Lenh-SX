import { describe, it, expect } from "vitest";
import { fetchAllPages } from "../src/lib/fetchAllPages";

// Hồi quy 2026-12-01: trang Nhập liệu chỉ hiện 61/184 chuyến vì chỉ tải trang đầu 20 phiếu.
describe("fetchAllPages", () => {
  const items = Array.from({ length: 82 }, (_, i) => i + 1); // 82 phiếu như ngày 28/11
  const server = (size: number) => async (page: number) => {
    const content = items.slice(page * size, page * size + size);
    const totalPages = Math.ceil(items.length / size);
    return { content, totalPages, totalElements: items.length, last: page + 1 >= totalPages };
  };

  it("gộp đủ mọi trang, không trùng, không sót", async () => {
    const res = await fetchAllPages<number>(server(20), 20);
    expect(res.content).toEqual(items);
  });

  it("một trang đủ lớn thì gọi 1 lần", async () => {
    let calls = 0;
    const s = server(500);
    const res = await fetchAllPages<number>(async (p) => { calls++; return s(p); }, 500);
    expect(res.content.length).toBe(82);
    expect(calls).toBe(1);
  });

  it("API trả mảng (không phân trang) thì nhận nguyên mảng", async () => {
    const res = await fetchAllPages<number>(async () => [1, 2, 3]);
    expect(res.content).toEqual([1, 2, 3]);
  });

  it("không lặp vô hạn khi máy chủ báo sai cờ last", async () => {
    let calls = 0;
    const res = await fetchAllPages<number>(async () => { calls++; return { content: [], last: false, totalPages: 99 }; }, 10);
    expect(res.content).toEqual([]);
    expect(calls).toBe(1);
  });
});
