import type { ColumnDef } from "@tanstack/react-table";
import type { TransportRecord } from "@/modules/dataentry/types/thong-ke";
import { Button } from "@/components/ui/button";
import { selectColumn, type SelectionStore } from "@/components/table/rowSelection";
import { SortIcon } from "@/components/table/SortHeader";
import { Check } from "lucide-react";
import { LOAD_COLUMN_LABEL, LOAD_FULL } from "@/modules/dataentry/shared/constants";

/**
 * Bảng Nhập liệu Vận tải — CÙNG các trường và thứ tự cột của form Tạo mới (2026-12-01, chủ dự án: "đồng bộ bảng hiển thị
 * giống các trường như trong bảng Tạo mới"). Danh mục hiện MÃ (2026-11-30: "ở bảng thì hiện mã"). Bỏ các cột form không có
 * (Đá thải, Người nhập chuyến).
 */
const num = (v: number | string | null | undefined, digits = 3) =>
  v === null || v === undefined || v === "" ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });

/** Cột chữ/số thường: giá trị hiển thị cũng là giá trị lọc. */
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
  header: opts.sortable !== false // 2026-12-23: mọi cột đều sắp xếp được
    ? ({ column }) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
          {header}
          <SortIcon dir={column.getIsSorted()} className="ml-1 h-3 w-3" />
        </Button>
      )
    : header,
  cell: ({ getValue }) => <span className={opts.right ? "block text-right tabular-nums" : undefined}>{getValue<string>()}</span>,
  size,
});

/** Cột ô tick (Xe bổ túc, Ngày mưa): lọc theo "Có"/"Không". */
const check = (id: string, header: string, get: (r: TransportRecord) => boolean | undefined): ColumnDef<TransportRecord> => ({
  id,
  accessorFn: (r) => r.cells?.[id] ?? (get(r) ? "Có" : "Không"),
  meta: { headerTitle: header },
  header,
  cell: ({ row }) => (
    <div className="flex justify-center">
      {get(row.original) ? (
        <div className="w-4 h-4 rounded bg-blue-600 text-white flex items-center justify-center">
          <Check className="w-3 h-3 stroke-[3]" />
        </div>
      ) : (
        <div className="w-4 h-4 rounded border border-gray-300 dark:border-gray-700" />
      )}
    </div>
  ),
  size: 75,
});

/**
 * 2026-12-08 ("200 dòng ấn chọn tất cả là treo"): cột KHÔNG còn phụ thuộc tập chọn — dựng một lần; ô tick đọc kho chọn
 * (components/table/rowSelection.tsx). 2026-12-04: bỏ icon bút ở đầu dòng — sửa bằng nút Chỉnh sửa trên thanh.
 */
