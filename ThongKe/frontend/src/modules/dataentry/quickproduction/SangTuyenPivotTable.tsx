import { useMemo } from "react";
import { Download } from "lucide-react";
import { downloadPlainWorkbook, type NoteSheet } from "@/lib/excelBook";
import { cn } from "@/lib/utils";
import { MEASURES, formatMeasure, type QuickProductionRow } from "./quickProduction";
import { buildSangTuyenPivot, flatSangTuyenRows, type StPivotRow } from "./sangTuyenPivot";

const SCALE = MEASURES.tonQa.scale;
const TH = "border border-gray-300 bg-[#dde8f6] px-2 py-1.5 text-left text-xs font-bold text-gray-800 dark:border-gray-700 dark:bg-gray-800 dark:text-gray-100";
const TD = "border border-gray-300 px-2 py-1 align-top text-[13px] dark:border-gray-700";

/**
 * Bảng Sản lượng Sàng tuyển tiêu thụ dạng PivotTable (ảnh mẫu của chủ dự án 2026-12-19): xem `sangTuyenPivot.ts`.
 * Bấm một số / dòng Total / Tổng cộng → `onDrill` mở danh sách chuyến cấu thành (khung xem nhanh bên phải của trang).
 */
export default function SangTuyenPivotTable({
  rows,
  emptyText,
  fileName,
  filterSheet,
  activeKeys,
  onDrill,
}: {
  rows: QuickProductionRow[];
  emptyText: string;
  fileName: string;
  filterSheet: NoteSheet;
  /** các khoá lá đang xem chi tiết (tô nền dòng tương ứng) */
  activeKeys: string[] | null | undefined;
  onDrill: (keys: string[] | null, title: string) => void;
}) {
  const { lines } = useMemo(() => buildSangTuyenPivot(rows), [rows]);
  const active = useMemo(() => new Set(activeKeys ?? []), [activeKeys]);

  const exportExcel = () =>
    downloadPlainWorkbook(fileName, [
      {
        name: "Sản lượng",
        headers: ["Máy xúc", "Ca", "Loại than", "Vị trí xuất", "Vị trí nhập", MEASURES.tonQa.label],
        rows: flatSangTuyenRows(lines),
        widths: [14, 12, 28, 22, 22, 16],
      },
      filterSheet,
    ]);

  if (!lines.length) {
    return <div className="rounded-md border border-dashed border-gray-300 py-10 text-center text-sm text-gray-500 dark:border-gray-700">{emptyText}</div>;
  }

  const isActive = (r: StPivotRow) => r.kind !== "band" && r.keys != null && r.keys.some((k) => active.has(k)) && (r.kind === "leaf" || r.keys.every((k) => active.has(k)));
  const open = (r: StPivotRow) => {
    if (r.kind === "band") return;
    const title = r.kind === "total" ? "Tất cả các chuyến" : r.kind === "sub" ? `${r.flat[0]} · Ca ${r.flat[1]}` : r.flat.join(" · ");
    onDrill(r.keys, title);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-gray-500">Bấm một số để xem các chuyến cấu thành</span>
        <button
          type="button"
          onClick={() => void exportExcel()}
          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-300 px-3 text-xs font-bold text-blue-700 hover:bg-blue-50 dark:border-gray-700"
        >
          <Download className="h-3.5 w-3.5" />
          Tải xuống (Excel)
        </button>
      </div>
      <div className="max-h-[70vh] overflow-auto rounded-md border border-gray-300 dark:border-gray-700">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className={TH}>MÁY XÚC</th>
              <th className={TH}>Ca</th>
              <th className={TH}>LOẠI THAN</th>
              <th className={TH}>Vị trí xuất</th>
              <th className={TH}>Vị trí nhập</th>
              <th className={cn(TH, "text-right")}>{MEASURES.tonQa.label}</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((r, i) => {
              if (r.kind === "band") {
                return (
                  <tr key={`b${i}`} aria-hidden>
                    <td colSpan={6} className="h-3 bg-yellow-300 p-0 dark:bg-yellow-500/70" />
                  </tr>
                );
              }
              const hl = isActive(r) ? "bg-blue-50 dark:bg-blue-950/40" : "";
              const red = r.kind !== "leaf" ? "font-semibold text-red-600" : "";
              const cell = (c: { text: string; span: number } | undefined, extra = "") =>
                c ? (
                  <td rowSpan={c.span} className={cn(TD, "bg-white dark:bg-gray-900", extra)}>
                    {c.text}
                  </td>
                ) : null;
              return (
                <tr key={i} onClick={() => open(r)} className={cn("cursor-pointer hover:bg-blue-50/60 dark:hover:bg-blue-950/30", hl)}>
                  {r.kind === "total" ? (
                    <td colSpan={5} className={cn(TD, red, "text-right")}>
                      {r.label}
                    </td>
                  ) : r.kind === "sub" ? (
                    <td colSpan={4} className={cn(TD, red)}>
                      {r.label}
                    </td>
                  ) : (
                    <>
                      {cell(r.excavator, "font-bold")}
                      {cell(r.shift, "text-center")}
                      {cell(r.cargo)}
                      {cell(r.from)}
                      <td className={TD}>{r.to}</td>
                    </>
                  )}
                  <td className={cn(TD, "text-right tabular-nums", red)}>{formatMeasure(r.value, SCALE)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
