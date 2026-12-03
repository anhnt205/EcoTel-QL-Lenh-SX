import { useMemo } from "react";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import "@/styles/catalog-design.css";
import { groupKeepOrder } from "../design/keepOrder";
import type { MudLine, MudYear } from "./mudSplitTypes";

export interface VehicleInfo {
  code: string;
  unit: string;
  type: string;
}

/** Cột giống bảng mô hình theo số xe của sheet ĐẤT Book3 (AD, AE, AF, AL, AM, AW, AZ). */
export const MUD_COLS: ViewColumn[] = [
  { key: "vehicle", label: "Số xe", strong: true },
  { key: "unit", label: "ĐVQL xe" },
  { key: "type", label: "Chủng loại xe" },
  { key: "time", label: "Thời gian", align: "center" },
  { key: "tronNk", label: "Bùn NK tách từ bùn trộn", align: "right" },
  { key: "tronKr", label: "Bùn KR tách từ bùn trộn", align: "right" },
  { key: "chanNk", label: "BùnC", align: "right" },
  { key: "chanKr", label: "Bùn khối rời tách từ bùn chặn", align: "right" },
  { key: "note", label: "Ghi chú" },
];

const num = (v: number | null) => (v == null ? "" : Number(v).toLocaleString("vi-VN", { maximumFractionDigits: 6 }));

/** Bảng hệ số tách bùn của một NĂM (mở ngay dưới dòng năm khi bấm Xem) — mỗi xe một dòng; nhiều khoảng tháng của cùng xe gộp một STT. */
export function MudSplitYearTable({ year, vehicles }: { year: MudYear; vehicles: Map<number, VehicleInfo> }) {
  const rows = useMemo(
    () =>
      groupKeepOrder(
        [...year.lines].sort((a, b) => (a.vehicleName ?? "").localeCompare(b.vehicleName ?? "", "vi", { numeric: true }) || a.period.localeCompare(b.period)),
        (l) => String(l.vehicleId ?? ""),
      ),
    [year],
  );
  const textOf = (l: MudLine, k: string): string => {
    const v = l.vehicleId != null ? vehicles.get(l.vehicleId) : undefined;
    switch (k) {
      case "vehicle":
        return v?.code ?? l.vehicleName ?? "";
      case "unit":
        return v?.unit ?? "";
      case "type":
        return v?.type ?? "";
      case "time":
        return l.period.replace(" - ", " – ");
      case "tronNk":
        return num(l.tronNk);
      case "tronKr":
        return num(l.tronKr);
      case "chanNk":
        return num(l.chanNk);
      case "chanKr":
        return num(l.chanKr);
      default:
        return l.note ?? "";
    }
  };
  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={MUD_COLS}
        rows={rows}
        textOf={textOf}
        storageKey="view:mud-split-year"
        groupBy={(l) => String(l.vehicleId ?? "")}
        groupKeys={["vehicle", "unit", "type"]}
        columnGroups={[
          { label: "Bùn trộn (B.TRON, B.TRON.CN)", keys: ["tronNk", "tronKr"], tone: 2 },
          { label: "Bùn chặn (B.chan, B.Chan.CN)", keys: ["chanNk", "chanKr"], tone: 3 },
        ]}
        showCount={false}
      />
    </div>
  );
}