export const getTransportTripsColumns = (selection: SelectionStore): ColumnDef<TransportRecord>[] => [
  selectColumn<TransportRecord>(selection, (r) => r.id),
  {
    id: "stt",
    header: "STT",
    cell: ({ row, table }) => (
      // bảng máy chủ: số thứ tự nối tiếp qua các trang (2026-12-08)
      <span className="text-gray-500">
        {(table.options.manualPagination ? table.getState().pagination.pageIndex * table.getState().pagination.pageSize : 0) + row.index + 1}
      </span>
    ),
    size: 45,
    enableSorting: false,
  },
  // ── Đúng thứ tự cột của form Tạo mới nhập liệu vận tải ──
  text("year", "Năm", (r) => (r.year ? String(r.year) : ""), 70, { sortable: true }),
  text("month", "Tháng", (r) => (r.month ? String(r.month) : ""), 70, { sortable: true }),
  text("day", "Ngày", (r) => (r.day ? String(r.day) : ""), 70, { sortable: true }),
  text("shift", "Ca", (r) => r.shift || "", 60, { sortable: true }),
  text("excavationArea", "Khu vực xúc", (r) => r.excavationAreaCode || r.excavationArea || "", 110),
  text("excavatorEquipment", "Máy xúc", (r) => r.excavatorCode || r.excavatorEquipment || "", 110, { sortable: true }),
  text("pickupLocation", "Nơi nhận tải (Vỉa/Kho)", (r) => r.pickupLocationCode || r.pickupLocation || "", 150),
  text("pickupBench", "Tầng nhận tải", (r) => r.pickupBench || "", 100),
  text("unloadBench", "Tầng dỡ tải", (r) => r.unloadBench || "", 100),
  text("fullRouteDistance", "CĐ toàn tuyến (km)", (r) => num(r.fullRouteDistance), 110, { right: true }),
  text("fullRouteElevate", "Nâng tải toàn tuyến (m)", (r) => num(r.fullRouteElevate), 120, { right: true }),
  text("localSlopeDist", "CĐ dốc cục bộ (km)", (r) => num(r.localSlopeDist), 110, { right: true }),
  text("localSlopeDegree", "Dốc cục bộ (m)", (r) => num(r.localSlopeDegree), 100, { right: true }),
  text("unloadLocationName", "Nơi dỡ tải", (r) => r.unloadLocationCode || r.unloadLocationName || "", 130),
  text("cargoType", "Chủng loại hàng", (r) => r.cargoTypeCode || r.cargoType || "", 140, { sortable: true }),
  text("vehicleNo", "Số xe", (r) => r.vehicleNo || "", 100, { sortable: true }),
  text("tripCount", "Số chuyến", (r) => (r.tripCount != null ? String(r.tripCount) : ""), 90, { sortable: true, right: true }),
  // 2026-12-03 (chủ dự án): "Nâng tải bình quân" trước KL qua cân — chỉ theo dõi
  text("averageLift", "Nâng tải bình quân", (r) => num(r.averageLift), 110, { right: true }),
  text("weighedWeightTon", "KL qua cân (tấn)", (r) => num(r.weighedWeightTon), 110, { right: true }),
  text("loadStatus", LOAD_COLUMN_LABEL, (r) => r.loadStatus || LOAD_FULL, 140),
  text("provisionalModel", "Mô hình (tạm tính)", (r) => num(r.provisionalModel, 6), 110, { right: true }),
  text("provisionalDensity", "Tỷ trọng (tạm tính)", (r) => num(r.provisionalDensity, 6), 110, { right: true }),
  text("deductionAmount", "Trừ vơi (đất-m3, than-tấn)", (r) => num(r.deductionAmount, 6), 120, { right: true }), // không làm tròn 3 số lẻ (2026-12-24)
  // 2026-12-01 (chủ dự án): "Thêm trường Ca xe, chọn 1 trong 3 option: 1, 2, 3", "để trước ô Xe bổ túc"
  text("vehicleShift", "Ca xe", (r) => r.vehicleShift || "", 64, { sortable: true }),
  check("isTraineeVehicle", "Xe bổ túc", (r) => r.isTraineeVehicle),
  check("isRainyDay", "Ngày mưa", (r) => r.isRainyDay),
  text("ctnbDeviationCoefficient", "Hệ số chênh lệch CTNB", (r) => num(r.ctnbDeviationCoefficient, 6), 90, { right: true }), // Hệ số CTNB (2026-12-24, chủ dự án: "Thêm trường Hệ số CTNB vào Nhập liệu Vận tải, để sau cột Ngày mưa")
  // 2026-12-05 (chủ dự án: "ở nhập liệu vận tải bảng báo chuyến thì bỏ 4 trường nhiên liệu đi, có riêng bảng nhiên liệu bên dưới
  // có rồi"): bỏ NL tồn đầu / NL tồn cuối / NL lĩnh / NL sử dụng — xem ở Bảng báo nhiên liệu (transportFuelColumns)
  text("operatorBadgeNo", "Thẻ lương", (r) => r.operatorBadgeNo || "", 100),
  text("operatorName", "Nhân viên", (r) => r.operatorName || "", 150),
  // 2026-12-03 (chủ dự án): "Đơn vị QLTB là đơn vị quản lý máy, Đơn vị là đơn vị quản lý xe", "Đơn vị QLTB > ĐVQL máy, Đơn vị > ĐVQL xe"
  text("operatorUnit", "ĐVQL xe", (r) => r.operatorUnit || "", 120),
  text("equipmentUnit", "ĐVQL máy", (r) => r.equipmentUnit || "", 120),
  text("pickupBenchGroup", "Nhóm tầng nhận tải", (r) => (r.pickupBenchGroup != null ? String(r.pickupBenchGroup) : ""), 120),
  text("vehicleType", "Chủng loại xe", (r) => r.vehicleType || "", 120),
  text("seamGroup", "Nhóm vỉa", (r) => r.seamGroup || "", 120),
  text("cargoGroup", "Nhóm hàng", (r) => r.cargoGroup || "", 120),
  // 2026-12-03 (chủ dự án): "thêm cho tôi cột Người nhập chuyến ở cuối bảng nhé (thẻ lương - Tên)"
  text("enteredBy", "Người nhập", (r) => r.enteredBy || "", 180),
];
