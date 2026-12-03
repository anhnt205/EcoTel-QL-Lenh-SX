import type { ColumnDef } from "@tanstack/react-table";
import type { MiningRecord } from "@/modules/dataentry/types/thong-ke";
import type { ExcavationTripMetrics } from "@/modules/dataentry/services/excavationTripReportService";
import { Checkbox } from "@/components/ui/checkbox";
import { Button } from "@/components/ui/button";
import { ArrowUpDown } from "lucide-react";
import { LOAD_COLUMN_LABEL } from "@/modules/dataentry/shared/constants";

/**
 * Bảng chuyến Nhập liệu Khai thác — 2026-11-30 (chủ dự án: "hiển thị ở bảng view giống các trường bên trong form nhập"):
 * CÙNG CỘT, CÙNG TÊN, CÙNG THỨ TỰ với form nhập `MiningFlatEntryModal` (một form chung than + đất). Cột tự tính lấy từ
 * `metrics` máy chủ tính khi đọc; dòng than để trống cột đất và ngược lại.
 */

const num = (v: number | null | undefined, digits = 3) =>
  v === null || v === undefined ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: digits });

/** Cột chữ/số thường: giá trị hiển thị cũng là giá trị lọc. */
const text = (id: string, header: string, get: (r: MiningRecord) => string, size: number, sortable = false): ColumnDef<MiningRecord> => ({
  id,
  accessorFn: get,
  meta: { headerTitle: header },
  header: sortable
    ? ({ column }) => (
        <Button variant="ghost" onClick={() => column.toggleSorting(column.getIsSorted() === "asc")} className="h-7 px-1 text-sm font-bold hover:bg-transparent">
          {header}
          <ArrowUpDown className="ml-1 h-3 w-3" />
        </Button>
      )
    : header,
  cell: ({ getValue }) => <span>{getValue<string>()}</span>,
  size,
});

/** Cột tự tính (số) — căn phải. */
const metric = (key: keyof ExcavationTripMetrics, header: string, digits = 3, size = 100): ColumnDef<MiningRecord> => ({
  id: `m_${key}`,
  accessorFn: (r) => num(r.metrics?.[key] as number | null | undefined, digits),
  meta: { headerTitle: header },
  header,
  cell: ({ getValue }) => <span className="block text-right tabular-nums">{getValue<string>()}</span>,
  size,
});

