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
// 2026-12-10 (chủ dự án: "chỉ cần để 2 cột to Cao Sơn, Khe Chàm, mỗi nhóm gồm 2 cột Tỷ trọng", "biểu diễn trong 1 bảng luôn"):
// MỘT bảng, mỗi dòng = (mã hàng × khoảng thời gian); mỗi KHU VỰC XÚC là một nhóm cột lớn gồm 2 cột Tỷ trọng (không QA) / (QA).
const FIXED_COLS: ViewColumn[] = [
  { key: "from", label: "Từ ngày", align: "center" },
  { key: "to", label: "Đến ngày", align: "center" },
  { key: "code", label: "Mã chủng loại hàng", strong: true },
  { key: "name", label: "Chủng loại hàng" },
  { key: "group", label: "Nhóm chủng loại hàng" },
  { key: "spnt", label: "Sản phẩm nghiệm thu" },
  { key: "ttl", label: "TTL CLH" },
];
const NOTE_COL: ViewColumn = { key: "note", label: "Ghi chú" };

interface Area {
  key: string;
  name: string;
}

/** Một dòng = một mã hàng trong một khoảng thời gian; `cells` = bản ghi tỷ trọng của từng khu vực xúc (khu vực không có thì trống). */
interface Row {
  base: DensityParameterResponse;
  cells: Map<string, DensityParameterResponse>;
}

const areaKeyOf = (r: DensityParameterResponse) => String(r.excavationAreaId ?? "null");

const textOf = (x: Row, k: string): string => {
  const num = (v: number | null | undefined) => (v == null ? "" : String(v));
  if (k.startsWith("dry|")) return num(x.cells.get(k.slice(4))?.densityDry);
  if (k.startsWith("wet|")) return num(x.cells.get(k.slice(4))?.densityWet);
  const r = x.base;
  switch (k) {
    case "from":
      return fmtDMY(r.effectiveFrom);
    case "to":
      return fmtDMY(r.effectiveTo);
    case "code":
      return r.cargoTypeCode;
    case "name":
      return r.cargoTypeName;
    case "group":
      return r.cargoGroupName ?? "";
    case "spnt":
      return r.acceptanceProduct ?? "";
    case "ttl":
      return r.ttlClh ?? "";
    default: // Ghi chú: ghi chú của từng khu vực, kèm tên khu vực khi có nhiều
      return [...x.cells.values()].filter((c) => c.note).map((c) => (x.cells.size > 1 ? `${c.excavationAreaName}: ${c.note}` : c.note)).join("; ");
  }
};
const sortTextOf = (x: Row, k: string): string =>
  k === "from" ? isoDay(x.base.effectiveFrom) : k === "to" ? isoDay(x.base.effectiveTo) : textOf(x, k);

/**
 * Bảng tỷ trọng của một NĂM, hiện ngay dưới dòng năm khi bấm Xem (dropdown mở rộng, không cửa sổ). Chỉ XEM — sửa/sao chép/xóa
 * ở danh sách ngoài. MỘT bảng, mỗi khu vực xúc một nhóm cột "Tỷ trọng (không QA) | Tỷ trọng (QA)".
 */
export function DensityYearTable({ year }: { year: DensityYear }) {
  const { rows, areas } = useMemo(() => {
    const areaMap = new Map<string, Area>();
    const byKey = new Map<string, Row>();
    const list: Row[] = [];
    // THỨ TỰ ĐÃ NHẬP (id tăng dần); các khoảng của cùng một mã đứng liền nhau (gộp vào một STT)
    for (const r of byInputOrder(year.records)) {
      const ak = areaKeyOf(r);
      if (!areaMap.has(ak)) areaMap.set(ak, { key: ak, name: r.excavationAreaName || "Tất cả khu vực" });
      const k = `${r.cargoTypeCode}|${r.effectiveFrom}|${r.effectiveTo}`;
      let row = byKey.get(k);
      if (!row) byKey.set(k, (row = { base: r, cells: new Map() })), list.push(row);
      row.cells.set(ak, r);
    }
    return {
      rows: groupKeepOrder(list, (x) => x.base.cargoTypeCode),
      areas: [...areaMap.values()].sort((a, b) => a.name.localeCompare(b.name, "vi")),
    };
  }, [year]);

  const { columns, columnGroups } = useMemo(() => {
    const cols: ViewColumn[] = [...FIXED_COLS];
    const groups: { label: string; keys: string[]; tone: 1 | 2 | 3 }[] = [];
    areas.forEach((a, i) => {
      const keys = [`dry|${a.key}`, `wet|${a.key}`];
      cols.push({ key: keys[0], label: "Tỷ trọng (không QA)", align: "right" }, { key: keys[1], label: "Tỷ trọng (QA)", align: "right" });
      groups.push({ label: a.name, keys, tone: i % 2 === 0 ? 1 : 2 });
    });
    cols.push(NOTE_COL);
    return { columns: cols, columnGroups: groups };
  }, [areas]);

  return (
    <div className="tkc-modal-overlay vg-inline">
      <ViewGrid
        columns={columns}
        rows={rows}
        textOf={textOf}
        sortTextOf={sortTextOf}
        storageKey="view:density-year-pivot"
        groupBy={(x) => x.base.cargoTypeCode}
        groupKeys={["code", "name", "group", "spnt", "ttl"]}
        columnGroups={columnGroups}
        showCount={false}
      />
    </div>
  );
}
