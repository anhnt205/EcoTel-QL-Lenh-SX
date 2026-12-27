import { useQuery } from "@tanstack/react-query";
import { Download, Maximize2, Minimize2 } from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { conveyorService } from "../conveyor/conveyorService";
import AddPicker from "../conveyor/AddPicker";
import { ValueFilter } from "../conveyor/DynamicFilterBar";
import { usePivotFields } from "../conveyor/pivotFields";
import { DYNAMIC_HIDDEN_DIMS } from "../conveyor/dynamicLogic";
import { buildCross, crossDims, CROSS_SPECS, EXCAVATOR_SUMMARY_HEAD, excavatorSummary, fmtCross, headerRows, toLines, type CrossRow, type CrossTable, type ExcavatorSummaryRow } from "./crossForm";
import { KT_SPECS } from "./ktForms";
import { defaultHolidays, parseDays } from "./b4";
import { Daily3aHeading, Daily3aTable, daily3aTitle, exportDaily3a } from "./Pxvt03Table";
import type { Worksheet } from "exceljs";
import { applyBodyFonts, MODERATE_MARGINS, writeExcelHeading } from "@/lib/paperHeading";
import { FormHeading } from "@/components/common/PaperHeading";

const TD = "border border-black px-1.5 py-0.5";
const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";

/** Khối người ký ở cuối biểu: các chức danh dàn đều, dòng "(Ký, ghi rõ họ tên)". */
export function Signers({ names }: { names: string[] }) {
  return (
    <div className="mt-6 grid gap-4 text-center" style={{ gridTemplateColumns: `repeat(${names.length}, minmax(0, 1fr))` }}>
      {names.map((n) => (
        <div key={n} data-sign-slot={n}>
          <div className="font-bold">{n}</div>
          <div className="italic">(Ký, ghi rõ họ tên)</div>
          <div data-sign-name className="min-h-6 pt-12 font-bold" />
        </div>
      ))}
    </div>
  );
}

/** Đầu tờ chuẩn (Tập đoàn / Công ty / Quốc hiệu / tiêu đề / kỳ) — dùng chung, xem components/common/PaperHeading.tsx. */
export { FormHeading };

/** Kiểu dòng: tổng (vàng, đậm), mục / nhóm (đậm), trong đó (nghiêng). */
const ROW_CLASS: Record<CrossRow["kind"], string> = {
  total: "bg-amber-50 font-bold",
  section: "bg-slate-100 font-bold",
  group: "bg-slate-50 font-bold",
  row: "",
  note: "italic",
};

/** Tờ B4: mục đậm, dòng con nghiêng, không tô nền mục (như tờ lương). */
const B4_ROW_CLASS: Record<CrossRow["kind"], string> = {
  total: "bg-amber-50 font-bold",
  section: "font-bold",
  group: "font-bold",
  row: "italic",
  note: "italic",
};

/** Số lẻ khi hiện từng cột của bảng tổng hợp theo máy xúc: chuyến, m3, tkm đất, tấn, tkm than, tổng tkm. */
const SUMMARY_SCALE = [0, 0, 0, 0, 0, 0];

/**
 * Ghi MỘT bảng chéo vào sheet: tiêu đề 3 tầng (TT + tên dòng gộp dọc 3 ô, các cột số theo headerRows) rồi các dòng số liệu, kẻ khung đủ n ô.
 * Trả các dòng tiêu đề (để đặt cỡ chữ). Dùng chung cho biểu một bảng (exportCross) và biên bản nhiều bảng (NtDocPaper).
 */
