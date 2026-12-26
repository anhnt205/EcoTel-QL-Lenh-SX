import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { conveyorService } from "../conveyor/conveyorService";
import { crossDims, fmtCross, toLines } from "./crossForm";
import { Signers } from "./CrossFormPaper";
import { BLOCK_HEAD, BLOCK_SCALE, buildTtl, pxvtNumber, TTL_SPEC, type TtlTable } from "./ttlForm";

const TD = "border border-black px-1.5 py-0.5";
const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";
const HEAD_BG = "#dbe5f1";
const COMPANY = "CÔNG TY CỔ PHẦN THAN CAO SƠN- TKV";

async function exportTtl(t: TtlTable, unit: string, month: number, year: number, file: string) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Thanh toán sản lượng");
  const n = 2 + t.blocks.length * 4;
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  // dòng 1: đơn vị + tiêu đề; dòng 2: phân xưởng + kỳ (như Excel)
  ws.getCell(1, 1).value = COMPANY;
  ws.getCell(1, 1).font = { bold: true };
  ws.mergeCells(1, 7, 1, Math.max(8, n));
  ws.getCell(1, 7).value = TTL_SPEC.title;
  ws.getCell(1, 7).font = { bold: true, size: 16 };
  ws.getCell(1, 7).alignment = { horizontal: "center" };
  ws.getCell(2, 1).value = `Phân xưởng vận tải : ${pxvtNumber(unit)}`;
  ws.getCell(2, 1).font = { bold: true };
  ws.mergeCells(2, 7, 2, Math.max(8, n));
  ws.getCell(2, 7).value = `Tháng ${month} năm ${year}`;
  ws.getCell(2, 7).alignment = { horizontal: "center" };
  // tiêu đề 3 hàng: 4 (tên khối), 5 (C.độ BQ / Sản lượng…), 6 (đơn vị)
  const top = 4;
  ws.mergeCells(top, 1, top + 2, 1);
  ws.getCell(top, 1).value = "Các chỉ tiêu";
  ws.mergeCells(top, 2, top + 2, 2);
  ws.getCell(top, 2).value = "mã hàng TTL";
  t.blocks.forEach((b, i) => {
    const c0 = 3 + i * 4;
    ws.mergeCells(top, c0, top, c0 + 3);
    ws.getCell(top, c0).value = b;
    ws.mergeCells(top + 1, c0, top + 1, c0 + 1);
    ws.getCell(top + 1, c0).value = "C.độ BQ";
    ws.getCell(top + 1, c0 + 2).value = "Sản lượng";
    ws.getCell(top + 2, c0).value = "(Km)";
    ws.getCell(top + 2, c0 + 1).value = "tấn đất";
    ws.getCell(top + 2, c0 + 2).value = "M3,Tấn";
    ws.getCell(top + 2, c0 + 3).value = "TKm";
  });
  for (let r = top; r < top + 3; r++)
    for (let c = 1; c <= n; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = border;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } };
    }
  for (const row of t.rows) {
    const r = ws.addRow([row.label, row.code, ...row.cells.map((v, j) => (v === null ? null : Number(v.toFixed(BLOCK_SCALE[j % 4]))))]);
    for (let c = 1; c <= n; c++) {
      const cell = r.getCell(c);
      cell.border = border;
      if (c > 2) cell.numFmt = BLOCK_SCALE[(c - 3) % 4] > 0 ? "#,##0.0##" : "#,##0";
    }
    if (row.kind === "head" || row.kind === "total") r.font = { bold: true };
  }
  ws.addRow([]);
  const sr = ws.addRow([]);
  [[1, "Người lập biểu"], [6, "P. Trắc địa địa chất"], [Math.max(7, Math.floor(n / 2)), "Quản đốc"], [Math.max(8, n - 3), "P.P KTTCTK"]].forEach(([c, s]) => {
    sr.getCell(c as number).value = s as string;
    sr.getCell(c as number).font = { bold: true };
  });
  ws.getColumn(1).width = 38;
  ws.getColumn(2).width = 16;
  for (let c = 3; c <= n; c++) ws.getColumn(c).width = 12;
  await saveWorkbook(wb, file);
}

/**
 * Bản thanh toán sản lượng than - đất theo Mã hàng TTL (mẫu TTL.xlsx 2026-12-27): chọn tháng và PXVT (mọi PXVT có số liệu trong tháng,
 * hoặc Tất cả); tiêu đề dòng 2 "Phân xưởng vận tải : <số>" đổi theo PXVT đang chọn. Cột xe lấy theo dữ liệu thực có.
 */
