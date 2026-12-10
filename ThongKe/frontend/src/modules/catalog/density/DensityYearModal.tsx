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
  // 2026-12-10 (chủ dự án: "tách trong bảng ấy thành 2 group dọc" — nhìn bảng không biết dòng nào của Cao Sơn, dòng nào của Khe Chàm):
  // mỗi KHU VỰC XÚC một nhóm riêng xếp dọc, có tiêu đề tên khu vực + số dòng; trong nhóm vẫn là bảng cũ.
  const sections = useMemo(() => {
    const bOf = new Map<number, DensityBatch>();
    year.batches.forEach((b) => b.records.forEach((r) => bOf.set(r.id, b)));
    const byArea = new Map<string, { name: string; records: DensityParameterResponse[] }>();
    for (const r of year.records) {
      const k = String(r.excavationAreaId ?? "null");
      let g = byArea.get(k);
      if (!g) byArea.set(k, (g = { name: r.excavationAreaName || "Tất cả khu vực", records: [] }));
      g.records.push(r);
    }
    return [...byArea.entries()]
      .sort((a, b) => a[1].name.localeCompare(b[1].name, "vi"))
      .map(([key, g]) => ({
        key,
        name: g.name,
        // THỨ TỰ ĐÃ NHẬP (id tăng dần); các khoảng của cùng một mã đứng liền nhau (gộp vào một STT)
        rows: groupKeepOrder(byInputOrder(g.records), (r) => r.cargoTypeCode).map((r) => ({ r, b: bOf.get(r.id)! }) as Row),
      }));
  }, [year]);
  return (
    <div className="tkc-modal-overlay vg-inline">
      {/* khối bọc đủ bề rộng, không co theo bảng (lớp ngoài căn giữa nên bảng rộng hơn khung sẽ tràn ra hai bên) */}
      <div style={{ display: "flex", flexDirection: "column", gap: 14, width: "100%", minWidth: 0 }}>
      {sections.map((sec) => (
        <section key={sec.key} aria-label={`Khu vực xúc ${sec.name}`} style={{ width: "100%", minWidth: 0 }}>
          <div
            style={{ display: "flex", alignItems: "center", gap: 8, padding: "6px 10px", marginBottom: 6, borderLeft: "4px solid #2a78d6", background: "rgba(42,120,214,0.08)", borderRadius: 6, fontWeight: 700 }}
          >
            <span>Khu vực xúc: {sec.name}</span>
            <span style={{ fontWeight: 400, opacity: 0.7, fontSize: 12 }}>· {sec.rows.length} dòng</span>
          </div>
          <ViewGrid
            columns={COLS}
            rows={sec.rows}
            textOf={textOf}
            sortTextOf={sortTextOf}
            storageKey="view:density-year"
            groupBy={(x) => x.r.cargoTypeCode}
            groupKeys={["code", "name", "group", "spnt", "ttl"]}
            showCount={false}
          />
        </section>
      ))}
      </div>
    </div>
  );
}
