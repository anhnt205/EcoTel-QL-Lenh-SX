import type { ColumnDef } from "@tanstack/react-table";
import type { TransportRecord } from "@/modules/dataentry/types/thong-ke";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { ArrowUpDown } from "lucide-react";

/**
 * Bảng BÁO NHIÊN LIỆU Vận tải — 2026-12-03 (chủ dự án: "QLTB > Đơn vị QLTB, PXVT > Đơn vị, Người nhập chuyến > Nhân viên,
 * Thêm cột Người nhập chuyến (thẻ lương - tên người nhập chuyến) như bên trên ấy", "đồng bộ tiêu đề, thứ tự tiêu đề giống bên
 * trên nhé", "giữa 2 bảng chuyến và nhiên liệu, nhiên liệu lấy theo báo chuyến").
 *  - Dòng nhiên liệu lấy từ CHÍNH dữ liệu báo chuyến (một dòng / ngày + ca + số xe — xem fuelRows ở TransportEntryPage).
 *  - Tên + thứ tự cột GIỐNG bảng chuyến (transportTripsColumns): Năm, Tháng, Ngày, Ca, Số xe, NL tồn đầu, NL tồn cuối, NL lĩnh,
 *    NL sử dụng, Thẻ lương, Nhân viên, ĐVQL xe, ĐVQL máy, Chủng loại xe, Người nhập chuyến.
 *  - BỎ các giá trị giả điền sẵn khi trống ("VT7", "HD 465-7R", "8753", "Trần Hồng Sơn", "505", "1,188"…) — trống thì để trống.
 */

const num = (v: number | string | null | undefined, digits = 3) =>
  v === null || v === undefined || v === "" ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });

const text = (
  id: string,
  header: string,
  get: (r: TransportRecord) => string,
  size: number,
  opts: { sortable?: boolean; right?: boolean } = {},
): ColumnDef<TransportRecord> => ({
  id,
  accessorFn: (r) => r.cells?.[id] ?? get(r), // 2026-12-08: bảng máy chủ — chữ do máy chủ tính
  meta: { headerTitle: header },
  header: opts.sortable
    ? ({ column }) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
          {header}
          <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      )
    : header,
  cell: ({ getValue }) => <span className={opts.right ? "block text-right tabular-nums" : undefined}>{getValue<string>()}</span>,
  size,
});

/** NL sử dụng = tồn đầu + lĩnh − tồn cuối (như bảng chuyến); chưa nhập gì thì để trống. */
const fuelUsed = (r: TransportRecord): string => {
  if (r.fuelConsumption !== undefined && r.fuelConsumption !== null) return num(r.fuelConsumption);
  const has = [r.initialFuel, r.receivedFuel, r.finalFuel].some((v) => v !== undefined && v !== null && String(v) !== "");
  if (!has) return "";
  return num((Number(r.initialFuel) || 0) + (Number(r.receivedFuel) || 0) - (Number(r.finalFuel) || 0));
};

export const getTransportFuelColumns = (
  selectedIds: Set<string>,
  onToggleSelectAll: (checked: boolean) => void,
  onToggleSelectRow: (id: string) => void,
): ColumnDef<TransportRecord>[] => [
  {
    id: "select",
    header: ({ table }) => {
      const pageRows = table.getRowModel().rows;
      const isAllSelected = pageRows.length > 0 && pageRows.every((r) => r.original.id && selectedIds.has(r.original.id));
      const isSomeSelected = pageRows.some((r) => r.original.id && selectedIds.has(r.original.id)) && !isAllSelected;
      return (
        <div className="flex justify-center">
          <Checkbox
            checked={isAllSelected ? true : isSomeSelected ? "indeterminate" : false}
            onCheckedChange={(v) => onToggleSelectAll(!!v)}
            aria-label="Select all"
            className="border-white data-[state=checked]:bg-white data-[state=checked]:text-blue-600 dark:border-white"
          />
        </div>
      );
    },
    cell: ({ row }) => {
      const rowId = row.original.id;
      return (
        <div className="flex justify-center">
          <Checkbox checked={!!(rowId && selectedIds.has(rowId))} onCheckedChange={() => rowId && onToggleSelectRow(rowId)} aria-label="Select row" />
        </div>
      );
    },
    size: 50,
    enableSorting: false,
    enableHiding: false,
  },
  {
    id: "stt",
    header: "STT",
    cell: ({ row, table }) => (
      // bảng máy chủ: số thứ tự nối tiếp qua các trang (2026-12-08)
      <span className="text-gray-500">
        {(table.options.manualPagination ? table.getState().pagination.pageIndex * table.getState().pagination.pageSize : 0) + row.index + 1}
      </span>
    ),
    size: 50,
    enableSorting: false,
  },
  text("year", "Năm", (r) => (r.year ? String(r.year) : ""), 70, { sortable: true }),
  text("month", "Tháng", (r) => (r.month ? String(r.month) : ""), 70, { sortable: true }),
  text("day", "Ngày", (r) => (r.day ? String(r.day) : ""), 70, { sortable: true }),
  text("shift", "Ca", (r) => r.shift || "", 60, { sortable: true }),
  text("vehicleNo", "Số xe", (r) => r.vehicleNo || "", 100, { sortable: true }),
  text("initialFuel", "NL tồn đầu", (r) => num(r.initialFuel), 90, { right: true }),
  text("finalFuel", "NL tồn cuối", (r) => num(r.finalFuel), 90, { right: true }),
  text("receivedFuel", "NL lĩnh", (r) => num(r.receivedFuel), 90, { right: true }),
  text("fuelConsumption", "NL sử dụng", fuelUsed, 90, { right: true }),
  text("operatorBadgeNo", "Thẻ lương", (r) => r.operatorBadgeNo || "", 100),
  text("operatorName", "Nhân viên", (r) => r.operatorName || r.createdBy || "", 150),
  // 2026-12-03 (chủ dự án): "Đơn vị QLTB là đơn vị quản lý máy, Đơn vị là đơn vị quản lý xe", "Đơn vị QLTB > ĐVQL máy, Đơn vị > ĐVQL xe"
  text("operatorUnit", "ĐVQL xe", (r) => r.operatorUnit || "", 120),
  text("equipmentUnit", "ĐVQL máy", (r) => r.equipmentUnit || "", 120),
  text("vehicleType", "Chủng loại xe", (r) => r.vehicleType || "", 120),
  text("enteredBy", "Người nhập chuyến", (r) => r.enteredBy || "", 180),
];
