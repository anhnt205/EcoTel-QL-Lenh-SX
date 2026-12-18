import React, { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Loader2 } from "lucide-react";
import { CO_KHI_CONFIG } from "./entryConfigs";
import { entriesBetween } from "./deptEntryService";
import { useDeptLookups } from "./deptSources";
import { calcMachine, loadMonth, sumDays } from "./coKhiMonth";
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

interface Line {
  machine: string;
  days: number;
  shifts: number;
  hours: number | null;
  pv: number | null;
  vals: Record<string, number | null>;
}

const addN = (a: number | null, b: number | null) => (a === null ? b : b === null ? a : Math.round((a + b) * 100) / 100);

export const CoKhiProductionView: React.FC = () => {
  const now = new Date();
  const [ym, setYm] = useState(`${now.getFullYear()}-${pad2(now.getMonth() + 1)}`);
  const [year, month] = ym.split("-").map(Number);
  const days = new Date(year || now.getFullYear(), month || 1, 0).getDate();
  const { ctx } = useDeptLookups(CO_KHI_CONFIG);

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
    const machines = [...new Set([...roster, ...Object.keys(loaded.cells)])].sort(compareMachines);
    const lines: Line[] = machines.map((m) => {
      const calc = calcMachine(m, days, loaded.cells[m] ?? {}, loaded.prior[m], loaded.jobs);
      const s = sumDays(calc);
      const vals: Record<string, number | null> = {};
      for (const j of loaded.jobs) vals[j.key] = s.sum[j.key] ?? null;
      vals[DUY_TU_KEY] = s.sum[DUY_TU_KEY] ?? null;
      return {
        machine: m,
        days: calc.filter((d) => (d.sum.caHd ?? 0) > 0).length,
        shifts: s.sum.caHd ?? 0,
        hours: s.sum.hours ?? null,
        pv: s.sum.pv ?? null,
        vals,
      };
    });
    const unitCols = loaded.jobs.filter((j) => j.kind === "unit");
    const workCols = loaded.jobs.filter((j) => j.kind === "work");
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
    return { unitCols, work, groups, total: sumOf(lines), sumOf, hasData: lines.some((l) => l.shifts > 0 || (l.hours ?? 0) > 0) };
  }, [q.data, ctx.opts.machine, ym, days]);

  const bd = "border-r border-b border-gray-300 dark:border-gray-700";
  const th = `${bd} px-2 py-1.5 text-center align-middle`;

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
        <span className="pb-2 text-gray-500">Tổng hợp từ bảng tháng đã nhập (mỗi máy cộng các ngày, các ca) — chỉ xem.</span>
      </div>
      <div className="rounded-xl border border-gray-200 bg-white p-3 shadow-sm dark:border-gray-800 dark:bg-gray-900">
        <h2 className="mb-2 text-center text-sm font-bold uppercase text-gray-900 dark:text-gray-100">
          BẢNG TỔNG HỢP GIỜ HOẠT ĐỘNG THÁNG {month} NĂM {year}
        </h2>
        {q.isLoading || !view ? (
          <div className="flex items-center justify-center gap-2 py-10 text-sm text-gray-500">
            <Loader2 className="h-4 w-4 animate-spin" /> Đang tải số liệu tháng {month}/{year}…
          </div>
        ) : !view.hasData ? (
          <div className="py-10 text-center text-sm text-gray-500">Tháng {month}/{year} chưa có số liệu Cơ khí cầu đường — chọn tháng khác hoặc nhập ở tab Nhập liệu.</div>
        ) : (
          <div className="max-h-[calc(100vh-320px)] overflow-auto rounded-lg border border-gray-200 dark:border-gray-700">
            <table className="w-max min-w-full border-separate border-spacing-0 text-xs">
              <thead className="sticky top-0 z-10 bg-gray-100 font-bold text-gray-800 dark:bg-gray-900 dark:text-gray-100">
                <tr>
                  <th rowSpan={2} className={`${th} w-10`}>TT</th>
                  <th rowSpan={2} className={`${th} min-w-[150px]`}>TÊN MÁY</th>
                  <th rowSpan={2} className={`${th} min-w-[64px]`}>NGÀY HĐ</th>
                  <th rowSpan={2} className={`${th} min-w-[64px]`}>CA</th>
                  <th colSpan={view.unitCols.length + 1} className={`${th} text-purple-800 dark:text-purple-300`}>GIỜ GẠT CÁC NỀN, BÃI</th>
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
                    <tr className="bg-sky-100 font-bold dark:bg-sky-950/40">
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