export function writeCrossTable(ws: Worksheet, table: CrossTable, rowLabel: string, n: number, side?: [string, string], noTT = false, zeroDash = false): number[] {
  // cột chữ đầu dòng: TT | tên dòng, TT | trước | tên dòng | sau (5A / 6A), hoặc chỉ tên dòng (B4)
  const labels = side ? ["TT", side[0], rowLabel, side[1]] : noTT ? [rowLabel] : ["TT", rowLabel];
  const lead = labels.length;
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  const start = ws.rowCount + 1;
  const heads = headerRows(table.columns);
  const headRows = [start, start + 1, start + 2];
  const taken = new Set<string>();
  heads.forEach((row, ri) => {
    let c = lead + 1;
    for (const cell of row) {
      while (taken.has(`${ri}:${c}`)) c++;
      const r = start + ri;
      ws.getCell(r, c).value = cell.text;
      if (cell.colSpan > 1 || cell.rowSpan > 1) ws.mergeCells(r, c, r + cell.rowSpan - 1, c + cell.colSpan - 1);
      for (let dr = 0; dr < cell.rowSpan; dr++) for (let dc = 0; dc < cell.colSpan; dc++) taken.add(`${ri + dr}:${c + dc}`);
      c += cell.colSpan;
    }
  });
  labels.forEach((text, i) => {
    ws.getCell(start, i + 1).value = text;
    ws.mergeCells(start, i + 1, start + 2, i + 1);
  });
  for (let r = start; r < start + 3; r++)
    for (let c = 1; c <= n; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = border;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } };
    }
  for (const row of table.rows) {
    const texts = side ? [row.no, row.before ?? "", row.label, row.after ?? ""] : noTT ? [row.label] : [row.no, row.label];
    // dòng "Cộng" của tờ B4 chỉ ghi một ô: không điền "-" vào các ô còn lại
    const empty = zeroDash && row.kind !== "total" ? "-" : null;
    const r = ws.addRow([...texts, ...row.cells.map((v) => (v === null || v === 0 ? empty : v))]);
    // kẻ khung đủ n ô: eachCell bỏ qua các ô trống ở cuối dòng nên trước đây mất đường kẻ / cột trống bên phải
    for (let c = 1; c <= n; c++) {
      const cell = r.getCell(c);
      cell.border = border;
      if (c > lead) {
        cell.numFmt = (table.columns[c - lead - 1]?.scale ?? 0) > 0 ? "#,##0.000" : "#,##0";
        if (cell.value === "-") cell.alignment = { horizontal: "right" };
      }
    }
    if (row.kind === "note") r.font = { italic: true };
    else if (row.kind !== "row") r.font = { bold: true };
  }
  return headRows;
}

async function exportCross(table: CrossTable, title: string, period: string, unit: string, rowLabel: string, signers: string[], file: string, formCode?: string, summary: ExcavatorSummaryRow[] = [], preamble?: string, side?: [string, string], b4?: boolean) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Biểu", { pageSetup: { margins: MODERATE_MARGINS } });
  const lead = side ? 4 : b4 ? 1 : 2;
  const n = lead + table.columns.length;
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  if (b4) {
    // đầu tờ đúng mẫu lương: công ty + phân xưởng bên trái, tiêu đề + tháng bên phải
    const split = Math.min(4, n - 1);
    const lines: [string, string][] = [["CÔNG TY CỔ PHẦN THAN CAO SƠN- TKV", title], [unit, period]];
    lines.forEach(([left, right], i) => {
      ws.getCell(i + 1, 1).value = left;
      ws.getCell(i + 1, split + 1).value = right;
      ws.mergeCells(i + 1, 1, i + 1, split);
      ws.mergeCells(i + 1, split + 1, i + 1, n);
      for (const c of [1, split + 1]) {
        ws.getCell(i + 1, c).alignment = { horizontal: "center" };
        ws.getCell(i + 1, c).font = i === 0 ? { bold: true, size: c === 1 ? 12 : 16 } : { italic: c !== 1, underline: c === 1, bold: true };
      }
    });
    ws.addRow([]);
  } else writeExcelHeading(ws, n, { unit, formCode, title, period });
  const bodyFrom = ws.rowCount + 1;
  const headRows: number[] = [];
  if (preamble) {
    const pr = ws.addRow([`* ${preamble}`]);
    ws.mergeCells(pr.number, 1, pr.number, n);
    pr.getCell(1).font = { italic: true };
    pr.getCell(1).alignment = { wrapText: true, vertical: "top" };
    pr.height = 32;
  }
  headRows.push(...writeCrossTable(ws, table, rowLabel, n, side, b4, b4));
  if (summary.length) {
    ws.addRow([]);
    const hr = ws.addRow(["", "Tổng hợp theo máy xúc", ...EXCAVATOR_SUMMARY_HEAD]);
    hr.font = { bold: true };
    headRows.push(hr.number);
    for (let c = 2; c <= 2 + EXCAVATOR_SUMMARY_HEAD.length; c++) { const cell = hr.getCell(c); cell.border = border; cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } }; }
    for (const s of summary) {
      const r = ws.addRow(["", s.label, ...s.cells.map((v) => (v ? v : null))]);
      for (let c = 2; c <= 2 + EXCAVATOR_SUMMARY_HEAD.length; c++) { const cell = r.getCell(c); cell.border = border; if (c > 2) cell.numFmt = SUMMARY_SCALE[c - 3] > 0 ? "#,##0.000" : "#,##0"; }
      if (s.total) r.font = { bold: true };
    }
  }
  ws.addRow([]);
  const sr = ws.addRow(signers.map((s) => s));
  sr.font = { bold: true };
  ws.getColumn(2).width = side ? 12 : 22;
  for (let c = 3; c <= n; c++) ws.getColumn(c).width = 12;
  if (b4) {
    ws.getColumn(1).width = 34;
    ws.getColumn(2).width = 12;
  }
  if (side) ws.getColumn(3).width = 30;
  applyBodyFonts(ws, bodyFrom, headRows);
  await saveWorkbook(wb, file);
}

