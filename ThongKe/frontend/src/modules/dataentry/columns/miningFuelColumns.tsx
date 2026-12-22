import type { ColumnDef } from "@tanstack/react-table";
import type { MiningRecord } from "@/modules/dataentry/types/thong-ke";
import { Button } from "@/components/ui/button";
import { SortIcon } from "@/components/table/SortHeader";

/** Cột Năm / Tháng / Ngày / Ca: sắp theo SỐ (10 sau 9), bấm tiêu đề để sắp. */
const ymd = (id: string, header: string, get: (r: MiningRecord) => string): ColumnDef<MiningRecord> => ({
  id,
  accessorFn: get,
  meta: { headerTitle: header },
  sortingFn: (a, b, col) => (Number(a.getValue(col)) || 0) - (Number(b.getValue(col)) || 0),
  header: ({ column }) => (
    <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
      {header}
      <SortIcon dir={column.getIsSorted()} className="ml-1 h-3 w-3" />
    </Button>
  ),
  cell: ({ getValue }) => <span>{getValue<string>()}</span>,
  size: 70,
});

export const getMiningFuelColumns = (
  selectedIds: Set<string>,
  onToggleSelectAll: (checked: boolean) => void,
  onToggleSelectRow: (id: string) => void,
): ColumnDef<MiningRecord>[] => [
  // 2026-12-22 (chủ dự án: "nút tick bảng nhiên liệu đang khác các bảng khác"): cùng ô tick gốc như bảng chuyến
  // (components/table/rowSelection — RowSelectCheckbox / SelectAllCheckbox)
  {
    id: "select",
    header: ({ table }) => {
      const pageRows = table.getRowModel().rows;
      const all = pageRows.length > 0 && pageRows.every((r) => r.original.id && selectedIds.has(r.original.id));
      const some = !all && pageRows.some((r) => r.original.id && selectedIds.has(r.original.id));
      return (
        <div className="flex justify-center">
          <input
            type="checkbox"
            ref={(el) => {
              if (el) el.indeterminate = some;
            }}
            checked={all}
            disabled={pageRows.length === 0}
            onChange={() => onToggleSelectAll(!all)}
            aria-label="Chọn tất cả dòng đang hiện"
            className="size-4 cursor-pointer accent-white align-middle"
          />
        </div>
      );
    },
    cell: ({ row }) => {
      const rowId = row.original.id;
      return (
        <div className="flex items-center justify-center">
          {rowId ? (
            <input
              type="checkbox"
              data-row-select=""
              checked={selectedIds.has(rowId)}
              onChange={() => onToggleSelectRow(rowId)}
              aria-label="Chọn dòng"
              className="size-4 cursor-pointer accent-blue-600 align-middle"
            />
          ) : null}
        </div>
      );
    },
    size: 50,
    enableSorting: false,
    enableHiding: false,
    enableResizing: false,
  },
  {
    id: "stt",
    header: "STT",
    cell: ({ row }) => (
      <span className="text-gray-500">{row.index + 1}</span>
    ),
    size: 50,
    enableSorting: false,
  },
  // 2026-12-22 (chủ dự án: "Thời gian đổi thành Năm/Tháng/Ngày/Ca cho tôi"): như bảng chuyến (trước đây cột Thời gian ghép ngày/tháng
  // với năm 2026 cố định, thiếu ngày thì hiện "05/08/2026" giả; Ca trống hiện "Ca 1" giả)
  ymd("year", "Năm", (r) => (r.year ? String(r.year) : "")),
  ymd("month", "Tháng", (r) => (r.month ? String(r.month) : "")),
  ymd("day", "Ngày", (r) => (r.day ? String(r.day) : "")),
  ymd("shift", "Ca", (r) => String(r.shift ?? "").replace(/^Ca\s*/i, "")),
  // 2026-12-04 (chủ dự án: "bỏ cột nơi chất tải, tầng xúc ở bảng báo nhiên liệu")
  {
    accessorKey: "mineCode",
    id: "mineCode",
    meta: { headerTitle: "Máy xúc" },
    header: ({ column }) => (
      <Button
        variant="ghost"
        onClick={() => column.toggleSorting(column.getIsSorted() === "asc")}
        className="h-7 px-1 text-sm font-bold hover:bg-transparent"
      >
        Máy xúc
        <SortIcon dir={column.getIsSorted()} className="ml-1 h-3 w-3" />
      </Button>
    ),
    cell: ({ row }) => (
      <span className="font-medium">
        {row.original.mineCode || ""}
      </span>
    ),
    size: 120,
  },
  {
    // 2026-12-03 (chủ dự án: "Đơn vị QLTB là đơn vị quản lý máy", "Đơn vị QLTB > ĐVQL máy"): bảng nhiên liệu theo MÁY XÚC →
    // đơn vị quản lý máy xúc; bỏ giá trị giả "VT7" khi trống
    accessorKey: "excavatorManagementUnit",
    id: "excavatorManagementUnit",
    header: "ĐVQL máy",
    cell: ({ row }) => row.original.excavatorManagementUnit || "",
    size: 150,
  },
  {
    accessorKey: "initialFuel",
    id: "initialFuel",
    header: "Nhiên liệu tồn đầu (lít)",
    cell: ({ row }) => (
      <span className="font-medium">{row.original.initialFuel ?? ""}</span>
    ),
    size: 175,
  },
  {
    accessorKey: "receivedFuel",
    id: "receivedFuel",
    header: "Nhiên liệu lĩnh (lít)",
    cell: ({ row }) => (
      <span className="font-medium">{row.original.receivedFuel ?? ""}</span>
    ),
    size: 160,
  },
  {
    accessorKey: "finalFuel",
    id: "finalFuel",
    header: "Nhiên liệu tồn cuối (lít)",
    cell: ({ row }) => (
      <span className="font-medium">{row.original.finalFuel ?? ""}</span>
    ),
    size: 175,
  },
  {
    id: "fuelConsumption",
    header: "Nhiên liệu sử dụng (lít)",
    cell: ({ row }) => {
      const fuelUsed =
        row.original.fuelConsumption ??
        Math.max(
          0,
          (Number(row.original.initialFuel) || 0) +
            (Number(row.original.receivedFuel) || 0) -
            (Number(row.original.finalFuel) || 0),
        );
      return (
        <span>
          {fuelUsed}
        </span>
      );
    },
    size: 135,
  },
  {
    accessorKey: "createdBy",
    id: "createdBy",
    header: "Người nhập",
    cell: ({ row }) => (
      <span className="font-medium">
        {row.original.createdBy || ""}
      </span>
    ),
    size: 150,
  },
  // 2026-11-30 (chủ dự án: "Bảng Nhập liệu đâu còn trạng thái đối chiếu/khớp/cần sửa"): bỏ cột Trạng thái — xem ở Đối chiếu
];
