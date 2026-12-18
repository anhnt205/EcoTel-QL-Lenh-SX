import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import { boundedRange } from "@/lib/utils";
import { variantConfigOf, variantFilter, type EntryConfig } from "./entryConfigs";
import { entriesBetween } from "./deptEntryService";
import { entryToRow, type DeptEntry } from "./entryLogic";
import { daySummary, type DaySummary, type DaySummaryLine } from "./sheetLogic";
import { DaySummaryTable } from "./DaySummaryTable";

/**
 * Tab "Sản lượng" của Nhập liệu Công trường Khoan (2026-12-19, chủ dự án: "Sản lượng bạn cũng chia 2 tab chứ: Theo dõi sản lượng máy
 * khoan và Chi tiết báo cáo năng suất", "chuyển bảng này [tổng hợp ngày] sang sản lượng", "khoan thì có bảng tổng hợp ngày và tổng hợp
 * theo tháng", "bạn để dạng từ ngày - đến ngày", "lịch thì để form lịch đã có"): mỗi loại nhập một TAB con; lọc bằng Từ ngày – Đến ngày
 * (ô lịch có sẵn của phần mềm, mặc định từ đầu tháng đến hôm nay). Trong tab: BẢNG TỔNG HỢP THÁNG (cộng các ca, các ngày trong khoảng) và
 * BẢNG TỔNG HỢP NGÀY (mỗi ngày một bảng, cộng các ca — ngày mới nhất mở sẵn). Chỉ xem.
 */
/** Bộ lọc tìm nhanh: tên máy chứa chữ gõ vào (không phân biệt hoa thường / dấu) + ẩn máy chưa có số liệu. */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();
const summaryOf = (c: EntryConfig, entries: DeptEntry[], term: string, hideEmpty: boolean): DaySummary => {
  const mf = c.sheet!.machineField;
  const t = fold(term.trim());
  const rows = entries.map((e) => entryToRow(c, e)).filter((r) => !t || fold(String(r[mf] ?? "")).includes(t));
  const s = daySummary(c, rows, () => true);
  const keep = (l: DaySummaryLine) => (!t || fold(l.machine).includes(t)) && (!hideEmpty || l.entered);
  return { ...s, groups: s.groups.map((g) => ({ ...g, lines: g.lines.filter(keep) })).filter((g) => g.lines.length) };
};

const pad2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dmy = (s: string) => s.split("-").reverse().join("/");

