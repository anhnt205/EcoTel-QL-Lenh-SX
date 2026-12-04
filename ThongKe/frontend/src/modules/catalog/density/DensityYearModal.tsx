import { useMemo } from "react";
import ViewGrid, { type ViewColumn } from "../design/ViewGrid";
import "@/styles/catalog-design.css";
import type { DensityBatch, DensityParameterResponse } from "./types";
import { byInputOrder, groupKeepOrder } from "../design/keepOrder";
import { fmtDMY, isoDay } from "../design/dateDMY";

/** Một NĂM tỷ trọng: gom mọi lô (khoảng thời gian × khu vực xúc) bắt đầu trong năm đó. */
export interface DensityYear {
  key: string;
  year: number;
  batches: DensityBatch[];
  records: DensityParameterResponse[];
}

/** Gom các lô thành danh sách theo NĂM (năm của ngày bắt đầu), năm mới nhất lên đầu. */
export function groupIntoYears(batches: DensityBatch[]): DensityYear[] {
  const map = new Map<string, DensityYear>();
  for (const b of batches) {
    const y = b.effectiveFrom.slice(0, 4);
    let item = map.get(y);
    if (!item) {
      item = { key: y, year: Number(y), batches: [], records: [] };
      map.set(y, item);
    }
    item.batches.push(b);
    item.records.push(...b.records);
  }
  return [...map.values()].sort((a, b) => b.year - a.year);
}

// 2026-12-04: "Thời gian" (MM/yyyy – MM/yyyy) tách thành Từ ngày / Đến ngày dạng dd/MM/yyyy
const COLS: ViewColumn[] = [
  { key: "from", label: "Từ ngày", align: "center" },
  { key: "to", label: "Đến ngày", align: "center" },
  // Khu vực xúc đã hiện ở dòng năm phía trên nên không lặp lại trong bảng chi tiết
  { key: "code", label: "Mã chủng loại hàng", strong: true },
  { key: "name", label: "Chủng loại hàng" },
  { key: "group", label: "Nhóm chủng loại hàng" },
  { key: "spnt", label: "Sản phẩm nghiệm thu" },
  { key: "ttl", label: "TTL CLH" },
  { key: "dry", label: "Tỷ trọng (không QA)", align: "right" },
  { key: "wet", label: "Tỷ trọng (QA)", align: "right" },
  { key: "note", label: "Ghi chú" },
];

interface Row {
  r: DensityParameterResponse;
  b: DensityBatch;
}

const textOf = (x: Row, k: string): string => {
  switch (k) {
    case "from":
      return fmtDMY(x.r.effectiveFrom);
    case "to":
      return fmtDMY(x.r.effectiveTo);
    case "code":
      return x.r.cargoTypeCode;
    case "name":
      return x.r.cargoTypeName;
    case "group":
      return x.r.cargoGroupName ?? "";
    case "spnt":
      return x.r.acceptanceProduct ?? "";
    case "ttl":
      return x.r.ttlClh ?? "";
    case "dry":
      return x.r.densityDry == null ? "" : String(x.r.densityDry);
    case "wet":
      return x.r.densityWet == null ? "" : String(x.r.densityWet);
    default:
      return x.r.note ?? "";
  }
};
const sortTextOf = (x: Row, k: string): string =>
  k === "from" ? isoDay(x.r.effectiveFrom) : k === "to" ? isoDay(x.r.effectiveTo) : textOf(x, k);

/**
 * Bảng tỷ trọng của một NĂM, hiện ngay dưới dòng năm khi bấm Xem (dropdown mở rộng, không cửa sổ): mọi bản ghi của năm
 * (mỗi dòng một mã hàng × khoảng thời gian), bảng gọn có lọc cột / hiển thị cột / chỉnh bảng. Chỉ XEM — sửa/sao chép/xóa ở danh sách ngoài.
 */
export function DensityYearTable({ year }: { year: DensityYear }) {
  // THỨ TỰ ĐÃ NHẬP (id tăng dần); các khoảng của cùng một mã đứng liền nhau (gộp vào một STT) theo lần xuất hiện đầu tiên — muốn sắp xếp thì bấm sắp xếp ở tiêu đề cột
  const rows = useMemo<Row[]>(() => {
    const bOf = new Map<number, DensityBatch>();
    year.batches.forEach((b) => b.records.forEach((r) => bOf.set(r.id, b)));
    return groupKeepOrder(byInputOrder(year.records), (r) => r.cargoTypeCode).map((r) => ({ r, b: bOf.get(r.id)! }));
  }, [year]);
  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={COLS}
        rows={rows}
        textOf={textOf}
        sortTextOf={sortTextOf}
        storageKey="view:density-year"
        groupBy={(x) => x.r.cargoTypeCode}
        groupKeys={["code", "name", "group", "spnt", "ttl"]}
        showCount={false}
      />
    </div>
  );
}
