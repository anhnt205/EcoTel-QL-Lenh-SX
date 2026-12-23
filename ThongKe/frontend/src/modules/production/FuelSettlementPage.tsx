import React, { useEffect, useMemo, useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ChevronDown, Download, Loader2, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { downloadPlainWorkbook } from "@/lib/excelBook";
import { conveyorService } from "../report/conveyor/conveyorService";
import {
  buildTree, deleteManualRow, ensureManualDefaults, fetchSettlement, groupManual, grandWithManual, manualTotalsOf, metricsOf, parseLiters, saveActual, saveManualRow, vehicleKeysFor, typeOf, rankOf,
  type Classification, type ManualRow, type Metrics, type SettlementOption, type SettlementQuery, type SettlementTree, type VehicleLine,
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

const cellInput = "h-6 w-full rounded border border-gray-300 bg-white dark:bg-gray-900 px-1.5 text-xs outline-none focus:border-blue-500";

/** Ô số của dòng gõ tay: lưu khi rời ô / Enter; trống = xóa số; sai = báo lỗi và trả lại số cũ. */
function EditNum({ rowKey, value, onCommit, integer = false, width = 80 }: { rowKey: string; value: number | null; onCommit: (v: number | null) => void; integer?: boolean; width?: number }) {
  const show = (v: number | null) => (v == null ? "" : int(v));
  return (
    <input
      key={`${rowKey}|${value ?? ""}`}
      className={`${cellInput} text-right tabular-nums`}
      style={{ minWidth: width }}
      defaultValue={show(value)}
      inputMode="decimal"
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const next = parseLiters(e.currentTarget.value);
        if (Number.isNaN(next) || (integer && next != null && !Number.isInteger(next))) {
          toast.error(integer ? "Chỉ nhập số nguyên không âm." : "Chỉ nhập số không âm (vd 27.363 hoặc 210,5).");
          e.currentTarget.value = show(value);
          return;
        }
        if (next !== value) onCommit(next);
      }}
    />
  );
}

