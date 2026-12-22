import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import { EXPORT_PAGE_SIZE } from "../src/modules/deptentry/entryLogic";

// 2026-12-22: máy chủ cắt cỡ trang về GridEngine.MAX_PAGE_SIZE (500) mà vòng tải lại tính theo 1000 → tháng 12 Cơ khí 1.680 dòng chỉ
// tải được 1.000 (Sản lượng 155.12 ra 12 ngày / 16 ca thay vì 17 / 24; bảng tháng mất các ô đã nhập).
const JAVA = "../backend/src/main/java/com/ecotel/thong_ke_cao_son/service/grid/GridEngine.java";

const post = vi.fn();
vi.mock("@/config/api.config", () => ({ default: { post: (...a: unknown[]) => post(...a), get: vi.fn() } }));

describe("tải hết bảng nhập liệu phân xưởng theo trang", () => {
  it.skipIf(!existsSync(JAVA))("cỡ trang không vượt giới hạn của máy chủ", () => {
    const max = Number(/MAX_PAGE_SIZE\s*=\s*(\d+)/.exec(readFileSync(JAVA, "utf8"))?.[1]);
    expect(max).toBeGreaterThan(0);
    expect(EXPORT_PAGE_SIZE).toBeLessThanOrEqual(max);
  });

  it("entriesBetween lấy đủ mọi dòng khi máy chủ trả từng trang 500", async () => {
    const total = 1680;
    post.mockImplementation(async (_url: string, body: { page: number; size: number }) => {
      const size = Math.min(body.size, 500);
      const from = body.page * size;
      const ids = Array.from({ length: Math.max(0, Math.min(size, total - from)) }, (_, i) => from + i + 1);
      return { data: { data: { rows: ids.map((id) => ({ id: String(id) })), reports: ids.map((id) => ({ id })), total } } };
    });
    const { entriesBetween } = await import("../src/modules/deptentry/deptEntryService");
    const list = await entriesBetween("co-khi", "2026-11-01", "2026-12-31");
    expect(list).toHaveLength(total);
  });
});
