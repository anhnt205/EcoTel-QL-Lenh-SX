import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { conveyorService } from "../conveyor/conveyorService";
import { crossDims, fmtCross, toLines } from "./crossForm";
import { KT_SPECS } from "./ktForms";
import { buildPxvt04, shiftCounts, type Pxvt04Layout, type Pxvt04Row } from "./pxvt04";

const TD = "border border-black px-1.5 py-0.5";
const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";
const HEAD_BG = "#dbe5f1";

/** Tiêu đề lớn theo Excel (ô A1): 04A = số thống kê, 04B = số trắc địa. */
const TITLE: Record<string, string> = {
  "KT-04A": "BÁO CÁO KHỐI LƯỢNG VẬN CHUYỂN - SỐ THỐNG KÊ",
  "04B": "BÁO CÁO KHỐI LƯỢNG NGHIỆM THU VẬN CHUYỂN - SỐ TRẮC ĐỊA",
};
const FORM_CODE: Record<string, string> = { "KT-04A": "Mẫu 4a", "04B": "Mẫu 4b" };
/** Ô đơn vị của Excel ghi "VT1" (không có chữ PX). */
const unitLabelOf = (unit: string) => (unit ? unit.replace(/^PX(?=VT)/i, "") : "Tất cả");

async function exportPxvt04(layout: Pxvt04Layout, rows: Pxvt04Row[], specId: string, unit: string, period: string, file: string) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet(specId === "04B" ? "STĐ" : "STK");
  const n = layout.width;
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  // dòng 1: tiêu đề lớn; dòng 2: kỳ báo cáo; dòng 3, 4: đơn vị và mã mẫu (như Excel)
  ws.mergeCells(1, 1, 1, n);
  ws.getCell(1, 1).value = TITLE[specId];
  ws.getCell(1, 1).font = { bold: true, size: 16 };
  ws.getCell(1, 1).alignment = { horizontal: "center" };
  ws.mergeCells(2, 1, 2, n);
  ws.getCell(2, 1).value = period;
  ws.getCell(2, 1).alignment = { horizontal: "center" };
  ws.getCell(3, 2).value = unit;
  ws.getCell(3, 2).font = { bold: true };
  ws.getCell(4, 2).value = FORM_CODE[specId];
  ws.getCell(4, 2).font = { bold: true };
  const top = 5; // hàng tiêu đề 5–8, dữ liệu từ hàng 9
  for (const h of layout.heads) {
    const cell = ws.getCell(top + h.r - 1, h.c);
    cell.value = h.text || null;
    if (h.rs > 1 || h.cs > 1) ws.mergeCells(top + h.r - 1, h.c, top + h.r + h.rs - 2, h.c + h.cs - 1);
  }
  for (let r = top; r < top + 4; r++)
    for (let c = 1; c <= n; c++) {
      const cell = ws.getCell(r, c);
      cell.font = { bold: true };
      cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      cell.border = border;
      cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } };
    }
  for (const row of rows) {
    const r = ws.addRow([row.no, row.label, row.type, ...row.cells]);
    if (row.kind === "sum") ws.mergeCells(r.number, 1, r.number, 2);
    for (let c = 1; c <= n; c++) {
      const cell = r.getCell(c);
      cell.border = border;
      if (c > 3) cell.numFmt = layout.cols[c - 4].scale > 0 ? "#,##0.00" : "#,##0";
    }
    if (row.kind !== "vehicle") r.font = { bold: true };
  }
  ws.getColumn(2).width = 14;
  ws.getColumn(3).width = 16;
  for (let c = 4; c <= n; c++) ws.getColumn(c).width = 11;
  await saveWorkbook(wb, file);
}

/** Mẫu 04A / 04B theo từng PXVT — bố cục đúng Excel (xem pxvt04.ts): mỗi số xe một dòng, cột Đất đá theo giá trị cột 4a. */
export default function Pxvt04Paper({ specId, defaultUnit = "" }: { specId: string; defaultUnit?: string }) {
  const spec = KT_SPECS[specId];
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
  // cột Ca xe lấy theo Báo cáo Ca xe sản xuất (xe × ngày × ca, cùng bộ lọc PXVT)
  const shifts = useQuery({
    queryKey: ["stat-form-shifts", year, month, filters],
    queryFn: () => conveyorService.dynamicRows(year, month, { rows: [spec.rowDim, "day", "shift"], filters, measures: ["tripCount"] }),
    staleTime: 30_000,
  });
  const loading = rows.isLoading || shifts.isLoading;
  const built = useMemo(() => {
    const { lines } = toLines(spec, rows.data ?? []);
    return buildPxvt04(lines, spec.measures as [string, string, string], shifts.data ? shiftCounts(shifts.data) : null);
  }, [spec, rows.data, shifts.data]);
  const { layout, rows: body } = built;
  const period = `THÁNG ${pad(month)} NĂM ${year}`;
  const unitText = unitLabelOf(unit);
  const heads = [1, 2, 3, 4].map((r) => layout.heads.filter((h) => h.r === r));
  const fmt = (r: Pxvt04Row, j: number) => fmtCross(r.cells[j], layout.cols[j].scale);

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
          disabled={loading || !body.length}
          onClick={() => void exportPxvt04(layout, body, specId, unitText, period, `${FORM_CODE[specId].replace(" ", "")}_${unit || "tat-ca"}_T${pad(month)}-${year}.xlsx`)}
        >
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={`${TITLE[specId]} ${period}`} disabled={loading} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto border bg-white px-6 py-6 text-[11pt] text-black shadow-md" style={{ width: Math.max(900, 330 + layout.cols.length * 74), fontFamily: "'Times New Roman', serif" }}>
          <div className="text-center text-[16pt] font-bold">{TITLE[specId]}</div>
          <div className="text-center">{period}</div>
          <div className="mb-2 font-bold">
            <div>{unitText}</div>
            <div>{FORM_CODE[specId]}</div>
          </div>
          {loading ? (
            <div className="py-10 text-center text-slate-500">Đang tải…</div>
          ) : rows.isError || shifts.isError ? (
            <div className="py-10 text-center text-red-600">Không tải được số liệu (có thể tài khoản chưa có quyền xem Báo cáo).</div>
          ) : (
            <table className="w-full border-collapse">
              <thead>
                {heads.map((hr, i) => (
                  <tr key={i}>
                    {hr.map((h, j) => (
                      <th key={j} rowSpan={h.rs} colSpan={h.cs} className={`${TD} whitespace-pre-line text-center font-bold`} style={{ background: HEAD_BG }}>{h.text}</th>
                    ))}
                  </tr>
                ))}
              </thead>
              <tbody>
                {body.length === 0 && (
                  <tr><td colSpan={layout.width} className={`${TD} py-6 text-center italic text-slate-500`}>Không có số liệu trong kỳ / PXVT này.</td></tr>
                )}
                {body.map((r, i) => (
                  <tr key={i} className={r.kind === "vehicle" ? "" : "font-bold"}>
                    {r.kind === "sum" ? (
                      <td colSpan={2} className={`${TD} text-center`}>{r.label}</td>
                    ) : (
                      <>
                        <td className={`${TD} text-center`}>{r.no}</td>
                        <td className={TD}>{r.label}</td>
                      </>
                    )}
                    <td className={TD}>{r.type}</td>
                    {r.cells.map((_, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmt(r, j)}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}
