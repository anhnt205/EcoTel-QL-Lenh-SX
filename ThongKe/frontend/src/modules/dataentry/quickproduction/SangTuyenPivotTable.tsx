import { useMemo } from "react";
import { Download } from "lucide-react";
import { downloadPlainWorkbook, type NoteSheet } from "@/lib/excelBook";
import { FormHeading } from "@/components/common/PaperHeading";
import type { HeadingInfo } from "@/lib/paperHeading";
import { cn } from "@/lib/utils";
import { BLANK, MEASURES, formatMeasure, type MeasureKey, type QuickProductionRow } from "./quickProduction";
import { buildSangTuyenPivot, flatSangTuyenRows, type StPivotRow } from "./sangTuyenPivot";

const TH = "border-r border-blue-400/60 bg-blue-500 px-2 py-2 text-center text-sm font-bold leading-tight text-white";
const TD = "border-b border-r border-gray-100 px-2 py-2 text-center align-middle text-xs dark:border-gray-800/60";

/** 2026-12-19 (chủ dự án: "trống thì để trắng"): ô không có giá trị / bằng 0 để TRẮNG — không hiện "(Trống)" hay "-". */
const blank = (s: string) => (s === BLANK ? "" : s);
const num = (v: number, scale: number) => (v ? formatMeasure(v, scale) : "");

/**
 * Bảng Sản lượng Sàng tuyển tiêu thụ dạng PivotTable (ảnh mẫu của chủ dự án 2026-12-19): xem `sangTuyenPivot.ts`.
 * Bấm một số / dòng Tổng / Tổng cộng → `onDrill` mở danh sách chuyến cấu thành (khung xem nhanh bên phải của trang).
 */
export default function SangTuyenPivotTable({
  rows,
  emptyText,
  fileName,
  filterSheet,
  activeKeys,
  onDrill,
  measures,
  heading,
}: {
  rows: QuickProductionRow[];
  /** đầu biểu chuẩn khi xem như tờ báo cáo (mục Báo cáo 1.6, 2026-12-20) */
  heading?: HeadingInfo;
  /** cột số đang hiện ("Hiển thị số liệu theo") */
  measures: MeasureKey[];
  emptyText: string;
  fileName: string;
  filterSheet: NoteSheet;
  /** các khoá lá đang xem chi tiết (tô nền dòng tương ứng) */
  activeKeys: string[] | null | undefined;
  onDrill: (keys: string[] | null, title: string) => void;
}) {
  const { lines } = useMemo(() => buildSangTuyenPivot(rows, measures), [rows, measures]);
  const active = useMemo(() => new Set(activeKeys ?? []), [activeKeys]);

  const exportExcel = () =>
    downloadPlainWorkbook(fileName, [
      {
        name: "Sản lượng",
        headers: ["Máy xúc", "Ca", "Chủng loại hàng", "Vị trí xuất", "Vị trí nhập", ...measures.map((m) => MEASURES[m].label)],
        rows: flatSangTuyenRows(lines).map((r) => r.map((v) => (typeof v === "string" ? blank(v) : v))),
        widths: [14, 12, 28, 22, 22, ...measures.map(() => 16)],
        heading,
      },
      filterSheet,
    ]);

  if (!lines.length) {
    return <div className="rounded-md border border-dashed border-gray-300 py-10 text-center text-sm text-gray-500 dark:border-gray-700">{emptyText}</div>;
  }

  const isActive = (r: StPivotRow) => r.keys != null && r.keys.some((k) => active.has(k)) && (r.kind === "leaf" || r.keys.every((k) => active.has(k)));
  const open = (r: StPivotRow) => {
    const title = r.kind === "total" ? "Tất cả các chuyến" : r.kind === "sub" ? `${r.flat[0]} · Ca ${r.flat[1]}` : r.flat.join(" · ");
    onDrill(r.keys, title);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold text-gray-500">Bấm một số để xem các chuyến cấu thành</span>
        <button
          type="button"
          onClick={() => void exportExcel()}
          className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
        >
          <Download className="h-3.5 w-3.5" />
          Tải xuống (Excel)
        </button>
      </div>
      {heading && <div className="bg-white px-4 pt-4"><FormHeading {...heading} /></div>}
      <div className="max-h-[70vh] overflow-auto border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <table className="w-full border-collapse text-xs">
          <thead className="sticky top-0 z-10 border-b border-blue-600 bg-blue-500">
            <tr>
              <th className={TH}>Máy xúc</th>
              <th className={TH}>Ca</th>
              <th className={TH}>Chủng loại hàng</th>
              <th className={TH}>Vị trí xuất</th>
              <th className={TH}>Vị trí nhập</th>
              {measures.map((m) => (
                <th key={m} className={TH}>
                  {MEASURES[m].label}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {lines.map((r, i) => {
              const hl = isActive(r) ? "bg-blue-50 dark:bg-blue-950/40" : "";
              const red = r.kind !== "leaf" ? "font-semibold text-red-600" : "";
              const cell = (c: { text: string; span: number } | undefined, extra = "") =>
                c ? (
                  <td rowSpan={c.span} className={cn(TD, "bg-white dark:bg-gray-900", extra)}>
                    {blank(c.text)}
                  </td>
                ) : null;
              return (
                <tr key={i} onClick={() => open(r)} className={cn("cursor-pointer hover:bg-blue-50/60 dark:hover:bg-blue-950/30", hl)}>
                  {r.kind === "total" ? (
                    <td colSpan={5} className={cn(TD, red, "border-t-2 border-t-blue-200 bg-blue-50 text-right dark:bg-blue-950/50")}>
                      {r.label}
                    </td>
                  ) : r.kind === "sub" ? (
                    <td colSpan={4} className={cn(TD, red, "bg-blue-50 text-left dark:bg-blue-950/50")}>
                      {r.label}
                    </td>
                  ) : (
                    <>
                      {cell(r.excavator, "font-bold text-gray-900 dark:text-gray-100")}
                      {cell(r.shift)}
                      {cell(r.cargo)}
                      {cell(r.from)}
                      <td className={TD}>{blank(r.to)}</td>
                    </>
                  )}
                  {measures.map((m, k) => (
                    <td key={m} className={cn(TD, "text-right tabular-nums", red, r.kind === "total" && "border-t-2 border-t-blue-200", r.kind !== "leaf" && "bg-blue-50 dark:bg-blue-950/50")}>
                      {num(r.values[k], MEASURES[m].scale)}
                    </td>
                  ))}
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
