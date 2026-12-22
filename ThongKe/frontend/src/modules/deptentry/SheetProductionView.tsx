import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { FilterX, Loader2 } from "lucide-react";
import { DatePickerString } from "@/components/common/DatePickerString";
import { boundedRange } from "@/lib/utils";
import { FilterCell } from "@/modules/dataentry/quickproduction/FilterCell";
import { variantConfigOf, variantFilter, type EntryConfig } from "./entryConfigs";
import { entriesBetween } from "./deptEntryService";
import { entryToRow, type DeptEntry } from "./entryLogic";
import { daySummary, type DaySummary } from "./sheetLogic";
import { DaySummaryTable } from "./DaySummaryTable";

/**
 * Tab "Sản lượng" của Nhập liệu Công trường Khoan (2026-12-19, chủ dự án: "Sản lượng bạn cũng chia 2 tab chứ: Theo dõi sản lượng máy
 * khoan và Chi tiết báo cáo năng suất", "chuyển bảng này [tổng hợp ngày] sang sản lượng", "khoan thì có bảng tổng hợp ngày và tổng hợp
 * theo tháng", "bạn để dạng từ ngày - đến ngày", "bộ lọc … như dạng vận tải"): mỗi loại nhập một TAB con; vùng lọc giống tab Sản lượng
 * Vận tải (Từ ngày – Đến ngày + mỗi trường một ô "(Tất cả) ▾" tick giá trị + Bỏ lọc). Trong tab: BẢNG TỔNG HỢP THÁNG (cộng các ca, các
 * ngày trong khoảng) và BẢNG TỔNG HỢP NGÀY (mỗi ngày một bảng, cộng các ca — ngày mới nhất mở sẵn). Chỉ xem.
 */
const pad2 = (n: number) => String(n).padStart(2, "0");
const iso = (d: Date) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
const dmy = (s: string) => s.split("-").reverse().join("/");
const collator = new Intl.Collator("vi", { numeric: true });

/** Các ô lọc của một loại nhập: Số máy, Nhóm máy (nếu có) và mọi trường chọn danh mục (vd Vị trí khoan). */
const filterKeysOf = (c: EntryConfig) => {
  const s = c.sheet!;
  const keys = [s.machineField, ...(s.groupField ? [s.groupField] : [])];
  for (const f of c.fields) if (f.type === "select" && !keys.includes(f.key) && f.key !== "entryType") keys.push(f.key);
  return keys;
};
const labelOf = (c: EntryConfig, key: string) => (key === c.sheet!.machineField ? "Số máy" : key === c.sheet!.groupField ? "Nhóm máy" : (c.fields.find((f) => f.key === key)?.label ?? key));

type Filters = Record<string, string[]>;

