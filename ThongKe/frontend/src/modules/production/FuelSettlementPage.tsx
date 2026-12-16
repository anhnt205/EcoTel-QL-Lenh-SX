import React, { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import {
  buildTree, fetchSettlement, metricsOf, parseLiters, saveActual, vehicleLabel,
  type Classification, type Metrics, type SettlementQuery, type SettlementTree, type VehicleLine,
} from "./fuelSettlement";

/**
 * BÁO CÁO QUYẾT TOÁN NHIÊN LIỆU các phân xưởng vận tải — theo tháng (2026-12-16, chủ dự án: "Dựng báo cáo này cho tôi, lọc theo nhóm
 * chủng loại xe + hạng xe, phân loại (đất/than), nhiên liệu (số liệu lấy từ bảng Thống kê sản lượng)"; "Thực hiện … nhập tay").
 * Vận chuyển + NLĐM lấy từ Thống kê sản lượng, cộng ở máy chủ; số lít THỰC HIỆN nhập tay ở từng dòng loại xe.
 */

const nf = (digits: number) => (v: number | null | undefined) =>
  v == null || !Number.isFinite(v) ? "" : v.toLocaleString("vi-VN", { minimumFractionDigits: 0, maximumFractionDigits: digits });
const int = nf(0);
const km = nf(3);
const pct = nf(2);

const CLASS_OPTIONS: { value: Classification; label: string }[] = [
  { value: "", label: "Đất + Than" },
  { value: "EARTH", label: "Đất" },
  { value: "COAL", label: "Than" },
];

/** Ô chọn nhiều giá trị (rỗng = tất cả). */
function MultiPick({ label, options, value, onChange }: { label: string; options: { value: string; label: string }[]; value: string[]; onChange: (v: string[]) => void }) {
  const toggle = (v: string) => onChange(value.includes(v) ? value.filter((x) => x !== v) : [...value, v]);
  return (
    <details className="relative">
      <summary className="list-none cursor-pointer h-8 px-2.5 inline-flex items-center gap-1.5 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 text-sm select-none">
        {label}
        <span className="text-xs text-blue-700 font-semibold">{value.length ? `(${value.length})` : "(tất cả)"}</span>
        <ChevronDown className="w-3.5 h-3.5 opacity-70" />
      </summary>
      <div className="absolute z-30 mt-1 w-72 max-h-72 overflow-auto rounded-md border border-gray-200 bg-white dark:bg-gray-900 shadow-lg p-1 text-sm">
        <button type="button" className="w-full text-left px-2 py-1 text-xs text-blue-700 hover:bg-blue-50 rounded" onClick={() => onChange([])}>
          Bỏ chọn (hiện tất cả)
        </button>
        {options.map((o) => (
          <label key={o.value} className="flex items-center gap-2 px-2 py-1 rounded hover:bg-blue-50 cursor-pointer">
            <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={value.includes(o.value)} onChange={() => toggle(o.value)} />
            <span className="truncate" title={o.label}>{o.label}</span>
          </label>
        ))}
        {options.length === 0 && <div className="px-2 py-2 text-xs text-gray-500">Tháng này chưa có số liệu.</div>}
      </div>
    </details>
  );
}

/** Ô nhập tay số lít thực hiện; lưu khi rời ô / Enter. */
function ActualInput({ line, onSave }: { line: VehicleLine; onSave: (line: VehicleLine, liters: number | null) => Promise<void> }) {
  const server = line.totals.actual;
  return (
    <input
      key={`${line.deptCode}|${line.vehicleKey}|${server ?? ""}`}
      className="h-6 w-full min-w-[90px] rounded border border-gray-300 bg-white dark:bg-gray-900 px-1.5 text-right text-xs tabular-nums outline-none focus:border-blue-500"
      defaultValue={server == null ? "" : int(server)}
      placeholder="nhập"
      inputMode="decimal"
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const next = parseLiters(e.currentTarget.value);
        if (Number.isNaN(next)) {
          toast.error("Số lít thực hiện phải là số không âm (vd 1.025.807).");
          e.currentTarget.value = server == null ? "" : int(server);
          return;
        }
        if (next === server) return;
        void onSave(line, next);
      }}
    />
  );
}

