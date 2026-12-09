import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FilterX } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";
import { boundedRange, currentMonthRange } from "@/lib/utils";
import { useLiveQueryInvalidation } from "@/hooks/useLiveQueryInvalidation";
import type { EntryConfig } from "./entryConfigs";
import { fetchSummary } from "./deptEntryService";
import { buildProductionPivot, formatTon } from "./entryLogic";

/**
 * Tab "Sản lượng" của Nhập liệu phân xưởng (Sàng tuyển tiêu thụ) — 2026-12-10, theo PivotTable chủ dự án gửi: lọc theo ĐVQL máy
 * (QLTBi_MX), Số xe, Ngày; bảng gom Máy xúc → Ca → Loại hàng → Vị trí xuất → Vị trí nhập, cột Tổng tấn (QA), có dòng tổng theo Ca
 * (chữ đỏ), theo Máy xúc (nền vàng) và Tổng cộng. Gom Ở MÁY CHỦ (POST /dept-entries/{slug}/summary, tối đa 93 ngày) — không tải từng dòng nhập.
 */
function MultiFilter({ label, items, value, onChange, placeholder }: { label: string; items: string[]; value: string[]; onChange: (v: string[]) => void; placeholder: string }) {
  const anchor = useComboboxAnchor();
  return (
    <div className="flex flex-col gap-1 min-w-[170px] max-w-[300px]">
      <span className="font-medium text-gray-600 dark:text-gray-400">{label}</span>
      <Combobox items={items} multiple value={value} onValueChange={onChange}>
        <ComboboxChips ref={anchor} className="min-h-9 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800 text-xs py-1">
          <ComboboxValue placeholder="(Tất cả)">
            {value.map((item) => (
              <ComboboxChip key={item} className="text-xs py-0.5">
                {item}
              </ComboboxChip>
            ))}
          </ComboboxValue>
          <ComboboxChipsInput placeholder={value.length === 0 ? placeholder : ""} className="text-xs" />
        </ComboboxChips>
        <ComboboxContent anchor={anchor} sideOffset={4} align="start">
          <ComboboxEmpty className="text-xs py-2 text-gray-400">Không có giá trị</ComboboxEmpty>
          <ComboboxList>
            {(item: string) => (
              <ComboboxItem key={item} value={item} className="text-xs">
                {item}
              </ComboboxItem>
            )}
          </ComboboxList>
        </ComboboxContent>
      </Combobox>
    </div>
  );
}

export const DeptProductionView: React.FC<{ config: EntryConfig }> = ({ config }) => {
  const [fromDate, setFromDate] = useState(() => currentMonthRange().from);
  const [toDate, setToDate] = useState(() => currentMonthRange().to);
  const range = useMemo(() => boundedRange(fromDate, toDate), [fromDate, toDate]);
  const [depts, setDepts] = useState<string[]>([]);
  const [vehicles, setVehicles] = useState<string[]>([]);
  const badRange = range.from > range.to;

  const q = useQuery({
    queryKey: ["deptEntries", config.slug, "summary", range.from, range.to, depts, vehicles],
    queryFn: () => fetchSummary(config.slug, { fromDate: range.from, toDate: range.to, excavatorDepts: depts, vehicleNos: vehicles }),
    enabled: !badRange,
    staleTime: 30_000,
  });
  useLiveQueryInvalidation([["deptEntries"]]);
  const pivot = useMemo(() => buildProductionPivot(q.data?.lines ?? []), [q.data]);
  const errorText = (q.error as { response?: { data?: { message?: string } } } | null)?.response?.data?.message;
  const th = "border border-gray-300 dark:border-gray-700 bg-gray-100 dark:bg-gray-800 px-2 py-1.5 text-left text-xs font-bold uppercase text-gray-700 dark:text-gray-200";
  const td = "border border-gray-200 dark:border-gray-700 px-2 py-1 text-xs";

  return (
    <div className="space-y-4">
      <div className="bg-white dark:bg-gray-900 p-4 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <MultiFilter label="ĐVQL máy" items={q.data?.excavatorDeptOptions ?? []} value={depts} onChange={setDepts} placeholder="Chọn ĐVQL máy…" />
          <MultiFilter label="Số xe" items={q.data?.vehicleNoOptions ?? []} value={vehicles} onChange={setVehicles} placeholder="Chọn số xe…" />
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Từ ngày</span>
            <DatePickerString value={fromDate} onChange={setFromDate} className="w-36" />
          </div>
          <div className="flex flex-col gap-1">
            <span className="font-medium text-gray-600 dark:text-gray-400">Đến ngày</span>
            <DatePickerString value={toDate} onChange={setToDate} className="w-36" />
          </div>
          <button
            type="button"
            onClick={() => {
              setDepts([]);
              setVehicles([]);
              setFromDate(currentMonthRange().from);
              setToDate(currentMonthRange().to);
            }}
            className="inline-flex h-9 items-center gap-1 rounded-md border border-gray-200 dark:border-gray-700 px-3 text-xs font-medium text-gray-700 hover:bg-gray-50 dark:text-gray-200 dark:hover:bg-gray-800"
          >
            <FilterX className="h-3.5 w-3.5" /> Làm mới bộ lọc
          </button>
        </div>
      </div>

      {badRange && <div className="rounded-md bg-amber-50 p-3 text-xs text-amber-800">Từ ngày phải trước hoặc bằng Đến ngày.</div>}
      {q.isError && <div className="rounded-md bg-red-50 p-3 text-xs text-red-700">{errorText ?? "Không tải được sản lượng."}</div>}

      <div className="overflow-auto rounded-xl border border-gray-200 bg-white shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <table className="w-full border-collapse">
          <thead className="sticky top-0 z-10">
            <tr>
              <th className={th}>Máy xúc</th>
              <th className={th}>Ca</th>
              <th className={th}>Loại hàng</th>
              <th className={th}>Vị trí xuất</th>
              <th className={th}>Vị trí nhập</th>
              <th className={`${th} text-right`}>Tổng tấn (QA)</th>
            </tr>
          </thead>
          <tbody>
            {pivot.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-3 py-8 text-center text-xs text-gray-500">
                  {q.isLoading ? "Đang tải…" : "Không có số liệu trong khoảng ngày và bộ lọc đã chọn."}
                </td>
              </tr>
            ) : (
              pivot.map((r, i) => {
                const rowCls =
                  r.kind === "grand"
                    ? "bg-blue-50 font-bold text-blue-900 dark:bg-blue-950/40 dark:text-blue-200"
                    : r.kind === "excavator"
                      ? "bg-yellow-300/80 font-bold text-gray-900"
                      : r.kind === "shift"
                        ? "font-semibold text-red-600"
                        : "";
                return (
                  <tr key={i} className={rowCls}>
                    <td className={`${td} font-semibold`}>{r.excavatorLabel}</td>
                    <td className={td}>{r.shiftLabel}</td>
                    <td className={td}>{r.cargoType}</td>
                    <td className={td}>{r.fromPoint}</td>
                    <td className={td}>{r.toPoint}</td>
                    <td className={`${td} text-right tabular-nums`}>{formatTon(r.ton)}</td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};
