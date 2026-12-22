import { describe, expect, it } from "vitest";
import type { ColumnDef } from "@tanstack/react-table";
import { withSortHeaders } from "../src/components/table/SortHeader";

type R = { a: string };

describe("một kiểu nút sắp xếp cho mọi cột (2026-12-23)", () => {
  it("cột có dữ liệu + tiêu đề chữ → tiêu đề có nút sắp xếp, tên cột giữ ở meta.headerTitle; STT / ô tick / cột thao tác giữ nguyên", () => {
    const cols: ColumnDef<R, unknown>[] = [
      { id: "a", accessorFn: (r) => r.a, header: "Người nhập" },
      { id: "stt", accessorFn: () => 1, header: "STT", enableSorting: false },
      { id: "act", header: "Thao tác", cell: () => null },
      { id: "fn", accessorFn: (r) => r.a, header: () => "x" },
    ];
    const out = withSortHeaders(cols);
    expect(typeof out[0].header).toBe("function");
    expect((out[0].meta as { headerTitle?: string }).headerTitle).toBe("Người nhập");
    expect(out[1]).toBe(cols[1]);
    expect(out[2]).toBe(cols[2]);
    expect(out[3]).toBe(cols[3]);
  });
});