/** Ô chữ của dòng gõ tay (tên dòng / ghi chú). `required` = không cho để trống. */
function EditText({ rowKey, value, onCommit, placeholder, required = false }: { rowKey: string; value: string | null; onCommit: (v: string) => void; placeholder?: string; required?: boolean }) {
  return (
    <input
      key={`${rowKey}|${value ?? ""}`}
      className={`${cellInput} text-left`}
      defaultValue={value ?? ""}
      placeholder={placeholder}
      onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
      onBlur={(e) => {
        const next = e.currentTarget.value.trim();
        if (required && next === "") {
          toast.error("Tên dòng không được để trống.");
          e.currentTarget.value = value ?? "";
          return;
        }
        if (next !== (value ?? "")) onCommit(next);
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
  const [classification, setClassification] = useState<Classification>("");
  const [areaIds, setAreaIds] = useState<string[]>([]);
  const toIds = (v: string[]) => v.map(Number);
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const [types, setTypes] = useState<string[]>([]);
  const [ranks, setRanks] = useState<string[]>([]);
  const idOpts = (o?: { id: number; code: string | null; name: string | null }[]) => (o ?? []).map((x) => ({ value: String(x.id), label: x.name ?? x.code ?? String(x.id) }));
  const [showFuel, setShowFuel] = useState(true);

  // Danh sách loại xe có số liệu trong tháng không phụ thuộc bộ lọc → giữ lại để dựng ô chọn Chủng loại xe / Hạng xe mà không vòng lặp với truy vấn
  const [allOptions, setAllOptions] = useState<SettlementOption[]>([]);
  const vehicles = useMemo(() => vehicleKeysFor(allOptions, types, ranks), [allOptions, types, ranks]);
  const query: SettlementQuery = { year, month, departments, vehicles, classification, areaIds: toIds(areaIds) };
  const tripFiltered = areaIds.length > 0;
  const q = useQuery({
    queryKey: ["fuelSettlement", year, month, departments.join("|"), vehicles.join("|"), classification, areaIds.join("|")],
    queryFn: () => fetchSettlement(query),
  });
  // Tháng chưa có dòng gõ tay nào → máy chủ tạo sẵn các dòng mẫu (chỉ tên) để người dùng điền số; mỗi tháng thử một lần, lỗi quyền thì bỏ qua
  const seeded = useRef<Set<string>>(new Set());
  const paperRef = useRef<HTMLDivElement>(null); // tờ báo cáo — nút In
  useEffect(() => {
    const key = `${year}-${month}`;
    if (!q.data || q.data.manualRows.length > 0 || seeded.current.has(key)) return;
    seeded.current.add(key);
    ensureManualDefaults(year, month).then(async (created) => {
        if (created) await qc.invalidateQueries({ queryKey: ["fuelSettlement"] });
      }).catch(() => undefined);
  }, [q.data, year, month, qc]);
  useEffect(() => {
    if (q.data?.options) setAllOptions(q.data.options);
  }, [q.data?.options]);
  const tree: SettlementTree = useMemo(() => buildTree(q.data?.rows ?? []), [q.data]);
  // Khối gõ tay PXVT6 / Đội xe VP không thuộc đơn vị / loại xe / Đất–Than nào → chỉ hiện (và chỉ cộng vào CỘNG) khi KHÔNG lọc
  const manualVisible = departments.length === 0 && vehicles.length === 0 && classification === "" && !tripFiltered;
  const sections = useMemo(() => groupManual(q.data?.manualRows ?? []), [q.data]);
  const grand = useMemo(() => (manualVisible ? grandWithManual(tree.grand, sections) : tree.grand), [manualVisible, tree.grand, sections]);

  const deptOptions = useMemo(() => {
    const seen = new Map<string, string>();
    for (const o of q.data?.options ?? []) if (!seen.has(o.deptCode)) seen.set(o.deptCode, o.deptName || "(Chưa gán đơn vị)");
    return [...seen].map(([value, label]) => ({ value, label }));
  }, [q.data]);
  const typeOptions = useMemo(() => [...new Set(allOptions.map(typeOf))].map((v) => ({ value: v, label: v })), [allOptions]);
  const rankOptions = useMemo(() => [...new Set(allOptions.map(rankOf))].sort().map((v) => ({ value: v, label: v })), [allOptions]);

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

  const reload = () => qc.invalidateQueries({ queryKey: ["fuelSettlement"] });
  const errMsg = (err: unknown) => (err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ");
  const onSaveManual = async (row: ManualRow) => {
    try {
      await saveManualRow(year, month, row);
    } catch (err) {
      toast.error(`Không lưu được: ${errMsg(err)}`);
    }
    await reload();
  };
  const onAddManual = async (section: string, existing: ManualRow[]) => {
    try {
      await saveManualRow(year, month, {
        id: null, section, sortNo: existing.reduce((m, r) => Math.max(m, r.sortNo), 0) + 1, name: "Dòng mới", note: null,
        kmPv: null, pumpHours: null, engineHours: null, fuelNorm: null, actualLiters: null, shiftVehicles: null, petrol: false,
      });
    } catch (err) {
      toast.error(`Không thêm được: ${errMsg(err)}`);
    }
    await reload();
  };
  const onDeleteManual = async (row: ManualRow) => {
    if (row.id == null || !window.confirm(`Xóa dòng «${row.name}» của tháng ${month}/${year}?`)) return;
    try {
      await deleteManualRow(row.id);
    } catch (err) {
      toast.error(`Không xóa được: ${errMsg(err)}`);
    }
    await reload();
  };

  const showEarth = classification !== "COAL";
  const showCoal = classification !== "EARTH";

  const exportExcel = async () => {
    const rows: (string | number | null)[][] = [];
    const push = (tt: string, name: string, key: string, m: Metrics, t: SettlementTree["grand"]) =>
      rows.push([
        tt, name, key,
        m.earthKmBq, t.earthM3, t.earthTkm, m.coalKmBq, t.coalTon, t.coalTkm, m.totalTkm,
        m.fuelNorm, m.fuelAdjusted, m.normPer1000, m.actual, m.actualPer1000, m.diff, m.diffPct,
      ]);
    tree.depts.forEach((d, i) => {
      push(String(i + 1), d.label, "", metricsOf(d.totals), d.totals);
      for (const l of d.lines) push("*", l.label, l.vehicleKey, metricsOf(l.totals), l.totals);
    });
    if (manualVisible) {
      push("", "CỘNG CÁC PXVT CHÍNH", "", metricsOf(tree.grand), tree.grand);
      for (const s of sections) {
        if (!s.rows.length) continue;
        const sm = metricsOf(s.totals);
        rows.push(["*", s.section, "", null, null, null, null, null, null, null, sm.fuelNorm, sm.fuelAdjusted, null, sm.actual, null, sm.diff, sm.diffPct]);
        for (const r of s.rows) {
          const m = metricsOf(manualTotalsOf(r));
          // Km tưới nước / Giờ bơm / Giờ nổ máy đặt ở 3 cột "Than" như báo cáo mẫu
          rows.push(["-", r.name, r.note ?? "", null, null, null, r.kmPv, r.pumpHours, r.engineHours, null, m.fuelNorm, m.fuelAdjusted, null, m.actual, null, m.diff, m.diffPct]);
        }
      }
    }
    push("", "CỘNG", "", metricsOf(grand), grand);
    const cls = CLASS_OPTIONS.find((c) => c.value === classification)?.label ?? "";
    await downloadPlainWorkbook(`quyet-toan-nhien-lieu-${year}-${String(month).padStart(2, "0")}.xlsx`, [
      {
        name: `Tháng ${month}-${year}`,
        headers: [
          "TT", "Các PXVT", "Loại xe",
          "Vận chuyển đất: Cung độ BQ (Km)", "Vận chuyển đất: m3", "Vận chuyển đất: tkm", "Vận chuyển than: Cung độ BQ (Km)", "Vận chuyển than: tấn", "Vận chuyển than: tkm", "Tổng Tkm",
          "Nhiên liệu: Tổng NLĐM hiện hành (lít)", "Nhiên liệu: Tổng NLĐM điều chỉnh (lít)", "Nhiên liệu: Lít/1000 tkm theo NLĐM", "Tổng NLTH: Thực hiện (lít)", "Tổng NLTH: Lít/1000 tkm",
          "So sánh: Tổng lượng (lít)", "So sánh: % ĐM",
        ],
        rows,
        widths: [6, 34, 18, 14, 14, 16, 14, 12, 14, 16, 16, 16, 14, 16, 14, 14, 10],
        freezeCols: 3,
      },
      {
        name: "Bộ lọc",
        lines: [
          ["Báo cáo quyết toán nhiên liệu các phân xưởng vận tải", `Tháng ${month}/${year}`],
          ["Phân loại", cls],
          ["Đơn vị", departments.length ? departments.join(", ") : "Tất cả"],
          ["Khu vực xúc", areaIds.length ? areaIds.map((id) => sourceOpts.data?.excavationAreas.find((a) => String(a.id) === id)?.name ?? id).join(", ") : "Tất cả"],
          ["Chủng loại xe", types.length ? types.join(", ") : "Tất cả"],
          ["Hạng xe", ranks.length ? ranks.join(", ") : "Tất cả"],
        ],
      },
    ]);
  };

  const th = "border-r border-b border-gray-500 dark:border-gray-600 px-2 py-1 text-center font-bold bg-white dark:bg-gray-900 whitespace-normal leading-tight";
  const td = "border-r border-b border-gray-400 dark:border-gray-700 px-2 py-1 text-right tabular-nums whitespace-nowrap";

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
    </>
  );

  const colCount = 3 + (showEarth ? 3 : 0) + (showCoal ? 3 : 0) + 1 + (showFuel ? 7 : 0);

  return (
    <div className="p-6 space-y-4 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">Báo cáo quyết toán nhiên liệu các phân xưởng vận tải</h1>
        <Button variant="outline" size="sm" className="h-8 gap-1.5 ml-auto" onClick={() => void exportExcel()} disabled={!tree.depts.length}>
          <Download className="w-4 h-4" /> Xuất Excel
        </Button>
        <PrintButton target={paperRef} title={`Quyết toán nhiên liệu tháng ${month}-${year}`} disabled={!tree.depts.length} />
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
        <MultiPick label="Khu vực xúc" options={idOpts(sourceOpts.data?.excavationAreas)} value={areaIds} onChange={setAreaIds} />
        <MultiPick label="Đơn vị" options={deptOptions} value={departments} onChange={setDepartments} />
        <MultiPick label="Chủng loại xe" options={typeOptions} value={types} onChange={setTypes} />
        <MultiPick label="Hạng xe" options={rankOptions} value={ranks} onChange={setRanks} />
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

      <div ref={paperRef} className="rounded-xl border border-gray-200 dark:border-gray-800 bg-white dark:bg-gray-900 shadow-sm overflow-auto max-h-[75vh]">
        {/* Đầu báo cáo theo mẫu: quốc hiệu bên phải, tên đơn vị bên trái, tiêu đề ở giữa */}
        <div className="flex justify-between gap-6 px-6 pt-4 text-center text-sm font-serif">
          <div className="leading-snug">
            <div>TẬP ĐOÀN CÔNG NGHIỆP</div>
            <div>THAN - KHOÁNG SẢN VIỆT NAM</div>
            <div className="font-bold">CÔNG TY CỔ PHẦN THAN CAO SƠN-TKV</div>
            <div>Số: ……/BC-TCS-KT</div>
          </div>
          <div className="leading-snug">
            <div className="font-bold">CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM</div>
            <div className="font-bold">Độc lập - Tự do - Hạnh phúc</div>
            <div className="italic">Cửa Ông, ngày …… tháng …… năm {year}</div>
          </div>
        </div>
        <p className="px-4 pt-3 text-center text-sm font-bold uppercase font-serif">
          Báo cáo quyết toán nhiên liệu, dầu nhờn, mỡ máy các phân xưởng vận tải - tháng {month} năm {year}
        </p>
        <table className="border-separate border-spacing-0 text-xs w-max min-w-full mt-2 border-t border-l border-gray-500">
          <thead className="sticky top-0 z-10">
            <tr>
              <th rowSpan={4} className={th}>TT</th>
              <th rowSpan={4} className={th}>Các PXVT</th>
              <th rowSpan={4} className={th}>Loại xe</th>
              <th colSpan={colCount - 3} className={th}>TỔNG SỐ</th>
            </tr>
            <tr>
              {showEarth && <th colSpan={3} className={th}>VẬN CHUYỂN ĐẤT</th>}
              {showCoal && <th colSpan={3} className={th}>VẬN CHUYỂN THAN</th>}
              <th rowSpan={3} className={th}>Tổng Tkm</th>
              {showFuel && <th colSpan={7} className={th}>NHIÊN LIỆU</th>}
            </tr>
            <tr>
              {showEarth && (
                <>
                  <th rowSpan={2} className={th}>Cung độ BQ (Km)</th>
                  <th rowSpan={2} className={th}>m3</th>
                  <th rowSpan={2} className={th}>tkm</th>
                </>
              )}
              {showCoal && (
                <>
                  <th rowSpan={2} className={th}>Cung độ BQ (Km)</th>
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
            {/* hàng đánh số cột như bảng mẫu */}
            <tr>
              <th className={`${th} font-normal italic`} />
              <th className={`${th} font-normal italic`}>1</th>
              <th className={`${th} font-normal italic`}>2</th>
              {showEarth && ["3", "4", "5"].map((n) => <th key={n} className={`${th} font-normal italic`}>{n}</th>)}
              {showCoal && ["6", "7", "8"].map((n) => <th key={n} className={`${th} font-normal italic`}>{n}</th>)}
              <th className={`${th} font-normal italic`}>9=5+8</th>
              {showFuel && ["10", "11", "12", "13", "14", "15=13-11", "16=15/11"].map((n) => <th key={n} className={`${th} font-normal italic`}>{n}</th>)}
            </tr>
          </thead>
          <tbody>
            {q.isLoading ? (
              <tr><td colSpan={colCount} className="py-10 text-center text-gray-500"><Loader2 className="w-4 h-4 animate-spin inline mr-2" />Đang tải…</td></tr>
            ) : q.isError ? (
              <tr><td colSpan={colCount} className="py-10 text-center text-red-600">Không tải được báo cáo. Bấm làm mới trang để thử lại.</td></tr>
            ) : tree.depts.length === 0 ? (
              <tr><td colSpan={colCount} className="py-10 text-center text-gray-500">Tháng {month}/{year} chưa có số liệu Thống kê sản lượng khớp bộ lọc.</td></tr>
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
                {manualVisible && (() => {
                  const mm = metricsOf(tree.grand);
                  const cls = "font-bold bg-gray-100 dark:bg-gray-900";
                  const blank = `${td} bg-gray-50/60 dark:bg-gray-900`;
                  const cellTd = "border-r border-b border-gray-400 dark:border-gray-700 px-1 py-0.5";
                  return (
                    <>
                      <tr>
                        <td className={`${td} ${cls}`} />
                        <td className={`${td} text-left ${cls}`}>CỘNG CÁC PXVT CHÍNH</td>
                        <td className={`${td} ${cls}`} />
                        {numCells(mm, tree.grand, cls)}
                        {showFuel && <td className={`${td} ${cls}`}>{int(mm.actual)}</td>}
                        {tailCells(mm, cls)}
                      </tr>
                      {/* Khối GÕ TAY theo báo cáo mẫu: dòng nhóm (PXVT6:, Đội xe VP) mang tiêu đề Km / Giờ bơm / Giờ nổ máy ở 3 cột Than */}
                      {sections.map((s) => {
                        const sm = metricsOf(s.totals);
                        const sc = "font-bold";
                        const head = `${td} ${sc} text-center whitespace-normal leading-tight`;
                        return (
                          <React.Fragment key={s.section}>
                            <tr>
                              <td className={`${td} text-center ${sc}`}>*</td>
                              <td className={`${td} text-left ${sc}`}>{s.section}:</td>
                              <td className={`${td} ${sc}`} />
                              <td colSpan={3} className={`${td} ${sc}`} />
                              <td className={head}>Km tưới nước, phục vụ</td>
                              <td className={head}>Giờ bơm, phục vụ</td>
                              <td className={head}>Giờ nổ máy</td>
                              <td className={`${td} ${sc}`} />
                              {showFuel && (
                                <>
                                  <td className={`${td} ${sc}`}>{s.rows.length ? int(sm.fuelNorm) : ""}</td>
                                  <td className={`${td} ${sc}`}>{s.rows.length ? int(sm.fuelAdjusted) : ""}</td>
                                  <td className={`${td} ${sc}`} />
                                  <td className={`${td} ${sc}`}>{int(sm.actual)}</td>
                                  <td className={`${td} ${sc}`} />
                                  <td className={`${td} ${sc} ${sm.diff != null && sm.diff < 0 ? "text-red-600" : ""}`}>{int(sm.diff)}</td>
                                  <td className={`${td} ${sc}`}>{pct(sm.diffPct)}</td>
                                </>
                              )}
                            </tr>
                            {s.rows.map((r) => {
                              const m = metricsOf(manualTotalsOf(r));
                              const rk = `m${r.id}`;
                              const save = (patch: Partial<ManualRow>) => void onSaveManual({ ...r, ...patch });
                              return (
                                <tr key={rk} className="hover:bg-blue-50/40 dark:hover:bg-blue-950/20">
                                  <td className={`${cellTd} text-center`}>
                                    <div className="flex items-center justify-center gap-1">
                                      <span>-</span>
                                      <button type="button" className="text-gray-400 hover:text-red-600" title="Xóa dòng" onClick={() => void onDeleteManual(r)}>
                                        <Trash2 className="w-3.5 h-3.5" />
                                      </button>
                                    </div>
                                  </td>
                                  <td className={cellTd}><EditText rowKey={`${rk}n`} value={r.name} required onCommit={(v) => save({ name: v })} /></td>
                                  <td className={cellTd}>
                                    <div className="flex items-center gap-1">
                                      <EditText rowKey={`${rk}t`} value={r.note} placeholder="ghi chú" onCommit={(v) => save({ note: v === "" ? null : v })} />
                                      <label className="inline-flex items-center gap-0.5 text-[10px] text-gray-500 cursor-pointer whitespace-nowrap" title="Xe chạy xăng: lít không cộng vào tổng nhóm (vẫn cộng vào CỘNG cuối)">
                                        <input type="checkbox" className="h-3 w-3 accent-blue-600" checked={r.petrol} onChange={(e) => save({ petrol: e.target.checked })} />
                                        xăng
                                      </label>
                                    </div>
                                  </td>
                                  <td colSpan={3} className={blank} />
                                  <td className={cellTd}><EditNum rowKey={`${rk}k`} value={r.kmPv} onCommit={(v) => save({ kmPv: v })} /></td>
                                  <td className={cellTd}><EditNum rowKey={`${rk}p`} value={r.pumpHours} onCommit={(v) => save({ pumpHours: v })} /></td>
                                  <td className={cellTd}><EditNum rowKey={`${rk}e`} value={r.engineHours} onCommit={(v) => save({ engineHours: v })} /></td>
                                  <td className={blank} />
                                  {showFuel && (
                                    <>
                                      <td className={cellTd}><EditNum rowKey={`${rk}f`} value={r.fuelNorm} onCommit={(v) => save({ fuelNorm: v })} /></td>
                                      <td className={td}>{r.fuelNorm == null ? "" : int(m.fuelAdjusted)}</td>
                                      <td className={blank} />
                                      <td className={cellTd}><EditNum rowKey={`${rk}a`} value={r.actualLiters} onCommit={(v) => save({ actualLiters: v })} /></td>
                                      <td className={blank} />
                                      <td className={`${td} ${m.diff != null && m.diff < 0 ? "text-red-600" : ""}`}>{int(m.diff)}</td>
                                      <td className={`${td} ${m.diffPct != null && m.diffPct < 0 ? "text-red-600" : ""}`}>{pct(m.diffPct)}</td>
                                    </>
                                  )}
                                </tr>
                              );
                            })}
                            <tr data-no-print>
                              <td colSpan={colCount} className="border-r border-b border-gray-400 dark:border-gray-700 px-2 py-0.5 text-left">
                                <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline" onClick={() => void onAddManual(s.section, s.rows)}>
                                  <Plus className="w-3.5 h-3.5" /> Thêm dòng vào {s.section}
                                </button>
                              </td>
                            </tr>
                          </React.Fragment>
                        );
                      })}
                    </>
                  );
                })()}
                {(() => {
                  // như báo cáo mẫu: Lít/1000 tkm của dòng CỘNG tính trên phần vận chuyển (khối gõ tay không có tkm nên không đưa vào mẫu số)
                  const main = metricsOf(tree.grand);
                  const gm = { ...metricsOf(grand), normPer1000: main.normPer1000, actualPer1000: main.actualPer1000 };
                  const cls = "font-bold bg-gray-100 dark:bg-gray-900";
                  return (
                    <tr>
                      <td className={`${td} ${cls}`} />
                      <td className={`${td} text-left ${cls}`}>CỘNG</td>
                      <td className={`${td} ${cls}`} />
                      {numCells(gm, grand, cls)}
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
