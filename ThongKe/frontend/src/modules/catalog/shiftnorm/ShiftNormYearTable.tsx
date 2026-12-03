import { useMemo } from "react";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import "@/styles/catalog-design.css";
import { byInputOrder, groupKeepOrder } from "../design/keepOrder";
import type { ShiftNormResponse, ShiftNormYear } from "./shiftNormTypes";

const COLS: ViewColumn[] = [
  { key: "excavator", label: "Máy xúc", strong: true },
  { key: "time", label: "Thời gian", align: "center" },
  { key: "norm", label: "Định mức ca", align: "right" },
  { key: "note", label: "Ghi chú" },
];

const textOf = (r: ShiftNormResponse, k: string): string => {
  switch (k) {
    case "excavator":
      return r.excavatorName ?? "";
    case "time":
      return r.period.replace(" - ", " – ");
    case "norm":
      return r.norm == null ? "" : Number(r.norm).toLocaleString("vi-VN", { maximumFractionDigits: 6 });
    default:
      return r.note ?? "";
  }
};

/** Bảng định mức ca của một NĂM (mở ngay dưới dòng năm khi bấm Xem) — các khoảng thời gian của cùng máy xúc gộp một STT. Chỉ xem. */
export function ShiftNormYearTable({ year }: { year: ShiftNormYear }) {
  const rows = useMemo(() => groupKeepOrder(byInputOrder(year.records), (r) => String(r.excavatorId ?? "")), [year]);
  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={COLS}
        rows={rows}
        textOf={textOf}
        storageKey="view:shift-norm-year"
        groupBy={(r) => String(r.excavatorId ?? "")}
        groupKeys={["excavator"]}
        showCount={false}
      />
    </div>
  );
}
