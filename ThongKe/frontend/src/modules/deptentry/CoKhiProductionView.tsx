import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Download, FilterX, Loader2 } from "lucide-react";
import { MonthPickerString } from "@/components/common/MonthPickerString";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import { FormHeading } from "@/components/common/PaperHeading";
import type { HeadingInfo } from "@/lib/paperHeading";
import { CO_KHI_CONFIG } from "./entryConfigs";
import { entriesBetween } from "./deptEntryService";
import { useDeptLookups } from "./deptSources";
import { calcMachine, loadMonth, sumDays } from "./coKhiMonth";
import { FilterCell } from "@/modules/dataentry/quickproduction/FilterCell";
import { DUY_TU_KEY, GROUPS, compareMachines, groupName } from "./coKhiLogic";

/**
 * Tab "Sản lượng" của Nhập liệu Cơ khí cầu đường (2026-12-18, chủ dự án gửi mẫu "THÁNG 11 NĂM 2026"): BẢNG TỔNG HỢP THÁNG —
 * mỗi máy một dòng: Ngày HĐ (số ngày có ca hoạt động), Ca (số ca HĐ), giờ theo đơn vị (giờ gạt các nền, bãi) và theo công việc (làm
 * đường đầu đường, bãi thải), Tổng giờ HĐ; nhóm máy có dòng cộng, đầu bảng là TỔNG SỐ. Chỉ đọc — số lấy từ bảng tháng đã nhập.
 */
const pad2 = (n: number) => String(n).padStart(2, "0");
const fmt = (v: number | null | undefined) => (v === null || v === undefined ? "" : v.toLocaleString("vi-VN", { minimumFractionDigits: 1, maximumFractionDigits: 2 }));
const fmtInt = (v: number | null | undefined) => (v === null || v === undefined || v === 0 ? "" : v.toLocaleString("vi-VN"));
const ROMAN = ["I", "II", "III", "IV", "V", "VI", "VII", "VIII"];
/** khoá cột giờ "Đơn vị khác" của bảng tháng → cột "Gạt PV đơn vị khác" của bảng tổng hợp */
const PV_KEY = "dvKhac";
/** khoá cột "Sửa chữa" — gộp vào cột Gạt duy tu của bảng tổng hợp */
const SUA_CHUA_KEY = "suaChua";

interface Line {
  machine: string;
  days: number;
  shifts: number;
  hours: number | null;
  pv: number | null;
  vals: Record<string, number | null>;
}

const addN = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.round((a + b) * 100) / 100);

