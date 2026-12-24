import type { ColumnDef } from "@tanstack/react-table";
import type { MiningRecord } from "@/modules/dataentry/types/thong-ke";
import type { ExcavationTripMetrics } from "@/modules/dataentry/services/excavationTripReportService";
import { Button } from "@/components/ui/button";
import { selectColumn, type SelectionStore } from "@/components/table/rowSelection";
import { SortIcon } from "@/components/table/SortHeader";
import { LOAD_COLUMN_LABEL } from "@/modules/dataentry/shared/constants";

/**
 * Bảng chuyến Nhập liệu Khai thác — 2026-11-30, lại 2026-12-05 (chủ dự án: "hiển thị ở bảng view giống các trường bên trong form nhập",
 * "đồng bộ bảng view ở ngoài với dữ liệu nhập"):
 * CÙNG CỘT, CÙNG TÊN, CÙNG THỨ TỰ với form nhập `MiningFlatEntryModal` (một form chung than + đất). Cột tự tính lấy từ
 * `metrics` máy chủ tính khi đọc; dòng than để trống cột đất và ngược lại.
 */

const num = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });

/** Cột chữ/số thường: giá trị hiển thị cũng là giá trị lọc. */
const text = (id: string, header: string, get: (r: MiningRecord) => string, size: number, sortable = true): ColumnDef<MiningRecord> => ({
  id,
  accessorFn: (r) => r.cells?.[id] ?? get(r), // 2026-12-08: bảng máy chủ — chữ do máy chủ tính
  meta: { headerTitle: header },
  header: sortable
    ? ({ column }) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
          {header}
          <SortIcon dir={column.getIsSorted()} className="ml-1 h-3 w-3" />
        </Button>
      )
    : header,
  cell: ({ getValue }) => <span>{getValue<string>()}</span>,
  size,
});

/** Cột tự tính (số) — căn phải. */
const metric = (key: keyof ExcavationTripMetrics, header: string, digits = 3, size = 100): ColumnDef<MiningRecord> => ({
  id: `m_${key}`,
  accessorFn: (r) => r.cells?.[`m_${key}`] ?? num(r.metrics?.[key] as number | null | undefined, digits),
  meta: { headerTitle: header },
  header,
  cell: ({ getValue }) => <span className="block text-right tabular-nums">{getValue<string>()}</span>,
  size,
});

/**
 * 2026-12-08: cột dựng một lần, ô tick đọc kho chọn (components/table/rowSelection.tsx). 2026-11-30 (chủ dự án: "bỏ bút Sửa ở
 * từng chuyến"): sửa bằng cách chọn dòng rồi bấm "Chỉnh sửa" trên đầu trang.
 */
export const getMiningTripsColumns = (selection: SelectionStore): ColumnDef<MiningRecord>[] => [
  selectColumn<MiningRecord>(selection, (r) => r.id),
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
  // 2026-12-05 (chủ dự án: "đồng bộ bảng view ở ngoài với dữ liệu nhập"): ĐÚNG các cột + thứ tự của form `MiningFlatEntryModal`
  // (bỏ các cột form đã bỏ: Mô hình, Tỷ trọng, Than xít…, Đất/Bùn/TD…, Hệ số TĐ, Chủng loại xe, Định mức ca). Giá trị hiện MÃ như form.
  text("year", "Năm", (r) => (r.year ? String(r.year) : ""), 70, true),
  text("month", "Tháng", (r) => (r.month ? String(r.month) : ""), 70, true),
  text("day", "Ngày", (r) => (r.day ? String(r.day) : ""), 70, true),
  text("shift", "Ca", (r) => r.shift || "", 70, true),
  text("mineCode", "Máy xúc", (r) => r.mineCode || "", 100, true),
  text("excavationAreaName", "Khu vực xúc", (r) => r.excavationAreaCode || r.excavationAreaName || "", 110),
  text("receivingPointName", "Nơi nhận tải (Vỉa/Kho)", (r) => r.receivingPointName || "", 140),
  text("excavationBench", "Tầng xúc", (r) => r.excavationBench || "", 90),
  text("floorGroup", "Nhóm tầng xúc", (r) => (r.metrics?.floorGroup != null ? String(r.metrics.floorGroup) : ""), 90),
  text("transportVehicleNo", "Số xe", (r) => r.transportVehicleNo || "", 90, true),
  text("tripCount", "Số chuyến", (r) => (r.tripCount != null ? String(r.tripCount) : ""), 90, true),
  text("loadStatus", LOAD_COLUMN_LABEL, (r) => r.loadStatus || "", 130),
  // Nơi dỡ tải đã bỏ khỏi nhập liệu khai thác (2026-12-05) → bỏ luôn ở bảng ngoài cho đồng bộ
  text("material", "Chủng loại hàng", (r) => r.cargoTypeCode || r.material || "", 150, true),
  text("deductionAmount", "Trừ vơi (đất-m3, than-tấn)", (r) => num(r.deductionAmount, 6), 120), // không làm tròn 3 số lẻ (2026-12-24)
  text("classificationName", "Phân loại", (r) =>
    r.metrics?.kind === "THAN" ? "Than" : r.metrics?.kind === "DAT" ? "Đất" : r.classificationName || r.classificationCode || "", 90, true),
  // Mô hình / Tỷ trọng lấy từ danh mục — để đối chiếu (2026-12-05)
  metric("model", "Mô hình", 4),
  metric("density", "Tỷ trọng", 4),
  metric("totalM3", "Tổng m3"),
  metric("totalTon", "Tổng tấn"),
  // 2026-12-05 (chủ dự án: "thêm cho tôi trường Chủng loại xe (lấy theo xe), trường ĐVQL xe, ĐVQL máy để sau cột Tổng tấn") — như form
  text("vehicleTypeCode", "Chủng loại xe", (r) => r.metrics?.vehicleType || "", 110),
  text("vehicleManagementUnit", "ĐVQL xe", (r) => r.metrics?.vehicleUnit || r.vehicleManagementUnit || "", 110),
  text("excavatorManagementUnit", "ĐVQL máy", (r) => r.excavatorManagementUnitCode || r.excavatorManagementUnit || "", 110),
  text("enteredBy", "Người nhập", (r) => r.enteredBy || "", 180),
];
