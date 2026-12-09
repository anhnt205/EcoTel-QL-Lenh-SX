import { describe, expect, it } from "vitest";
import { createTable, getCoreRowModel, getSortedRowModel, getFilteredRowModel, getPaginationRowModel, type ColumnDef } from "@tanstack/react-table";
import { selectedInScreenOrder } from "../src/components/table/selectedOrder";

type R = { id: number; code: string };
const data: R[] = [{ id: 1, code: "B" }, { id: 2, code: "C" }, { id: 3, code: "A" }];
const columns: ColumnDef<R>[] = [{ accessorKey: "code" }];

function build(sortDesc: boolean | null, selected: Record<string, boolean>) {
  return createTable<R>({
    data, columns, state: { sorting: sortDesc === null ? [] : [{ id: "code", desc: sortDesc }], rowSelection: selected, columnPinning: {}, columnVisibility: {}, columnOrder: [], columnFilters: [], globalFilter: "", pagination: { pageIndex: 0, pageSize: 2 } },
    onStateChange: () => {}, renderFallbackValue: null, getRowId: (r) => String(r.id),
    getCoreRowModel: getCoreRowModel(), getSortedRowModel: getSortedRowModel(), getFilteredRowModel: getFilteredRowModel(), getPaginationRowModel: getPaginationRowModel(),
  });
}

describe("selectedInScreenOrder", () => {
  it("không sắp xếp: theo thứ tự dữ liệu", () => {
    expect(selectedInScreenOrder(build(null, { "1": true, "3": true })).map((r) => r.code)).toEqual(["B", "A"]);
  });
  it("đã bấm sắp xếp cột: theo thứ tự đang hiển thị, kể cả dòng ở trang khác", () => {
    expect(selectedInScreenOrder(build(false, { "1": true, "3": true, "2": true })).map((r) => r.code)).toEqual(["A", "B", "C"]);
    expect(selectedInScreenOrder(build(true, { "1": true, "3": true })).map((r) => r.code)).toEqual(["B", "A"]);
  });
});