/** paper: xem như tờ báo cáo (mục Báo cáo 1.4, 2026-12-20) — có đầu biểu chuẩn trên màn hình và trong file Excel. */
export const CoKhiProductionView: React.FC<{ paper?: { unit: string; formCode?: string } }> = ({ paper }) => {
  const now = new Date();
  const [ym, setYm] = useState(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}`);
  const [pickedMachines, setPickedMachines] = useState<string[] | null>(null);
  const [pickedGroups, setPickedGroups] = useState<string[] | null>(null);
  const [year, month] = ym.split("-").map(Number);
  const days = new Date(year || now.getFullYear(), month || 1, 0).getDate();
  const { ctx } = useDeptLookups(CO_KHI_CONFIG);
  const heading: HeadingInfo | undefined = paper ? { unit: paper.unit, formCode: paper.formCode, title: "Bảng tổng hợp giờ hoạt động", period: `Tháng ${month} năm ${year}` } : undefined;

  const q = useQuery({
    queryKey: ["deptEntries", "co-khi", "production", ym],
    enabled: !!year && !!month,
    queryFn: () => {
      const prev = new Date(year, month - 2, 1); // tháng trước: lấy hệ số / tên cột như bảng tháng
      return entriesBetween("co-khi", `${prev.getFullYear()}-${pad2(prev.getMonth() + 1)}-01`, `${ym}-${pad2(days)}`);
    },
  });

  const view = useMemo(() => {
    if (!q.data) return null;
    const loaded = loadMonth(ym, days, q.data);
    const roster = (ctx.opts.machine ?? []).map((o) => o.value);
    const everyMachine = [...new Set([...roster, ...Object.keys(loaded.cells)])].sort(compareMachines);
    const machines = everyMachine.filter((m) => (!pickedMachines || pickedMachines.includes(m)) && (!pickedGroups || pickedGroups.includes(groupName(m))));
    const lines: Line[] = machines.map((m) => {
      const calc = calcMachine(m, days, loaded.cells[m] ?? {}, loaded.prior[m], loaded.jobs);
      const s = sumDays(calc);
      const vals: Record<string, number | null> = {};
      for (const j of loaded.jobs) vals[j.key] = s.sum[j.key] ?? null;
      // cột "Gạt duy tu, sửa chữa đường, nền đường" GỘP cả cột "Sửa chữa" (2026-12-22, chủ dự án: "máy 12 phải ra 21,5, gộp 2 cột thành 1")
      vals[DUY_TU_KEY] = addN(s.sum[DUY_TU_KEY] ?? null, s.sum[SUA_CHUA_KEY] ?? null);
      return {
        machine: m,
        days: calc.filter((d) => (d.sum.caHd ?? 0) > 0).length,
        shifts: s.sum.caHd ?? 0,
        hours: s.sum.hours ?? null,
        // "Gạt PV đơn vị khác" = cột giờ "Đơn vị khác" (dvKhac) của bảng tháng (2026-12-22, chủ dự án: "máy 18 là 2, d8r11 là 4, tổng là 6 …
        // lấy theo cột Đơn vị khác ấy") — trước lấy nhầm ô "PV đơn vị khác" (một ô theo ngày cạnh Tổng giờ HĐ)
        pv: s.sum[PV_KEY] ?? null,
        vals,
      };
    });
    const unitCols = loaded.jobs.filter((j) => j.kind === "unit");
    // "Đơn vị khác" đã ở cột Gạt PV đơn vị khác; "Sửa chữa" đã gộp vào cột Gạt duy tu
    const workCols = loaded.jobs.filter((j) => j.kind === "work" && j.key !== PV_KEY && j.key !== SUA_CHUA_KEY);
    // "Gạt duy tu…" đứng sau cột công việc đầu tiên (như mẫu: PCMB, Gạt duy tu…, Bãi thải…)
    const work: { key: string; label: string }[] = workCols.map((j) => ({ key: j.key, label: j.label }));
    work.splice(Math.min(1, work.length), 0, { key: DUY_TU_KEY, label: loaded.duyTuLabel });
    const sumOf = (list: Line[]): Line => ({
      machine: "",
      days: list.reduce((n, l) => n + l.days, 0),
      shifts: list.reduce((n, l) => n + l.shifts, 0),
      hours: list.reduce<number | null>((n, l) => addN(n, l.hours), null),
      pv: list.reduce<number | null>((n, l) => addN(n, l.pv), null),
      vals: Object.fromEntries([...loaded.jobs.map((j) => j.key), DUY_TU_KEY].map((k) => [k, list.reduce<number | null>((n, l) => addN(n, l.vals[k] ?? null), null)])),
    });
    const groups = [...GROUPS, "Máy khác"]
      .map((g) => ({ title: g, lines: lines.filter((l) => groupName(l.machine) === g) }))
      .filter((g) => g.lines.length);
    return { unitCols, work, groups, total: sumOf(lines), sumOf, everyMachine, hasData: lines.some((l) => l.shifts > 0 || (l.hours ?? 0) > 0) };
  }, [q.data, ctx.opts.machine, ym, days, pickedMachines, pickedGroups]);

  const exportExcel = () => {
    if (!view) return;
    const n = (v: number | null | undefined) => (v ? v : "");
    const lineRow = (l: Line): (string | number)[] => [
      l.days || "", l.shifts || "",
      ...view.unitCols.map((c) => n(l.vals[c.key])),
      n(l.pv),
      ...view.work.map((c) => n(l.vals[c.key])),
      n(l.hours),
    ];
    const rows: (string | number)[][] = [["*", "TỔNG SỐ", ...lineRow(view.total)]];
    view.groups.forEach((g, gi) => {
      rows.push([ROMAN[gi] ?? gi + 1, g.title, ...lineRow(view.sumOf(g.lines))]);
      g.lines.forEach((l, li) => rows.push([li + 1, l.machine, ...lineRow(l)]));
    });
    const headers = [
      "TT", "TÊN MÁY", "NGÀY HĐ", "CA",
      ...view.unitCols.map((c) => `Giờ gạt các nền, bãi - ${c.label}`),
      "Giờ gạt các nền, bãi - Gạt PV đơn vị khác",
      ...view.work.map((c) => `Làm đường đầu đường, bãi thải - ${c.label}`),
      "TỔNG GIỜ HĐ",
    ];
    return downloadPlainWorkbook(`co-khi-san-luong-thang-${ym}.xlsx`, [{ name: `Tháng ${month}-${year}`, headers, rows, widths: [6, 20, ...headers.slice(2).map(() => 16)], freezeCols: 2, heading }]);
  };

  const bd = "border-r border-b border-gray-100 dark:border-gray-800/60";
  const th = "border-r border-blue-400/60 px-2 py-2 text-center align-middle"; // tiêu đề xanh như bảng Sản lượng Khai thác

  const cells = (l: Line, strong = false) => (
    <>
      <td className={`${bd} px-2 py-1 text-right tabular-nums ${strong ? "font-bold" : ""}`}>{fmtInt(l.days)}</td>
      <td className={`${bd} px-2 py-1 text-right tabular-nums ${strong ? "font-bold" : ""}`}>{fmtInt(l.shifts)}</td>
      {view!.unitCols.map((c) => (
        <td key={c.key} className={`${bd} px-2 py-1 text-right tabular-nums ${strong ? "font-bold" : ""}`}>{fmt(l.vals[c.key] || null)}</td>
      ))}
      <td className={`${bd} px-2 py-1 text-right tabular-nums ${strong ? "font-bold" : ""}`}>{fmt(l.pv || null)}</td>
      {view!.work.map((c) => (
        <td key={c.key} className={`${bd} px-2 py-1 text-right tabular-nums ${strong ? "font-bold" : ""}`}>{fmt(l.vals[c.key] || null)}</td>
      ))}
      <td className={`${bd} px-2 py-1 text-right tabular-nums font-bold`}>{fmt(l.hours || null)}</td>
    </>
  );

  return (
    <div className="space-y-3">
      <div className="space-y-3 rounded-xl border border-gray-200 bg-white p-4 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="flex flex-wrap items-end gap-3 text-xs">
          <label className="flex flex-col gap-1 font-medium text-gray-600 dark:text-gray-400">
            Thời gian
            <MonthPickerString value={ym} onChange={setYm} className="w-40" />
          </label>
          <button
            type="button"
            onClick={() => {
              setPickedMachines(null);
              setPickedGroups(null);
            }}
            disabled={!pickedMachines && !pickedGroups}
            className="inline-flex h-9 items-center gap-1.5 rounded-md border border-gray-300 px-3 text-gray-600 hover:bg-gray-50 disabled:opacity-40 dark:border-gray-700 dark:hover:bg-gray-800"
          >
            <FilterX className="h-3.5 w-3.5" />
            Bỏ lọc{pickedMachines || pickedGroups ? ` (${(pickedMachines ? 1 : 0) + (pickedGroups ? 1 : 0)})` : ""}
          </button>
        </div>
        <div className="grid grid-cols-1 gap-x-4 gap-y-1.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
          <FilterCell
            label="Nhóm máy"
            selected={pickedGroups ?? undefined}
            values={() => [...new Set((view?.everyMachine ?? []).map(groupName))]}
            onApply={setPickedGroups}
          />
          <FilterCell
            label="Số máy"
            selected={pickedMachines ?? undefined}
            values={() => (view?.everyMachine ?? []).filter((m) => !pickedGroups || pickedGroups.includes(groupName(m)))}
            onApply={setPickedMachines}
          />
        </div>
      </div>
      <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-bold uppercase text-gray-900 dark:text-gray-100">
            BẢNG TỔNG HỢP GIỜ HOẠT ĐỘNG THÁNG {month} NĂM {year}
          </h2>
          <button
            type="button"
            onClick={() => void exportExcel()}
            disabled={!view?.hasData}
            className="inline-flex h-8 items-center gap-1 rounded-md border border-blue-200 bg-white px-3 text-xs font-medium text-blue-700 hover:bg-blue-50 disabled:opacity-40 dark:bg-gray-900"
          >
            <Download className="h-3.5 w-3.5" />
            Tải xuống (Excel)
          </button>
        </div>
        {heading && <div className="px-2"><FormHeading {...heading} /></div>}
        {q.isLoading || !view ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang tải số liệu tháng {month}/{year}…
          </div>
        ) : (
          <div className="max-h-[calc(100vh-320px)] overflow-auto border border-gray-200 bg-white dark:border-gray-800 dark:bg-gray-900">
            <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-10 bg-blue-500 text-sm font-bold text-white">
                <tr>
                  <th rowSpan={2} className={`${th} w-10`}>TT</th>
                  <th rowSpan={2} className={`${th} min-w-[150px]`}>TÊN MÁY</th>
                  <th rowSpan={2} className={`${th} min-w-[64px]`}>NGÀY HĐ</th>
                  <th rowSpan={2} className={`${th} min-w-[64px]`}>CA</th>
                  <th colSpan={view.unitCols.length + 1} className={`${th}`}>GIỜ GẠT CÁC NỀN, BÃI</th>
                  <th colSpan={view.work.length} className={th}>LÀM ĐƯỜNG ĐẦU ĐƯỜNG, BÃI THẢI</th>
                  <th rowSpan={2} className={`${th} min-w-[90px]`}>TỔNG GIỜ HĐ</th>
                </tr>
                <tr>
                  {view.unitCols.map((c) => (
                    <th key={c.key} className={`${th} min-w-[78px] font-semibold`}>{c.label}</th>
                  ))}
                  <th className={`${th} min-w-[96px] font-semibold`}>Gạt PV đơn vị khác</th>
                  {view.work.map((c) => (
                    <th key={c.key} className={`${th} min-w-[110px] font-semibold`}>{c.label}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                <tr className="bg-red-50 text-red-700 dark:bg-red-950/30 dark:text-red-300">
                  <td className={`${bd} px-2 py-1.5 text-center font-bold`}>*</td>
                  <td className={`${bd} px-2 py-1.5 font-bold`}>TỔNG SỐ</td>
                  {cells(view.total, true)}
                </tr>
                {view.groups.map((g, gi) => (
                  <React.Fragment key={g.title}>
                    <tr className="bg-blue-50 font-bold text-gray-900 dark:bg-blue-950/40 dark:text-gray-100">
                      <td className={`${bd} px-2 py-1.5 text-center`}>{ROMAN[gi] ?? gi + 1}</td>
                      <td className={`${bd} px-2 py-1.5`}>{g.title}</td>
                      {cells(view.sumOf(g.lines), true)}
                    </tr>
                    {g.lines.map((l, li) => (
                      <tr key={l.machine} className={l.shifts > 0 || (l.hours ?? 0) > 0 ? "" : "text-gray-400"}>
                        <td className={`${bd} px-2 py-1 text-center`}>{li + 1}</td>
                        <td className={`${bd} px-2 py-1 font-semibold whitespace-nowrap`}>{l.machine}</td>
                        {cells(l)}
                      </tr>
                    ))}
                  </React.Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
};
