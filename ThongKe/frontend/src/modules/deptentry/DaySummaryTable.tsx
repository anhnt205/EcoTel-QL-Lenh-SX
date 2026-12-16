import React from "react";
import type { DaySummary } from "./sheetLogic";
import { headerSegments } from "./entryLogic";

/**
 * Bảng tổng hợp ngày ở cuối biểu nhập Sản lượng Công trường Khoan (2026-12-16, chủ dự án gửi mẫu):
 * mỗi máy một dòng = cộng các ca, nhóm A/B/C… theo chủng loại, dòng TỔNG. Chỉ đọc — sửa số ở bảng ca phía trên.
 */
export const DaySummaryTable: React.FC<{ summary: DaySummary; caption?: string; open?: boolean; onToggle?: () => void }> = ({ summary, caption, open = true, onToggle }) => {
  const { cols, groups, total } = summary;
  const segs = headerSegments(cols);
  const bd = "border-r border-b border-gray-200 dark:border-gray-700";
  const fmt = (v: string | number | null | undefined) => (typeof v === "number" ? v.toLocaleString("vi-VN") : (v ?? ""));
  const title = caption ?? "Bảng tổng hợp ngày (cộng các ca)";
  return (
    <div className="flex min-h-0 flex-col gap-2">
      {/* gập / mở (2026-12-16, chủ dự án: bảng nhập phía trên phải chiếm phần lớn chiều cao để dán / soát nhiều dòng) */}
      <button
        type="button"
        onClick={onToggle}
        disabled={!onToggle}
        className="flex items-center gap-1.5 self-start text-xs font-bold text-blue-700 dark:text-blue-400 tracking-widest uppercase hover:underline disabled:no-underline"
        title={open ? "Gập bảng tổng hợp" : "Mở bảng tổng hợp"}
      >
        <span className="inline-block w-3 text-center">{open ? "▾" : "▸"}</span>
        {title}
        {!open && <span className="normal-case tracking-normal font-medium text-gray-500">— đang gập, bấm để mở</span>}
      </button>
      {open && (
      <div className="min-h-0 flex-1 overflow-auto border border-gray-200 dark:border-gray-700 rounded-lg">
        <table className="border-separate border-spacing-0 text-xs w-max min-w-full">
          <thead className="sticky top-0 z-10 bg-gray-100 dark:bg-gray-900 text-gray-800 dark:text-gray-100 font-bold">
            <tr>
              <th rowSpan={2} className={`${bd} px-2 py-1 w-10`}>STT</th>
              <th rowSpan={2} className={`${bd} px-2 py-1 min-w-[170px]`}>Số máy</th>
              {segs.map((sg) =>
                sg.group ? (
                  <th key={`g${sg.start}`} colSpan={sg.cols.length} className={`${bd} px-2 py-1 text-center`}>{sg.group}</th>
                ) : (
                  sg.cols.map((c) => (
                    <th key={c.key} rowSpan={2} className={`${bd} px-2 py-1 text-center ${c.key === "note" ? "min-w-[240px]" : "min-w-[80px]"}`}>{c.label}</th>
                  ))
                ),
              )}
            </tr>
            <tr>
              {segs.filter((sg) => sg.group).flatMap((sg) => sg.cols.map((c) => <th key={c.key} className={`${bd} px-2 py-1 text-center min-w-[72px]`}>{c.short ?? c.label}</th>))}
            </tr>
          </thead>
          <tbody>
            {groups.map((g) => (
              <React.Fragment key={g.title}>
                <tr className="bg-amber-50 dark:bg-gray-900 font-bold">
                  <td colSpan={cols.length + 2} className={`${bd} px-2 py-1.5`}>{g.title}</td>
                </tr>
                {g.lines.map((l, li) => (
                  <tr key={l.machine} className={l.entered ? "" : "text-gray-400"}>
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
            <tr className="bg-gray-100 dark:bg-gray-900 font-bold">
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