/** Một biểu mẫu giấy dựng trên kết quả tính sản lượng (02A, 5a, 6a, 04B): chọn kỳ, đơn vị, ca (và ngày với biểu ngày). */
export default function CrossFormPaper({ specId, defaultUnit = "" }: { specId: string; defaultUnit?: string }) {
  const baseSpec = CROSS_SPECS[specId] ?? KT_SPECS[specId];
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [day, setDay] = useState("");
  const [unit, setUnit] = useState(defaultUnit);
  const [shift, setShift] = useState("");
  // ngày lễ trong tháng (biểu B4 tách khối riêng): null = theo lịch dương cố định của tháng đang chọn
  const [holidayText, setHolidayText] = useState<string | null>(null);
  const holidays = holidayText ?? defaultHolidays(month).join(", ");
  const spec = useMemo(() => baseSpec.configure?.({ unit, holidays: parseDays(holidays) }) ?? baseSpec, [baseSpec, unit, holidays]);
  const fixed = useMemo(() => spec.fixedFilters ?? {}, [spec]);
  // trường lọc thêm kiểu "báo cáo động" (2026-12-21): id trường → các giá trị lấy vào biểu; mảng rỗng = vừa thêm, chưa lọc
  const [extra, setExtra] = useState<Record<string, string[]>>({});
  const pivotFields = usePivotFields();
  const taken = useMemo(() => new Set([spec.unitDim, "shift", "day", ...Object.keys(spec.fixedFilters ?? {})]), [spec]);
  const addable = (pivotFields?.dims ?? []).filter((d) => !taken.has(d.id) && !(d.id in extra) && !DYNAMIC_HIDDEN_DIMS.includes(d.id)); // chủng loại hàng lọc theo mã
  const extraCfg = useMemo(() => ({ rows: [], measures: [], filters: extra }), [extra]);

  const units = useQuery({
    queryKey: ["stat-form-values", spec.unitDim, year, month, fixed],
    queryFn: () => conveyorService.dynamicValues(year, month, spec.unitDim, fixed),
    staleTime: 60_000,
  });
  const shifts = useQuery({
    queryKey: ["stat-form-values", "shift", year, month],
    queryFn: () => conveyorService.dynamicValues(year, month, "shift"),
    staleTime: 60_000,
  });
  // biểu chỉ xem từng ngày (03A): các ngày có số liệu trong tháng, mặc định ngày gần nhất
  const days = useQuery({
    queryKey: ["stat-form-values", "day", year, month, fixed],
    queryFn: () => conveyorService.dynamicValues(year, month, "day", fixed),
    enabled: !!spec.dayOnly,
    staleTime: 60_000,
  });
  const dataDays = useMemo(() => (days.data ?? []).map(Number).filter((d) => d > 0).sort((a, b) => a - b), [days.data]);
  const effDay = spec.dayOnly ? day || (dataDays.length ? String(dataDays[dataDays.length - 1]) : "") : day;
  const waitDay = !!spec.dayOnly && !effDay;
  const filters = useMemo(() => {
    const f: Record<string, string[]> = { ...fixed };
    for (const [id, vals] of Object.entries(extra)) if (vals.length) f[id] = vals;
    if (unit) f[spec.unitDim] = [unit];
    if (shift) f.shift = [shift];
    if (spec.daily && effDay) f.day = [effDay];
    return f;
  }, [fixed, unit, shift, effDay, spec, extra]);
  const rows = useQuery({
    queryKey: ["stat-form-rows", spec.id, year, month, filters],
    queryFn: () => conveyorService.dynamicRows(year, month, { rows: crossDims(spec), filters, measures: spec.measures }),
    enabled: !waitDay,
    staleTime: 30_000,
  });
  // danh mục chủng loại hàng: tên → mã, để biểu hiện chủng loại hàng theo mã (2026-12-23)
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const cargoCodes = useMemo(() => {
    const m: Record<string, string> = {};
    for (const t of sourceOpts.data?.cargoTypes ?? []) if (t.name && t.code) m[t.name.trim()] = t.code.trim();
    return m;
  }, [sourceOpts.data]);
  const { table, summary } = useMemo(() => {
    const { lines, truncated } = toLines(spec, rows.data ?? []);
    return { table: buildCross(spec, lines, truncated, cargoCodes), summary: spec.excavatorSummary ? excavatorSummary(lines) : [] };
  }, [spec, rows.data, cargoCodes]);
  const heads = useMemo(() => headerRows(table.columns), [table.columns]);

  const unitText = unit || "Tất cả";
  const is3a = spec.paper === "daily3a";
  const title3a = daily3aTitle(effDay, month, year, shift);
  const isB4 = spec.paper === "b4";
  const b4Unit = `Phân xưởng vận tải : ${unit ? unit.replace(/^PXVT/i, "") : "Tất cả"}`;
  const b4Period = `Tháng ${month} năm ${year}${shift ? ` — Ca ${shift}` : ""}`;
  const period = spec.daily && effDay ? `Ngày ${pad(Number(effDay))} tháng ${pad(month)} năm ${year}` : `THÁNG ${pad(month)} NĂM ${year}`;
  const periodLine = shift ? `${period} — Ca ${shift}` : period;
  const lastDay = new Date(year, month, 0).getDate();
  const width = Math.max(760, (spec.sideColumns ? 480 : isB4 ? 320 : 260) + table.columns.length * 84);
  // bảng rộng hơn khung: cho thu nhỏ vừa khung để không phải kéo ngang mới thấy các cột bên phải
  const boxRef = useRef<HTMLDivElement>(null);
  const paperRef = useRef<HTMLDivElement>(null); // tờ biểu — nút In
  const [boxW, setBoxW] = useState(0);
  const [fit, setFit] = useState(false);
  useEffect(() => {
    const el = boxRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => setBoxW(el.clientWidth));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  const tooWide = boxW > 0 && width > boxW - 32;
  const zoom = fit && tooWide ? Math.max(0.3, (boxW - 32) / width) : 1;

  const summaryBlock = summary.length > 0 && (
            <table className="mt-4 border-collapse">
              <thead>
                <tr>
                  <th className={`${TD} text-[14pt] min-w-[170px] bg-[#dbe5f1] text-left`}>Tổng hợp theo máy xúc</th>
                  {EXCAVATOR_SUMMARY_HEAD.map((h) => <th key={h} className={`${TD} text-[14pt] min-w-[90px] bg-[#dbe5f1] text-center`}>{h}</th>)}
                </tr>
              </thead>
              <tbody>
                {summary.map((s) => (
                  <tr key={s.label} className={s.total ? "bg-amber-50 font-bold" : ""}>
                    <td className={TD}>{s.label}</td>
                    {s.cells.map((v, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmtCross(v, SUMMARY_SCALE[j])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          );

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Năm
          <select className={SEL} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Tháng
          <select className={SEL} value={month} onChange={(e) => { setMonth(Number(e.target.value)); setDay(""); setHolidayText(null); }}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        {spec.daily && (
          <label className="flex items-center gap-1">Ngày
            <select className={SEL} value={effDay} onChange={(e) => setDay(e.target.value)}>
              {!spec.dayOnly ? <option value="">Cả tháng</option> : !dataDays.length && <option value="">{days.isLoading ? "…" : "Không có"}</option>}
              {(spec.dayOnly ? dataDays.map(String) : Array.from({ length: lastDay }, (_, i) => String(i + 1))).map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-1">{spec.unitLabel}
          <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Tất cả</option>
            {(units.data ?? []).filter(Boolean).map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Ca
          <select className={SEL} value={shift} onChange={(e) => setShift(e.target.value)}>
            <option value="">Tất cả</option>
            {(shifts.data ?? []).filter(Boolean).map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        {spec.configure && (
          <label className="flex items-center gap-1" title="Ngày lễ trong tháng — tách thành khối riêng. Lễ âm lịch hoặc nghỉ bù thì gõ thêm, vd 1, 2">Ngày lễ
            <input className={`${SEL} w-24`} value={holidays} placeholder="không có" onChange={(e) => setHolidayText(e.target.value)} />
          </label>
        )}
        {Object.keys(extra).map((id) => (
          <ValueFilter key={id} id={id} label={pivotFields?.dims.find((d) => d.id === id)?.label ?? id} cfg={extraCfg} year={year} month={month} set={setExtra} keepEmpty onRemove={() => setExtra(({ [id]: _drop, ...rest }) => rest)} />
        ))}
        <AddPicker label="Lọc thêm theo trường khác" searchHint="Tìm trường…" options={addable} onAdd={(ids) => setExtra((e) => ({ ...e, ...Object.fromEntries(ids.map((id) => [id, [] as string[]])) }))} />
        {tooWide && (
          <Button size="sm" variant="outline" className="ml-auto" onClick={() => setFit((f) => !f)} title="Thu nhỏ cả tờ biểu cho vừa khung, thấy đủ các cột">
            {fit ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />} {fit ? "Cỡ thật" : "Vừa khung"}
          </Button>
        )}
        <Button
          size="sm"
          variant="outline"
          className={tooWide ? "" : "ml-auto"}
          disabled={!table.rows.length}
          onClick={() => {
            const file = `${spec.id}_${unit || "tat-ca"}_T${pad(month)}-${year}.xlsx`;
            if (is3a) void exportDaily3a(table, { unit: unitText, formCode: spec.formCode, title: title3a }, spec.footnote ?? "", spec.signers, summary, `${spec.id}_${unit || "tat-ca"}_${pad(Number(effDay))}-${pad(month)}-${year}.xlsx`);
            else void exportCross(table, spec.title, isB4 ? b4Period : periodLine, isB4 ? b4Unit : unitText, spec.rowLabel, spec.signers, file, spec.formCode, summary, spec.preamble, spec.sideColumns, isB4);
          }}
        >
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={`${spec.title} ${periodLine}`} disabled={rows.isLoading} />
      </div>
      <div ref={boxRef} className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto border bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ width, zoom, fontFamily: "'Times New Roman', serif" }}>
          {is3a ? <Daily3aHeading unit={unitText} formCode={spec.formCode} title={title3a} />
            : isB4 ? (
              <div className="mb-4 flex justify-between gap-6 text-center font-bold">
                <div>
                  <div>CÔNG TY CỔ PHẦN THAN CAO SƠN- TKV</div>
                  <div className="underline">{b4Unit}</div>
                </div>
                <div className="flex-1">
                  <div className="text-[16pt]">{spec.title}</div>
                  <div className="italic">{b4Period}</div>
                </div>
              </div>
            )
            : <FormHeading unit={unitText} formCode={spec.formCode} title={spec.title} period={periodLine} />}
          {spec.preamble && <p className="mb-2 italic">* {spec.preamble}</p>}
          {rows.isLoading || (waitDay && days.isLoading) ? (
            <div className="py-10 text-center text-slate-500">Đang tải…</div>
          ) : rows.isError ? (
            <div className="py-10 text-center text-red-600">Không tải được số liệu (có thể tài khoản chưa có quyền xem Báo cáo).</div>
          ) : is3a ? (
            <Daily3aTable table={table} empty={waitDay ? "Tháng này chưa có ngày nào có số liệu." : "Không có số liệu trong kỳ / bộ lọc này."} />
          ) : (
            <table className="w-full border-collapse">
              <thead>
                {heads.map((hr, i) => (
                  <tr key={i}>
                    {i === 0 && !spec.noTT && <th rowSpan={3} className={`${TD} text-[14pt] w-10 bg-[#dbe5f1]`}>TT</th>}
                    {i === 0 && spec.sideColumns && <th rowSpan={3} className={`${TD} text-[14pt] bg-[#dbe5f1]`}>{spec.sideColumns[0]}</th>}
                    {i === 0 && <th rowSpan={3} className={`${TD} text-[14pt] min-w-[110px] bg-[#dbe5f1]`}>{spec.rowLabel}</th>}
                    {i === 0 && spec.sideColumns && <th rowSpan={3} className={`${TD} text-[14pt] bg-[#dbe5f1]`}>{spec.sideColumns[1]}</th>}
                    {hr.map((c, j) => (
                      <th key={j} colSpan={c.colSpan} rowSpan={c.rowSpan} className={`${TD} text-[14pt] whitespace-pre-line bg-[#dbe5f1] text-center font-bold`}>{c.text}</th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {table.rows.length === 0 && (
                  <tr><td colSpan={(spec.sideColumns ? 4 : spec.noTT ? 1 : 2) + table.columns.length} className={`${TD} py-6 text-center italic text-slate-500`}>{waitDay ? "Tháng này chưa có ngày nào có số liệu." : "Không có số liệu trong kỳ / bộ lọc này."}</td></tr>
                )}
                {table.rows.map((r, i) => (
                  <tr key={i} className={isB4 ? B4_ROW_CLASS[r.kind] : ROW_CLASS[r.kind]}>
                    {!spec.noTT && <td className={`${TD} text-center`}>{r.no}</td>}
                    {spec.sideColumns && <td className={`${TD} whitespace-nowrap`}>{r.before}</td>}
                    <td className={`${TD} whitespace-pre ${(r.kind === "row" && (spec.groupDim || spec.groupOf || spec.sectionOf)) || r.kind === "note" ? "pl-4" : ""}`}>{r.label}</td>
                    {spec.sideColumns && <td className={`${TD} whitespace-nowrap`}>{r.after}</td>}
                    {r.cells.map((v, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmtCross(v, table.columns[j].scale) || (spec.zeroDash && r.kind !== "total" ? "-" : "")}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {table.truncated && <div className="mt-2 text-red-600">Bảng quá lớn, đã cắt bớt — hãy chọn đơn vị / ngày cụ thể.</div>}
          {!is3a && summaryBlock}
          {spec.footnote && <div className={`mt-2 ${is3a ? "" : "italic"}`}>{spec.footnote}</div>}
          <Signers names={spec.signers} />
          {is3a && summaryBlock}
        </div>
      </div>
    </div>
  );
}