export const getMiningTripsColumns = (
  selectedIds: Set<string>,
  onToggleSelectAll: (checked: boolean) => void,
  onToggleSelectRow: (id: string) => void,
  onEditRow: (row: MiningRecord) => void,
): ColumnDef<MiningRecord>[] => [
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
      // 2026-11-30 (chủ dự án: "bỏ bút Sửa ở từng chuyến"): sửa bằng cách chọn dòng rồi bấm "Chỉnh sửa" trên đầu trang
      void onEditRow;
      return (
        <div className="flex items-center justify-center">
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
    cell: ({ row }) => <span className="text-gray-500">{row.index + 1}</span>,
    size: 50,
    enableSorting: false,
  },
  // 2026-11-30: bỏ cột Trạng thái (xem ở Đối chiếu); bỏ Nơi chất tải / Số thẻ lương / Họ tên / Đơn vị / Người nhập — form không có
  text("classificationName", "Phân loại", (r) => r.classificationCode || r.classificationName || "", 90, true),
  text("year", "Năm", (r) => (r.year ? String(r.year) : ""), 70, true),
  text("month", "Tháng", (r) => (r.month ? String(r.month) : ""), 70, true),
  text("day", "Ngày", (r) => (r.day ? String(r.day) : ""), 70, true),
  text("shift", "Ca", (r) => r.shift || "", 70, true),
  // Thứ tự + tên theo chủ dự án 2026-11-30: "Ngày/Ca/Số xe/Roda/Máy xúc/Tầng xúc/Nơi nhận tải (Vỉa xúc)/Nhóm tầng xúc/
  // Chủng loại hàng/Mô hình/Tỷ trọng/Số chuyến/Nơi dỡ tải" — giống form nhập
  text("transportVehicleNo", "Số xe", (r) => r.transportVehicleNo || "", 90, true),
  text("loadStatus", LOAD_COLUMN_LABEL, (r) => r.loadStatus || "", 130),
  text("mineCode", "Máy xúc", (r) => r.mineCode || "", 100, true),
  text("excavationBench", "Tầng xúc", (r) => r.excavationBench || "", 90),
  // chủ dự án 2026-11-30: "cho cột Khu vực xúc trước cột Vỉa xúc"
  text("excavationAreaName", "Khu vực xúc", (r) => r.excavationAreaCode || r.excavationAreaName || "", 110),
  text("receivingPointName", "Nơi nhận tải (Vỉa xúc)", (r) => r.receivingPointName || "", 140),
  // 2026-12-03 (chủ dự án): "cột chủng loại hàng xếp trước cột nhóm tầng xúc" (giống form nhập)
  text("material", "Chủng loại hàng", (r) => r.cargoTypeCode || r.material || "", 150, true),
  text("floorGroup", "Nhóm tầng xúc", (r) => (r.metrics?.floorGroup != null ? String(r.metrics.floorGroup) : ""), 90),
  metric("model", "Mô hình", 4),
  metric("density", "Tỷ trọng", 4),
  text("tripCount", "Số chuyến", (r) => (r.tripCount != null ? String(r.tripCount) : ""), 90, true),
  text("unloadingPointName", "Nơi dỡ tải", (r) => r.unloadingPointCode || r.unloadingPointName || "", 130),
  // Than
  metric("coalXit", "Than xít"),
  metric("coalXitSt1", "Than xít ST1"),
  metric("coalXitSt2", "Than xít ST2"),
  metric("xitM3", "Xít (m3)"),
  metric("xitTon", "Xít (tấn)"),
  metric("xitTonSt1", "Xít (tấn ST1)"),
  metric("xitTonSt2", "Xít (tấn ST2)"),
  metric("coal", "Than"),
  text("surveyFactor", "Hệ số TĐ", (r) => (r.metrics?.kind === "THAN" ? num(r.surveyFactor ?? 1, 6) : ""), 80),
  metric("coalSurvey", "Than TĐ"),
  // Đất
  metric("totalM3", "Tổng m3"),
  metric("soilBlockM3", "Đất nguyên khối (m3)", 3, 120),
  metric("mudBlockM3", "Bùn nguyên khối (m3)", 3, 120),
  metric("mudLooseM3", "Bùn khối rời"),
  text("surveyFactorSoil", "Hệ số TĐ đất", (r) => (r.metrics?.kind === "DAT" ? num(r.surveyFactorSoil ?? 1, 6) : ""), 90),
  text("surveyFactorMud", "Hệ số TĐ bùn", (r) => (r.metrics?.kind === "DAT" ? num(r.surveyFactorMud ?? 1, 6) : ""), 90),
  metric("ddltTon", "Tấn DDLT"),
  metric("ddltSurveyTon", "TD.Tấn ĐLT"),
  metric("totalSurveyM3", "Td.Tổng m3"),
  metric("soilBlockSurveyM3", "TD.Đất nguyên khối (m3)", 3, 130),
  metric("mudBlockSurveyM3", "TD.Bùn nguyên khối (m3)", 3, 130),
  metric("mudLooseSurveyM3", "TD.Bùn khối rời (m3)", 3, 120),
  // 2026-12-03 (chủ dự án): "cho cột Chủng loại xe, ĐVQL xe, ĐVQL máy, Định mức ca theo thứ tự này xuống dưới cùng nhé" (giống form)
  text("vehicleType", "Chủng loại xe", (r) => r.metrics?.vehicleType || r.vehicleType || "", 110),
  text("vehicleManagementUnit", "ĐVQL xe", (r) => r.metrics?.vehicleUnit || r.vehicleManagementUnit || "", 110),
  text("excavatorManagementUnit", "ĐVQL máy", (r) => r.excavatorManagementUnit || "", 110),
  metric("shiftNorm", "Định mức ca"),
  // 2026-12-03 (chủ dự án): cột "Người nhập chuyến" (thẻ lương - Tên) ở cuối bảng — "áp dụng cho cả khai thác"
  text("enteredBy", "Người nhập chuyến", (r) => r.enteredBy || "", 180),
];
