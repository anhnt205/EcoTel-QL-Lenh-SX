import { useMemo } from "react";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import "@/styles/catalog-design.css";
import { byInputOrder, groupKeepOrder } from "../design/keepOrder";
import { fmtDMY } from "../design/dateDMY";
import type { VehicleRankBatch, VehicleRankPeriodResponse } from "./types";

const COLS: ViewColumn[] = [
  { key: "vehicle", label: "Số xe", strong: true },
  { key: "unit", label: "Đơn vị quản lý" },
  { key: "vtype", label: "Chủng loại xe" },
  { key: "rank", label: "Hạng xe/máy" },
  { key: "time", label: "Thời gian riêng", align: "center" },
  { key: "note", label: "Ghi chú" },
];

const textOf = (r: VehicleRankPeriodResponse, k: string): string => {
  switch (k) {
    case "vehicle":
      return r.vehicleNumber ?? "";
    case "unit":
      return r.departmentName ?? "";
    case "vtype":
      return r.vehicleTypeName ?? "";
    case "rank":
      return r.vehicleRankCode ?? "";
    case "time":
      return `${fmtDMY(r.effectiveFrom)} – ${fmtDMY(r.effectiveTo)}`;
    default:
      return r.note ?? "";
  }
};

/** Bảng các dòng của một Thời gian chung (mở ngay dưới dòng khi bấm Xem) — các khoảng của cùng một xe gộp một STT. Chỉ xem. */
export function VehicleRankPeriodTable({ batch }: { batch: VehicleRankBatch }) {
  const rows = useMemo(() => groupKeepOrder(byInputOrder(batch.records), (r) => String(r.deviceId)), [batch]);
  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={COLS}
        rows={rows}
        textOf={textOf}
        storageKey="view:vehicle-rank-period"
        groupBy={(r) => String(r.deviceId)}
        groupKeys={["vehicle", "unit", "vtype"]}
        showCount={false}
      />
    </div>
  );
}