/** paperUnit: xem như tờ báo cáo (mục Báo cáo, 2026-12-20) — bảng tổng hợp tháng có đầu biểu chuẩn, đơn vị lập = paperUnit. */
export const SheetProductionView: React.FC<{ config: EntryConfig; paperUnit?: string }> = ({ config, paperUnit }) => {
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
  const [filters, setFilters] = useState<Filters>({});
  const setFilter = (key: string, v: string[] | null) =>
    setFilters((p) => {
      const n = { ...p };
      if (v == null) delete n[key];
      else n[key] = v;
      return n;
    });
  const changeTab = (key: string) => {
    setTab(key);
    setFilters({});
  };

  const { data, isLoading } = useQuery({
    queryKey: ["deptEntries", c.slug, c.variantLabel ?? "", "production", range.from, range.to],
    enabled: !badRange,
    queryFn: () => entriesBetween(c.slug, range.from, range.to, variantFilter(c)),
  });

  const fKeys = useMemo(() => (c.sheet ? filterKeysOf(c) : []), [c]);
  const roster = useMemo(() => (c.sheet ? daySummary(c, [], () => true).groups.flatMap((g) => g.lines.map((l) => l.machine)) : []), [c]);
  const allRows = useMemo(() => (data ?? []).map((e) => ({ e, row: entryToRow(c, e) })), [data, c]);
  const active = Object.keys(filters).length;

  /** Giá trị của ô lọc `key` (theo các ô lọc KHÁC đang chọn, như hộp lọc Excel). */
  const valuesOf = (key: string) => {
    const set = new Set<string>(key === c.sheet?.machineField ? roster : []);
    for (const { row } of allRows) {
      if (Object.entries(filters).every(([k, v]) => k === key || v.includes(String(row[k] ?? "")))) {
        const v = String(row[key] ?? "").trim();
        if (v) set.add(v);
      }
    }
    return [...set].sort(collator.compare);
  };

  const summaryOf = (entries: DeptEntry[]): DaySummary => {
    const mf = c.sheet!.machineField;
    const ids = new Set(entries.map((e) => e.id));
    const rows = allRows.filter(({ e, row }) => ids.has(e.id) && Object.entries(filters).every(([k, v]) => v.includes(String(row[k] ?? "")))).map((x) => x.row);
    const s = daySummary(c, rows, () => true);
    if (!active) return s;
    // đang lọc: chỉ giữ máy có số liệu khớp (hoặc máy được chọn thẳng ở ô Số máy)
    const pick = new Set(filters[mf] ?? []);
    return { ...s, groups: s.groups.map((g) => ({ ...g, lines: g.lines.filter((l) => l.entered || pick.has(l.machine)) })).filter((g) => g.lines.length) };
  };

  // bản ghi đã lưu đều là dòng đã nhập
  const monthSummary = useMemo(() => (data && c.sheet ? summaryOf(data) : null), [data, c, filters]); // eslint-disable-line react-hooks/exhaustive-deps
  const days = useMemo(() => {
    if (!data || !c.sheet) return [];
    const by = new Map<string, DeptEntry[]>();
    for (const e of data) {
      const d = String(e.reportDate).slice(0, 10);
      if (!by.has(d)) by.set(d, []);
      by.get(d)!.push(e);
    }
    return [...by.keys()]
      .sort()
      .reverse()
      .map((d) => ({ date: d, summary: summaryOf(by.get(d)!) }));
  }, [data, c, filters]); // eslint-disable-line react-hooks/exhaustive-deps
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

  return (
    <div className="space-y-4">
      {configs.length > 1 && (
        <div className="flex items-center gap-1 border-b border-gray-200 dark:border-gray-800">
          {configs.map((x) => {
            const key = x.variantLabel ?? x.slug;
            return (
              <button key={key} type="button" onClick={() => changeTab(key)} className={tabCls(key === (c.variantLabel ?? c.slug))}>
                {key}
              </button>
            );
          })}
        </div>
      )}
      <div className={`${card} space-y-3`}>
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1 font-medium text-gray-600 dark:text-gray-400">
            Thời gian bắt đầu
            <DatePickerString value={fromDate} onChange={setFromDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </label>
          <label className="flex flex-col gap-1 font-medium text-gray-600 dark:text-gray-400">
            Thời gian kết thúc
            <DatePickerString value={toDate} onChange={setToDate} className="w-36" placeholder="(Tất cả)" allowClear />
          </label>
          <button
            type="button"
            onClick={() => setFilters({})}
            disabled={!active}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 px-3 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-gray-800"
          >
            <FilterX className="h-3.5 w-3.5" />
            Bỏ lọc{active ? ` (${active})` : ""}
          </button>
          {badRange && <span className="pb-2 text-amber-600">"Thời gian bắt đầu" đang sau "Thời gian kết thúc".</span>}
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          {fKeys.map((key) => (
            <FilterCell key={`${tab}-${key}`} label={labelOf(c, key)} selected={filters[key]} values={() => valuesOf(key)} onApply={(v) => setFilter(key, v)} />
          ))}
        </div>
      </div>

      {isLoading || !monthSummary ? (
        <div className={`${card} flex items-center justify-center gap-2 py-8 text-sm text-gray-500`}>
          <Loader2 className="h-4 w-4 animate-spin" /> Đang tải số liệu {span}…
        </div>
      ) : (
        <>
          <div className={card}>
            <DaySummaryTable
              summary={monthSummary}
              caption={`Bảng tổng hợp theo tháng — ${span} (cộng các ca, các ngày) — ${c.variantLabel ?? c.name}`}
              exportName={`khoan-tong-hop-thang-${range.from}_${range.to}.xlsx`}
              heading={paperUnit ? { unit: paperUnit, title: c.variantLabel ?? c.name, period: range.from === range.to ? `Ngày ${dmy(range.from)}` : `Từ ngày ${dmy(range.from)} đến ngày ${dmy(range.to)}` } : undefined}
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