export default function TtlPaper({ defaultUnit = "" }: { defaultUnit?: string }) {
  const spec = TTL_SPEC;
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [unit, setUnit] = useState(defaultUnit);
  const paperRef = useRef<HTMLDivElement>(null);

  const units = useQuery({
    queryKey: ["stat-form-values", spec.unitDim, year, month],
    queryFn: () => conveyorService.dynamicValues(year, month, spec.unitDim),
    staleTime: 60_000,
  });
  const filters = useMemo(() => (unit ? { [spec.unitDim]: [unit] } : {}), [unit, spec]);
  const rows = useQuery({
    queryKey: ["stat-form-rows", spec.id, year, month, filters],
    queryFn: () => conveyorService.dynamicRows(year, month, { rows: crossDims(spec), filters, measures: spec.measures }),
    staleTime: 30_000,
  });
  const table = useMemo(() => buildTtl(toLines(spec, rows.data ?? []).lines), [spec, rows.data]);
  const unitText = unit || "Tất cả";
  const width = Math.max(900, 330 + table.blocks.length * 4 * 78);

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Năm
          <select className={SEL} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {[now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1].map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Tháng
          <select className={SEL} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => <option key={m} value={m}>{m}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">{spec.unitLabel}
          <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Tất cả</option>
            {(units.data ?? []).filter(Boolean).map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={!table.rows.some((r) => r.kind === "total")}
          onClick={() => void exportTtl(table, unitText, month, year, `TTL_${unit || "tat-ca"}_T${pad(month)}-${year}.xlsx`)}
        >
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={`${spec.title} ${pad(month)}/${year}`} disabled={rows.isLoading} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto border bg-white px-6 py-6 text-[11pt] text-black shadow-md" style={{ width, fontFamily: "'Times New Roman', serif" }}>
          <div className="flex items-start justify-between">
            <div className="font-bold">{COMPANY}</div>
            <div className="text-[16pt] font-bold">{spec.title}</div>
            <div className="w-[220px]" />
          </div>
          <div className="mb-2 flex items-start justify-between">
            <div className="font-bold">Phân xưởng vận tải : {pxvtNumber(unitText)}</div>
            <div>Tháng {month} năm {year}</div>
            <div className="w-[220px]" />
          </div>
          {rows.isLoading ? (
            <div className="py-10 text-center text-slate-500">Đang tải…</div>
          ) : rows.isError ? (
            <div className="py-10 text-center text-red-600">Không tải được số liệu (có thể tài khoản chưa có quyền xem Báo cáo).</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                <tr style={{ background: HEAD_BG }}>
                  <th rowSpan={3} className={`${TD} min-w-[230px]`}>Các chỉ tiêu</th>
                  <th rowSpan={3} className={`${TD} min-w-[90px]`}>mã hàng TTL</th>
                  {table.blocks.map((b, i) => <th key={i} colSpan={4} className={`${TD} text-center`}>{b}</th>)}
                </tr>
                <tr style={{ background: HEAD_BG }}>
                  {table.blocks.map((_, i) => (
                    <th key={i} colSpan={4} className={`${TD} text-center`}>
                      <span className="inline-block w-1/2">C.độ BQ</span>
                      <span className="inline-block w-1/2">Sản lượng</span>
                    </th>
                  ))}
                </tr>
                <tr style={{ background: HEAD_BG }}>
                  {table.blocks.flatMap((_, i) => BLOCK_HEAD.map((h, j) => <th key={`${i}-${j}`} className={`${TD} text-center font-normal`}>{h}</th>))}
                </tr>
              </thead>
              <tbody>
                {!table.rows.some((r) => r.kind === "total") && (
                  <tr><td colSpan={2 + table.blocks.length * 4} className={`${TD} py-6 text-center italic text-slate-500`}>Không có số liệu trong kỳ / bộ lọc này.</td></tr>
                )}
                {table.rows.some((r) => r.kind === "total") && table.rows.map((r, i) => (
                  <tr key={i} className={r.kind === "head" || r.kind === "total" ? "bg-amber-50 font-bold" : ""}>
                    <td className={`${TD} whitespace-pre`}>{r.label}</td>
                    <td className={TD}>{r.code}</td>
                    {r.cells.map((v, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmtCross(v, BLOCK_SCALE[j % 4])}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {table.unmatched.length > 0 && (
            <div className="mt-2 text-red-600">
              Có số ở mã hàng TTL không có dòng trong mẫu (không cộng vào “Cộng”): {table.unmatched.join(", ")}.
            </div>
          )}
          <div className="mt-2 italic">{spec.footnote}</div>
          <Signers names={spec.signers} />
        </div>
      </div>
    </div>
  );
}