export const SheetProductionView: React.FC<{ config: EntryConfig }> = ({ config }) => {
  const configs = useMemo(() => (config.variants?.length ? config.variants.map((v) => variantConfigOf(config, v.label)) : [config]), [config]);
  const [tab, setTab] = useState(configs[0].variantLabel ?? configs[0].slug);
  const c = configs.find((x) => (x.variantLabel ?? x.slug) === tab) ?? configs[0];

  const [fromDate, setFromDate] = useState(() => {
    const n = new Date();
    return iso(new Date(n.getFullYear(), n.getMonth(), 1));
  });
  const [toDate, setToDate] = useState(() => iso(new Date()));
  const range = useMemo(() => boundedRange(fromDate, toDate), [fromDate, toDate]);
  const badRange = range.from > range.to;

  const { data, isLoading } = useQuery({
    queryKey: ["deptEntries", c.slug, c.variantLabel ?? "", "production", range.from, range.to],
    enabled: !badRange,
    queryFn: () => entriesBetween(c.slug, range.from, range.to, variantFilter(c)),
  });

  // bản ghi đã lưu đều là dòng đã nhập
  const [term, setTerm] = useState("");
  const [hideEmpty, setHideEmpty] = useState(false);
  const monthSummary = useMemo(() => (data && c.sheet ? summaryOf(c, data, term, hideEmpty) : null), [data, c, term, hideEmpty]);
  const days = useMemo(() => {
    if (!data || !c.sheet) return [];
    const by = new Map<string, typeof data>();
    for (const e of data) {
      const d = String(e.reportDate).slice(0, 10);
      if (!by.has(d)) by.set(d, []);
      by.get(d)!.push(e);
    }
    return [...by.keys()]
      .sort()
      .reverse()
      .map((d) => ({ date: d, summary: summaryOf(c, by.get(d)!, term, hideEmpty) }));
  }, [data, c, term, hideEmpty]);
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const [opened, setOpened] = useState<Set<string>>(new Set());
  const isOpen = (d: string, i: number) => (i === 0 ? !closed.has(d) : opened.has(d));
  const toggle = (d: string, i: number) => {
    const set = i === 0 ? closed : opened;
    const next = new Set(set);
    if (next.has(d)) next.delete(d);
    else next.add(d);
    (i === 0 ? setClosed : setOpened)(next);
  };

  const span = `${dmy(range.from)} – ${dmy(range.to)}`;
  const tabCls = (on: boolean) =>
    `px-4 py-2 text-sm font-semibold border-b-2 -mb-px transition-colors ${on ? "border-blue-600 text-blue-700 dark:text-blue-400" : "border-transparent text-gray-500 hover:text-gray-800 dark:hover:text-gray-200"}`;
  const card = "rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900";
  const heading = "mb-1 text-xs font-bold uppercase tracking-widest text-blue-700 dark:text-blue-400";

  return (
    <div className="space-y-4">
      {configs.length > 1 && (
        <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800">
          {configs.map((x) => {
            const key = x.variantLabel ?? x.slug;
            return (
              <button key={key} type="button" onClick={() => setTab(key)} className={tabCls(key === (c.variantLabel ?? c.slug))}>
                {key}
              </button>
            );
          })}
        </div>
      )}
      <div className="flex flex-wrap items-end gap-3 text-xs">
        <label className="flex flex-col gap-1 font-medium text-gray-700 dark:text-gray-300">
          Từ ngày
          <DatePickerString value={fromDate} onChange={setFromDate} className="w-36" placeholder="(Tất cả)" allowClear />
        </label>
        <label className="flex flex-col gap-1 font-medium text-gray-700 dark:text-gray-300">
          Đến ngày
          <DatePickerString value={toDate} onChange={setToDate} className="w-36" placeholder="(Tất cả)" allowClear />
        </label>
        <label className="flex flex-col gap-1 font-medium text-gray-700 dark:text-gray-300">
          Tìm máy
          <input
            value={term}
            onChange={(e) => setTerm(e.target.value)}
            placeholder="Gõ tên / số máy…"
            className="h-9 w-48 rounded-md border border-gray-300 bg-white px-2 text-xs dark:border-gray-700 dark:bg-gray-900"
          />
        </label>
        <label className="flex h-9 items-center gap-1.5 font-medium text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={hideEmpty} onChange={(e) => setHideEmpty(e.target.checked)} className="h-3.5 w-3.5 accent-blue-600" />
          Chỉ máy đã có số liệu
        </label>
        {badRange && <span className="pb-2 text-amber-600">"Từ ngày" đang sau "Đến ngày".</span>}
      </div>

      {isLoading || !monthSummary ? (
        <div className={`${card} flex items-center justify-center gap-2 py-8 text-sm text-gray-500`}>
          <Loader2 className="h-4 w-4 animate-spin" /> Đang tải số liệu {span}…
        </div>
      ) : !data?.length ? (
        <div className={card}>
          <div className={heading}>
            Bảng tổng hợp {span} — {c.variantLabel ?? c.name}
          </div>
          <div className="py-6 text-center text-sm text-gray-500">Chưa có số liệu trong khoảng ngày này.</div>
        </div>
      ) : (
        <>
          <div className={card}>
            <DaySummaryTable summary={monthSummary} caption={`Bảng tổng hợp theo tháng — ${span} (cộng các ca, các ngày) — ${c.variantLabel ?? c.name}`}
              exportName={`khoan-tong-hop-thang-${range.from}_${range.to}.xlsx`}
            />
          </div>
          {days.map((d, i) => (
            <div key={d.date} className={card}>
              <DaySummaryTable
                summary={d.summary}
                caption={`Bảng tổng hợp ngày ${dmy(d.date)} (cộng các ca) — ${c.variantLabel ?? c.name}`}
                exportName={`khoan-tong-hop-ngay-${d.date}.xlsx`}
                open={isOpen(d.date, i)}
                onToggle={() => toggle(d.date, i)}
              />
            </div>
          ))}
        </>
      )}
    </div>
  );
};
