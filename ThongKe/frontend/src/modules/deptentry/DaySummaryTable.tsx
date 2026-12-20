import React from "react";
import { Download } from "lucide-react";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import type { DaySummary } from "./sheetLogic";
import { headerSegments } from "./entryLogic";
import { FormHeading } from "@/components/common/PaperHeading";
import type { HeadingInfo } from "@/lib/paperHeading";

/**
 * Bảng tổng hợp ngày ở cuối biểu nhập Sản lượng Công trường Khoan (2026-12-16, chủ dự án gửi mẫu):
 * mỗi máy một dòng = cộng các ca, nhóm A/B/C… theo chủng loại, dòng TỔNG. Chỉ đọc — sửa số ở bảng ca phía trên.
 */
export const DaySummaryTable: React.FC<{ summary: DaySummary; caption?: string; open?: boolean; onToggle?: () => void; /** tên file Excel — có thì hiện nút Tải xuống (2026-12-19: mọi bảng Sản lượng tải xuống được) */ exportName?: string; /** đầu biểu chuẩn khi xem như tờ báo cáo (mục Báo cáo, 2026-12-20) — cả màn hình và file Excel */ heading?: HeadingInfo }> = ({ summary, caption, open = true, onToggle, exportName, heading }) => {
  const { cols, groups, total } = summary;
  const segs = headerSegments(cols);
  const bd = "border-r border-b border-gray-100 dark:border-gray-800/60";
  const bh = "border-r border-blue-400/60"; // viền ô tiêu đề xanh (như bảng Sản lượng Khai thác)
  const fmt = (v: string | number | null | undefined) => (typeof v === "number" ? v.toLocaleString("vi-VN") : (v ?? ""));
  const title = caption ?? "Bảng tổng hợp ngày (cộng các ca)";
  const exportExcel = () => {
    const num = (v: string | number | null | undefined) => (v === null || v === undefined ? "" : v);
    const rows: (string | number)[][] = [];
    for (const g of groups) {
      rows.push(["", g.title, ...cols.map(() => "")]);
      g.lines.forEach((l, i) => rows.push([i + 1, l.machine, ...cols.map((c) => num(l.values[c.key]))]));
    }
    rows.push(["", "TỔNG", ...cols.map((c) => (c.numeric ? num(total[c.key]) : ""))]);
    return downloadPlainWorkbook(exportName!, [
      {
        name: "Tổng hợp",
        headers: ["STT", "Số máy", ...cols.map((c) => (c.group ? `${c.group} - ${c.short ?? c.label}` : c.label))],
        rows,
        widths: [6, 24, ...cols.map((c) => (c.key === "note" ? 36 : 14))],
        freezeCols: 2,
        heading,
      },
    ]);
  };
  return (
    <div className="flex min-h-0 flex-col gap-2">
      <div className="flex flex-wrap items-center justify-between gap-2">
      {/* gập / mở (2026-12-16, chủ dự án: bảng nhập phía trên phải chiếm phần lớn chiều cao để dán / soát nhiều dòng) */}
      <button
        type="button"
        onClick={onToggle}
        disabled={!onToggle}
        className="flex items-center gap-1.5 self-start text-sm font-bold uppercase text-gray-900 hover:underline disabled:no-underline dark:text-gray-100"
        title={open ? "Gập bảng tổng hợp" : "Mở bảng tổng hợp"}
      >
        <span className="inline-block w-3 text-center">{open ? "▾" : "▸"}</span>
        {title}
        {!open && <span className="normal-case tracking-normal font-medium text-gray-500">— đang gập, bấm để mở</span>}
      </button>
        {exportName && (
          <button
            type="button"
            onClick={() => void exportExcel()}
            className="inline-flex h-7 items-center gap-1 rounded-md border border-blue-200 bg-white px-2 text-xs font-medium text-blue-700 hover:bg-blue-50 dark:bg-gray-900"
          >
            <Download className="h-3.5 w-3.5" />
            Tải xuống (Excel)
          </button>
        )}
      </div>
      {open && heading && <div className="bg-white px-4 pt-4"><FormHeading {...heading} /></div>}
      {open && (
      <div className="min-h-0 flex-1 overflow-auto border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
        <table className="border-separate border-spacing-0 text-xs w-max min-w-full">
          <thead className="sticky top-0 z-10 bg-blue-500 text-sm font-bold text-white">
            <tr>
              <th rowSpan={2} className={`${bh} px-2 py-2 w-10`}>STT</th>
              <th rowSpan={2} className={`${bh} px-2 py-2 min-w-[170px]`}>Số máy</th>
              {segs.map((sg) =>
                sg.group ? (
                  <th key={`g${sg.start}`} colSpan={sg.cols.length} className={`${bh} px-2 py-2 text-center`}>{sg.group}</th>
                ) : (
                  sg.cols.map((c) => (
                    <th key={c.key} rowSpan={2} className={`${bh} px-2 py-2 text-center ${c.key === "note" ? "min-w-[240px]" : "min-w-[80px]"}`}>{c.label}</th>
                  ))
                ),
              )}
            </tr>
            <tr>
              {segs.filter((sg) => sg.group).flatMap((sg) => sg.cols.map((c) => <th key={c.key} className={`${bh} px-2 py-2 text-center min-w-[72px]`}>{c.short ?? c.label}</th>))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <React.Fragment key={g.title}>
                <tr className="bg-blue-50 font-bold text-gray-900 dark:bg-blue-950/40 dark:text-gray-100">
                  <td colSpan={cols.length + 2} className={`${bd} px-2 py-1.5`}>{g.title}</td>
                </tr>
                {g.lines.map((l, li) => (
                  <tr key={l.machine} className={`${li % 2 ? "bg-slate-50/40 dark:bg-gray-900/50" : "bg-white dark:bg-gray-900"} ${l.entered ? "" : "text-gray-400"}`}>
                    <td className={`${bd} px-2 py-1 text-center`}>{li + 1}</td>
                    <td className={`${bd} px-2 py-1 whitespace-nowrap`}>{l.machine}</td>
                    {cols.map((c) => (
                      <td key={c.key} className={`${bd} px-2 py-1 ${c.numeric ? "text-right tabular-nums" : ""}`}>{fmt(l.values[c.key])}</td>
                    ))}
                  </tr>
                ))}
              </React.Fragment>
            ))}
          </tbody>
          <tfoot className="sticky bottom-0">
            <tr className="border-t-2 border-blue-200 bg-blue-50 font-bold text-gray-900 dark:border-blue-800 dark:bg-blue-950/50 dark:text-gray-100">
              <td className={`${bd} px-2 py-1.5`} />
              <td className={`${bd} px-2 py-1.5`}>TỔNG</td>
              {cols.map((c) => (
                <td key={c.key} className={`${bd} px-2 py-1.5 text-right tabular-nums`}>{c.numeric ? fmt(total[c.key]) : ""}</td>
              ))}
            </tr>
          </tfoot>
        </table>
      </div>
      )}
    </div>
  );
};
