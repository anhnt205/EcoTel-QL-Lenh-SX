import type { ProductionReportRow } from "./productionService";

/**
 * Hai tab của bảng Sản lượng thống kê (2026-12-22, chủ dự án: "tách thành 2 tab: Sản lượng thống kê (Trước trừ đá), Sản lượng thống
 * kê (Sau trừ đá)"; "trước trừ đá là than vẫn gồm đá, chưa có daxit").
 *  - "after"  = bảng như trước nay: than đã trừ đá, đá hiện riêng ở dòng DaXit.NK.
 *  - "before" = than VẪN GỒM ĐÁ: Tổng KLVC (tấn) / Tổng Tkm lấy số chưa trừ đá (máy chủ dựng sẵn), cột Đá thải trống, bỏ dòng DaXit.NK.
 */
export type RockView = "before" | "after";

export const ROCK_VIEW_TABS: { key: RockView; label: string }[] = [
  { key: "before", label: "Sản lượng thống kê (Trước trừ đá)" },
  { key: "after", label: "Sản lượng thống kê (Sau trừ đá)" },
];

export function rowsForRockView(rows: ProductionReportRow[], view: RockView): ProductionReportRow[] {
  if (view === "after") return rows;
  return rows
    .filter((r) => !r.daXitRow)
    .map((r) => ({
      ...r,
      totalTon: r.totalTonBeforeRock ?? r.totalTon,
      totalTkm: r.totalTkmBeforeRock ?? r.totalTkm,
      wasteRockTon: null,
      wasteRockM3: null,
      m3CoalConverted: r.m3CoalConvertedBeforeRock ?? r.m3CoalConverted,
      m3Excess: r.m3ExcessBeforeRock ?? r.m3Excess,
    }));
}
