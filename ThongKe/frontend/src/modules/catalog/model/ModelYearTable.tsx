import { useMemo } from "react";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import "@/styles/catalog-design.css";
import type { ModelPeriodResponse } from "./types";
import { byInputOrder, groupKeepOrder } from "../design/keepOrder";
import { fmtDMY, isoDay } from "../design/dateDMY";

/** Một NĂM mô hình: gom mọi bản ghi `ModelPeriod` có ngày bắt đầu trong năm đó. */
export interface ModelYear {
  key: string;
  year: number;
  records: ModelPeriodResponse[];
}

/** Gom bản ghi phẳng thành danh sách theo NĂM (năm của ngày bắt đầu), năm mới nhất lên đầu. */
export function groupIntoYears(records: ModelPeriodResponse[]): ModelYear[] {
  const map = new Map<string, ModelYear>();
  for (const r of records) {
    const y = r.effectiveFrom.slice(0, 4);
    let item = map.get(y);
    if (!item) {
      item = { key: y, year: Number(y), records: [] };
      map.set(y, item);
    }
    item.records.push(r);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}


/**
 * Bảng mô hình của một NĂM, hiện ngay dưới dòng năm khi bấm Xem (dropdown mở rộng): mỗi mã chủng loại hàng một STT, các khoảng thời gian
 * của mã đó trải dọc (cột Mã / Chủng loại hàng gộp ô); mỗi chủng loại xe là một cột ngang (`<mã xe>.CS` / `.KC`).
 * Bảng gọn có sắp xếp / lọc cột / hiển thị cột / chỉnh bảng. Chỉ XEM — sửa/sao chép/xóa ở danh sách ngoài.
 */
export function ModelYearTable({ year }: { year: ModelYear }) {
  // THỨ TỰ ĐÃ NHẬP (id tăng dần); các dòng cùng (khu vực, mã hàng) đứng liền nhau để gộp ô — muốn sắp xếp thì bấm sắp xếp ở tiêu đề cột
  const rows = useMemo(() => groupKeepOrder(byInputOrder(year.records), (r) => `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`), [year]);
  const vehicleKeys = useMemo(() => {
    const set = new Set<string>();
    year.records.forEach((r) => Object.keys(r.values).forEach((k) => set.add(k)));
    return [...set].sort((a, b) => a.localeCompare(b, "vi", { numeric: true }));
  }, [year]);
  // Khu vực xúc đã hiện ở dòng năm phía trên; chỉ thêm cột này khi năm có NHIỀU khu vực để phân biệt các dòng
  const multiArea = useMemo(() => new Set(year.records.map((r) => r.excavationAreaId ?? null)).size > 1, [year]);
  const columns = useMemo<ViewColumn[]>(
    () => [
      // 2026-12-04: "Thời gian" (MM/yyyy – MM/yyyy) tách thành Từ ngày / Đến ngày dạng dd/MM/yyyy
      { key: "from", label: "Từ ngày", align: "center" },
      { key: "to", label: "Đến ngày", align: "center" },
      ...(multiArea ? [{ key: "area", label: "Khu vực xúc" }] : []),
      { key: "code", label: "Mã chủng loại hàng", strong: true },
      { key: "name", label: "Chủng loại hàng" },
      ...vehicleKeys.map((k) => ({ key: k, label: k, align: "right" as const })),
      { key: "note", label: "Ghi chú" },
    ],
    [vehicleKeys, multiArea],
  );
  const textOf = (r: ModelPeriodResponse, k: string): string => {
    if (k === "area") return r.excavationAreaName || "Tất cả khu vực";
    if (k === "code") return r.cargoTypeCode;
    if (k === "name") return r.cargoTypeName;
    if (k === "from") return fmtDMY(r.effectiveFrom);
    if (k === "to") return fmtDMY(r.effectiveTo);
    if (k === "note") return r.note ?? "";
    const v = r.values[k];
    return v == null ? "" : String(v);
  };
  const sortTextOf = (r: ModelPeriodResponse, k: string): string =>
    k === "from" ? isoDay(r.effectiveFrom) : k === "to" ? isoDay(r.effectiveTo) : textOf(r, k);
  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={columns}
        rows={rows}
        textOf={textOf}
        sortTextOf={sortTextOf}
        storageKey="view:model-year"
        groupBy={(r) => `${r.excavationAreaId ?? "null"}|${r.cargoTypeCode}`}
        groupKeys={multiArea ? ["area", "code", "name"] : ["code", "name"]}
        showCount={false}
      />
    </div>
  );
}
