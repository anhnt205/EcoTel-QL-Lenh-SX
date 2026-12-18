import React, { useMemo, useState } from "react";
import { useQueries } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { variantConfigOf, variantFilter, type EntryConfig } from "./entryConfigs";
import { entriesBetween } from "./deptEntryService";
import { entryToRow } from "./entryLogic";
import { daySummary } from "./sheetLogic";
import { DaySummaryTable } from "./DaySummaryTable";

/**
 * Tab "Sản lượng" của Nhập liệu Công trường Khoan (2026-12-18, chủ dự án: "bảng tổng hợp … cũng cho vào tab Sản lượng ở Theo dõi sản lượng
 * máy khoan" và "thêm 1 bảng tổng hợp ở tab Sản lượng của Chi tiết báo cáo năng suất sử dụng máy khoan"): với MỖI loại nhập (tab) một
 * BẢNG TỔNG HỢP như bảng cuối biểu nhập — mỗi máy một dòng = cộng các ca các ngày trong khoảng, nhóm A/B/C theo chủng loại, dòng TỔNG.
 */
const pad2 = (n: number) => String(n).padStart(2, "0");

export const SheetProductionView: React.FC<{ config: EntryConfig }> = ({ config }) => {
  const now = new Date();
  const [ym, setYm] = useState(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}`);
  const [year, month] = ym.split("-").map(Number);
  const days = new Date(year || now.getFullYear(), month || 1, 0).getDate();
  const configs = useMemo(() => (config.variants?.length ? config.variants.map((v) => variantConfigOf(config, v.label)) : [config]), [config]);

  const results = useQueries({
    queries: configs.map((c) => ({
      queryKey: ["deptEntries", c.slug, c.variantLabel ?? "", "production", ym],
      enabled: !!year && !!month,
      queryFn: () => entriesBetween(c.slug, `${ym}-01`, `${ym}-${pad2(days)}`, variantFilter(c)),
    })),
  });

  const summaries = useMemo(
    () =>
      configs.map((c, i) => {
        const list = results[i]?.data;
        if (!list || !c.sheet) return null;
        // bản ghi đã lưu đều là dòng đã nhập; cộng cả tháng (các ngày, các ca)
        return { count: list.length, summary: daySummary(c, list.map((e) => entryToRow(c, e)), () => true) };
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [configs, results.map((r) => r.dataUpdatedAt).join("|")],
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-1 font-medium text-gray-700 dark:text-gray-300">
          Tháng
          <input
            type="month"
            value={ym}
            onChange={(e) => e.target.value && setYm(e.target.value)}
            className="h-9 rounded-md border border-gray-300 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-900"
          />
        </label>
        <span className="pb-2 text-gray-500">Mỗi máy một dòng = cộng các ca, các ngày trong tháng — chỉ xem; sửa số ở tab nhập liệu.</span>
      </div>
      {configs.map((c, i) => {
        const r = results[i];
        const s = summaries[i];
        return (
          <div key={c.variantLabel ?? c.slug} className="rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
            {r?.isLoading || !s ? (
              <div className="flex items-center justify-center gap-2 py-8 text-sm text-gray-500">
                <Loader2 className="h-4 w-4 animate-spin" /> Đang tải số liệu tháng {month}/{year}…
              </div>
            ) : s.count === 0 ? (
              <div>
                <div className="mb-1 text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400">
                  Bảng tổng hợp tháng {month}/{year} — {c.variantLabel ?? c.name}
                </div>
                <div className="py-6 text-center text-sm text-gray-500">Tháng {month}/{year} chưa có số liệu.</div>
              </div>
            ) : (
              <DaySummaryTable summary={s.summary} caption={`Bảng tổng hợp tháng ${month}/${year} — ${c.variantLabel ?? c.name}`} />
            )}
          </div>
        );
      })}
    </div>
  );
};