export default function FuelSettlementPage() {
  const qc = useQueryClient();
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [departments, setDepartments] = useState<string[]>([]);
  const [vehicles, setVehicles] = useState<string[]>([]);
  const [classification, setClassification] = useState<Classification>("");
  const [showFuel, setShowFuel] = useState(true);

  const query: SettlementQuery = { year, month, departments, vehicles, classification };
  const q = useQuery({
    queryKey: ["fuelSettlement", year, month, departments.join("|"), vehicles.join("|"), classification],
    queryFn: () => fetchSettlement(query),
  });
  const tree: SettlementTree = useMemo(() => buildTree(q.data?.rows ?? []), [q.data]);

  const deptOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of q.data?.options ?? []) if (!seen.has(o.deptCode)) seen.set(o.deptCode, o.deptName || "(Chưa gán đơn vị)");
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [q.data]);
  const vehicleOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of q.data?.options ?? []) if (!seen.has(o.vehicleKey)) seen.set(o.vehicleKey, `${vehicleLabel(o.vehicleName, o.rankGroup, o.vehicleKey)} — ${o.vehicleKey || "—"}`);
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [q.data]);

  const onSave = async (line: VehicleLine, liters: number | null) => {
    try {
      await saveActual(year, month, line.deptCode, line.vehicleKey, liters);
      toast.success(liters == null ? "Đã xóa số thực hiện." : "Đã lưu số thực hiện.");
      await qc.invalidateQueries({ queryKey: ["fuelSettlement"] });
    } catch (err) {
      const msg = (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ");
      toast.error(`Không lưu được: ${msg}`);
      await qc.invalidateQueries({ queryKey: ["fuelSettlement"] });
    }
  };

  const showEarth = classification !== "COAL";
  const showCoal = classification !== "EARTH";

  const exportExcel = async () => {
    const rows: (string | number | null)[][] = [];
    const push = (tt: string, name: string, key: string, m: Metrics, t: SettlementTree["grand"]) =>
      rows.push([
        tt, name, key,
        m.earthKmBq, t.earthM3, t.earthTkm, m.coalKmBq, t.coalTon, t.coalTkm, m.totalTkm,
        m.fuelNorm, m.fuelAdjusted, m.normPer1000, m.actual, m.actualPer1000, m.diff, m.diffPct, m.shiftVehicles,
      ]);
    tree.depts.forEach((d, i) => {
      push(String(i + 1), d.label, "", metricsOf(d.totals), d.totals);
      for (const l of d.lines) push("*", l.label, l.vehicleKey, metricsOf(l.totals), l.totals);
    });
    push("", "CỘNG", "", metricsOf(tree.grand), tree.grand);
    const cls = CLASS_OPTIONS.find((c) => c.value === classification)?.label ?? "";
    await downloadPlainWorkbook(`quyet-toan-nhien-lieu-${year}-${String(month).padStart(2, "0")}.xlsx`, [
      {
        name: `Tháng ${month}-${year}`,
        headers: [
          "TT", "Các PXVT", "Loại xe",
          "Đất: Cung độ BQ (km)", "Đất: m3", "Đất: tkm", "Than: Cung độ BQ (km)", "Than: tấn", "Than: tkm", "Tổng Tkm",
          "Tổng NLĐM hiện hành (lít)", "Tổng NLĐM điều chỉnh (lít)", "Lít/1000 tkm theo NLĐM", "Thực hiện (lít)", "Lít/1000 tkm (TH)",
          "So sánh: Tổng lượng (lít)", "So sánh: % ĐM", "Ca xe",
        ],
        rows,
        widths: [6, 34, 18, 14, 14, 16, 14, 12, 14, 16, 16, 16, 14, 16, 14, 14, 10, 10],
        freezeCols: 3,
      },
      {
        name: "Bộ lọc",
        lines: [
          ["Báo cáo quyết toán nhiên liệu các phân xưởng vận tải", `Tháng ${month}/${year}`],
          ["Phân loại", cls],
          ["Phân xưởng", departments.length ? departments.join(", ") : "Tất cả"],
          ["Loại xe", vehicles.length ? vehicles.join(", ") : "Tất cả"],
        ],
      },
    ]);
  };

  const th = "border-r border-b border-gray-300 dark:border-gray-700 px-2 py-1 text-center font-bold bg-gray-100 dark:bg-gray-900";
  const td = "border-r border-b border-gray-200 dark:border-gray-700 px-2 py-1 text-right tabular-nums whitespace-nowrap";

  const numCells = (m: Metrics, t: SettlementTree["grand"], cls = "") => (
    <>
      {showEarth && (
        <>
          <td className={`${td} ${cls}`}>{km(m.earthKmBq)}</td>
          <td className={`${td} ${cls}`}>{int(t.earthM3)}</td>
          <td className={`${td} ${cls}`}>{int(t.earthTkm)}</td>
        </>
      )}
      {showCoal && (
        <>
          <td className={`${td} ${cls}`}>{km(m.coalKmBq)}</td>
          <td className={`${td} ${cls}`}>{int(t.coalTon)}</td>
          <td className={`${td} ${cls}`}>{int(t.coalTkm)}</td>
        </>
      )}
      <td className={`${td} ${cls}`}>{int(m.totalTkm)}</td>
      {showFuel && (
        <>
          <td className={`${td} ${cls}`}>{int(m.fuelNorm)}</td>
          <td className={`${td} ${cls}`}>{int(m.fuelAdjusted)}</td>
          <td className={`${td} ${cls}`}>{int(m.normPer1000)}</td>
        </>
      )}
    </>
  );
  const tailCells = (m: Metrics, cls = "") => (
    <>
      {showFuel && (
        <>
          <td className={`${td} ${cls}`}>{int(m.actualPer1000)}</td>
          <td className={`${td} ${cls} ${m.diff != null && m.diff < 0 ? "text-red-600" : ""}`}>{int(m.diff)}</td>
          <td className={`${td} ${cls} ${m.diffPct != null && m.diffPct < 0 ? "text-red-600" : ""}`}>{pct(m.diffPct)}</td>
        </>
      )}
      <td className={`${td} ${cls}`}>{int(m.shiftVehicles)}</td>
    </>
  );

  const colCount = 3 + (showEarth ? 3 : 0) + (showCoal ? 3 : 0) + 1 + (showFuel ? 7 : 0) + 1;

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">Báo cáo quyết toán nhiên liệu các phân xưởng vận tải</h1>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 ml-auto" onClick={() => void exportExcel()} disabled={!tree.depts.length}>
          <Download className="w-4 h-4" /> Xuất Excel
        </Button>
      </div>

      <div className="flex flex-wrap items-center gap-3 rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 p-3 text-sm">
        <label className="flex items-center gap-1.5 font-semibold">
          Tháng
          <select className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2" value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5 font-semibold">
          Năm
          <select className="h-8 rounded border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2" value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {Array.from({ length: 6 }, (_, i) => now.getFullYear() - 4 + i).map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <MultiPick label="Phân xưởng" options={deptOptions} value={departments} onChange={setDepartments} />
        <MultiPick label="Chủng loại xe + hạng xe" options={vehicleOptions} value={vehicles} onChange={setVehicles} />
        <div className="inline-flex rounded-md overflow-hidden border border-gray-300 dark:border-gray-700" role="group" aria-label="Phân loại">
          {CLASS_OPTIONS.map((c) => (
            <button
              key={c.value}
              type="button"
              className={`h-8 px-3 text-sm ${classification === c.value ? "bg-blue-600 text-white font-semibold" : "bg-white dark:bg-gray-900 hover:bg-blue-50"}`}
              onClick={() => setClassification(c.value)}
            >
              {c.label}
            </button>
          ))}
        </div>
        <label className="flex items-center gap-1.5 cursor-pointer">
          <input type="checkbox" className="h-4 w-4 accent-blue-600" checked={showFuel} onChange={(e) => setShowFuel(e.target.checked)} />
          Hiện nhiên liệu
        </label>
        {q.isFetching && <Loader2 className="w-4 h-4 animate-spin text-gray-400" />}
      </div>

      <div className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm overflow-auto max-h-[75vh]">
        <p className="px-4 pt-3 text-center text-sm font-bold uppercase">
          Báo cáo quyết toán nhiên liệu, dầu nhờn, mỡ máy các phân xưởng vận tải — tháng {month} năm {year}
        </p>
        <table className="border-separate border-spacing-0 text-xs w-max min-w-full mt-2">
          <thead className="sticky top-0 z-10">
            <tr>
              <th rowSpan={3} className={th}>TT</th>
              <th rowSpan={3} className={th}>Các PXVT</th>
              <th rowSpan={3} className={th}>Loại xe</th>
              {showEarth && <th colSpan={3} className={th}>VẬN CHUYỂN ĐẤT</th>}
              {showCoal && <th colSpan={3} className={th}>VẬN CHUYỂN THAN</th>}
              <th rowSpan={3} className={th}>Tổng Tkm</th>
              {showFuel && <th colSpan={7} className={th}>NHIÊN LIỆU GIAI ĐOẠN</th>}
              <th rowSpan={3} className={th}>Ca xe</th>
            </tr>
            <tr>
              {showEarth && (
                <>
                  <th rowSpan={2} className={th}>Cung độ BQ (km)</th>
                  <th rowSpan={2} className={th}>m3</th>
                  <th rowSpan={2} className={th}>tkm</th>
                </>
              )}
              {showCoal && (
                <>
                  <th rowSpan={2} className={th}>Cung độ BQ (km)</th>
                  <th rowSpan={2} className={th}>tấn</th>
                  <th rowSpan={2} className={th}>tkm</th>
                </>
              )}
              {showFuel && (
                <>
                  <th rowSpan={2} className={th}>Tổng NLĐM hiện hành (lít)</th>
                  <th rowSpan={2} className={th}>Tổng NLĐM điều chỉnh (lít)</th>
                  <th rowSpan={2} className={th}>Lít/1000 tkm theo NLĐM</th>
                  <th colSpan={2} className={th}>Tổng NLTH</th>
                  <th colSpan={2} className={th}>SO SÁNH</th>
                </>
              )}
            </tr>
            <tr>
              {showFuel && (
                <>
                  <th className={th}>Thực hiện (lít)</th>
                  <th className={th}>Lít/1000 tkm</th>
                  <th className={th}>Tổng lượng (lít)</th>
                  <th className={th}>% ĐM</th>
                </>
              )}
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr><td colSpan={colCount + 2} className="py-10 text-center text-gray-500"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Đang tải…</td></tr>
            ) : q.isError ? (
              <tr><td colSpan={colCount + 2} className="py-10 text-center text-red-600">Không tải được báo cáo. Bấm làm mới trang để thử lại.</td></tr>
            ) : tree.depts.length === 0 ? (
              <tr><td colSpan={colCount + 2} className="py-10 text-center text-gray-500">Tháng {month}/{year} chưa có số liệu Thống kê sản lượng khớp bộ lọc.</td></tr>
            ) : (
              <>
                {tree.depts.map((d, i) => {
                  const dm = metricsOf(d.totals);
                  const cls = "font-bold bg-yellow-100 dark:bg-yellow-900/30";
                  return (
                    <React.Fragment key={d.deptCode || "none"}>
                      <tr>
                        <td className={`${td} text-center ${cls}`}>{i + 1}</td>
                        <td className={`${td} text-left ${cls}`}>{d.label}</td>
                        <td className={`${td} ${cls}`} />
                        {numCells(dm, d.totals, cls)}
                        {showFuel && <td className={`${td} ${cls}`}>{int(dm.actual)}</td>}
                        {tailCells(dm, cls)}
                      </tr>
                      {d.lines.map((l) => {
                        const lm = metricsOf(l.totals);
                        return (
                          <tr key={`${l.deptCode}|${l.vehicleKey}`} className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                            <td className={`${td} text-center`}>*</td>
                            <td className={`${td} text-left`}>{l.label}</td>
                            <td className={`${td} text-left`}>{l.vehicleKey}</td>
                            {numCells(lm, l.totals)}
                            {showFuel && (
                              <td className="border-r border-b border-gray-200 dark:border-gray-700 px-1 py-0.5">
                                <ActualInput line={l} onSave={onSave} />
                              </td>
                            )}
                            {tailCells(lm)}
                          </tr>
                        );
                      })}
                    </React.Fragment>
                  );
                })}
                {(() => {
                  const gm = metricsOf(tree.grand);
                  const cls = "font-bold bg-gray-100 dark:bg-gray-900";
                  return (
                    <tr>
                      <td className={`${td} ${cls}`} />
                      <td className={`${td} text-left ${cls}`}>CỘNG</td>
                      <td className={`${td} ${cls}`} />
                      {numCells(gm, tree.grand, cls)}
                      {showFuel && <td className={`${td} ${cls}`}>{int(gm.actual)}</td>}
                      {tailCells(gm, cls)}
                    </tr>
                  );
                })()}
              </>
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-gray-500">
        Số vận chuyển và NLĐM hiện hành lấy từ Thống kê sản lượng; NLĐM điều chỉnh hiện bằng NLĐM hiện hành. Số lít Thực hiện nhập tay ở từng dòng loại xe
        (dòng phân xưởng là tổng các loại xe đã nhập); So sánh = Thực hiện − NLĐM điều chỉnh; % ĐM = So sánh ÷ NLĐM điều chỉnh.
      </p>
    </div>
  );
}
