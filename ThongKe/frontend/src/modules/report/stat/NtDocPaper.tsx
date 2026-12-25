import { useQuery } from "@tanstack/react-query";
import { Copy, Download } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { FormHeading } from "@/components/common/PaperHeading";
import { cloneForPrint } from "@/lib/printPaper";
import { applyBodyFonts, MODERATE_MARGINS, writeExcelHeading } from "@/lib/paperHeading";
import { conveyorService } from "../conveyor/conveyorService";
import { buildCross, crossDims, fmtCross, headerRows, toLines, type CrossSpec, type CrossTable } from "./crossForm";
import { writeCrossTable } from "./CrossFormPaper";
import { KT_SPECS } from "./ktForms";

/**
 * Biên bản nghiệm thu khối lượng vận chuyển PXVT (B3) — MỘT tờ như mẫu giấy (2026-12-25, chủ dự án: "gộp như tôi gửi ấy"): đầu tờ, thành phần
 * hội đồng nghiệm thu, đại diện đơn vị, căn cứ, bảng A (chỉ tiêu sản lượng), bảng B (theo chủng loại thiết bị), người ký. Có nút Sao chép
 * (dán thẳng sang Word / Excel giữ nguyên khung bảng), In và Tải Excel.
 */

const TD = "border border-black px-1.5 py-0.5";
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";
const now = new Date();
const pad = (n: number) => String(n).padStart(2, "0");

/** Thành phần hội đồng nghiệm thu Công ty ghi trên mẫu giấy (tên, chức danh). */
export const NT_COUNCIL: [string, string][] = [
  ["Ông Nguyễn Ngọc Dũng", "PGĐ Công ty"],
  ["Ông Bùi Sỹ Tiến", "T.Phòng KTKT"],
  ["Ông Tô Văn Muôn", "T.Phòng TĐ ĐC"],
  ["Ông Lê Tiến Nam", "T.Phòng KH"],
  ["Ông Phạm Đăng Linh", "P.P KT"],
  ["Ông Trần Mạnh Tùng", "P.P TĐ - PT địa chất"],
];
/** Các phòng ký xác nhận ở giữa chân tờ (STT 2–6 trên mẫu giấy). */
export const NT_SIGN_DEPTS = ["Phòng KTKT", "Phòng TĐ", "Phòng KH", "Phòng KT", "Phòng TĐ - Phụ trách địa chất"];

/** Cỡ chữ (pt) của tờ: nội dung 12, tiêu đề cột bảng 14 — như các biểu khác. */
const FONT = "'Times New Roman', serif";

/** Căn cứ đầu biên bản, có tên kỳ và đơn vị. */
export const ntBasis = (month: number, year: number, unit: string) =>
  `Căn cứ tình hình thực hiện kế hoạch sản xuất tháng ${month}/${year} của ${unit}, hội đồng nghiệm thu Công ty cùng ${unit} thống nhất nghiệm thu khối lượng công việc đơn vị đã thực hiện như sau:`;

function useCrossBlock(spec: CrossSpec | undefined, enabled: boolean, year: number, month: number, unit: string, cargoCodes: Record<string, string>) {
  const filters = useMemo(() => (spec ? { ...(spec.fixedFilters ?? {}), ...(unit ? { [spec.unitDim]: [unit] } : {}) } : {}), [spec, unit]);
  const rows = useQuery({
    queryKey: ["stat-form-rows", spec?.id, year, month, filters],
    enabled: enabled && !!spec,
    queryFn: () => conveyorService.dynamicRows(year, month, { rows: crossDims(spec!), filters, measures: spec!.measures }),
    staleTime: 30_000,
  });
  const table = useMemo<CrossTable>(() => {
    if (!spec) return { columns: [], rows: [], truncated: false };
    const { lines, truncated } = toLines(spec, rows.data ?? []);
    return buildCross(spec, lines, truncated, cargoCodes);
  }, [spec, rows.data, cargoCodes]);
  return { rows, table };
}

/** Một bảng chéo của tờ biên bản (tiêu đề 3 tầng + dòng số liệu), kẻ khung đen như giấy. */
function CrossTableView({ table, rowLabel, loading }: { table: CrossTable; rowLabel: string; loading: boolean }) {
  const heads = useMemo(() => headerRows(table.columns), [table.columns]);
  if (loading) return <div className="py-6 text-center text-slate-500">Đang tải…</div>;
  return (
    <table className="w-full border-collapse">
      <thead>
        {heads.map((hr, i) => (
          <tr key={i}>
            {i === 0 && <th rowSpan={3} className={`${TD} w-10 bg-[#dbe5f1] text-[14pt]`}>TT</th>}
            {i === 0 && <th rowSpan={3} className={`${TD} min-w-[110px] bg-[#dbe5f1] text-[14pt]`}>{rowLabel}</th>}
            {hr.map((c, j) => (
              <th key={j} colSpan={c.colSpan} rowSpan={c.rowSpan} className={`${TD} whitespace-pre-line bg-[#dbe5f1] text-center text-[14pt] font-bold`}>{c.text}</th>
            ))}
          </tr>
        ))}
      </thead>
      <tbody>
        {table.rows.length === 0 && (
          <tr><td colSpan={2 + table.columns.length} className={`${TD} py-6 text-center italic text-slate-500`}>Không có số liệu trong kỳ / đơn vị này.</td></tr>
        )}
        {table.rows.map((r, i) => (
          <tr key={i} className={r.kind === "total" ? "bg-amber-50 font-bold" : r.kind === "section" ? "bg-slate-100 font-bold" : r.kind === "group" ? "bg-slate-50 font-bold" : r.kind === "note" ? "italic" : ""}>
            <td className={`${TD} text-center`}>{r.no}</td>
            <td className={`${TD} whitespace-pre ${r.kind === "note" ? "pl-4" : ""}`}>{r.label}</td>
            {r.cells.map((v, j) => <td key={j} className={`${TD} text-right tabular-nums`}>{fmtCross(v, table.columns[j].scale)}</td>)}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

const COPY_STYLE_PROPS = [
  "border-top-width", "border-top-style", "border-top-color", "border-right-width", "border-right-style", "border-right-color",
  "border-bottom-width", "border-bottom-style", "border-bottom-color", "border-left-width", "border-left-style", "border-left-color",
  "border-collapse", "padding-top", "padding-right", "padding-bottom", "padding-left", "text-align", "vertical-align", "font-weight", "font-style",
  "font-size", "font-family", "background-color", "color", "white-space", "text-decoration-line",
];

/** Nhân đôi cây DOM, ghi kiểu đã tính vào từng phần tử để dán sang Word / Excel vẫn giữ khung bảng, đậm / nghiêng, màu nền. */
function cloneWithStyles(src: Element): HTMLElement {
  const dst = src.cloneNode(false) as HTMLElement;
  const cs = getComputedStyle(src);
  dst.removeAttribute("class");
  dst.style.cssText = COPY_STYLE_PROPS.map((p) => `${p}:${cs.getPropertyValue(p)}`).join(";");
  if (/^(TH|TD|COL)$/.test(src.tagName)) dst.style.width = cs.width;
  if (src.tagName === "TR") dst.style.height = cs.height;
  for (const child of Array.from(src.childNodes)) dst.appendChild(child.nodeType === 1 ? cloneWithStyles(child as Element) : child.cloneNode(true));
  return dst;
}

export async function copyPaper(el: HTMLElement) {
  // ô nhập → chữ đang hiện (cloneForPrint), gắn tạm vào trang ngoài màn hình để getComputedStyle có kiểu thật
  const flat = cloneForPrint(el);
  const host = document.createElement("div");
  host.style.cssText = "position:fixed;left:-99999px;top:0;width:" + el.scrollWidth + "px";
  host.appendChild(flat);
  document.body.appendChild(host);
  const html = cloneWithStyles(flat).outerHTML;
  const text = flat.innerText;
  host.remove();
  try {
    await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([html], { type: "text/html" }), "text/plain": new Blob([text], { type: "text/plain" }) })]);
    toast.success("Đã sao chép biên bản — dán (Ctrl+V) vào Word hoặc Excel.");
  } catch {
    toast.error("Trình duyệt không cho sao chép. Hãy bôi đen tờ biên bản rồi nhấn Ctrl+C.");
  }
}

async function exportDoc(a: CrossTable, b: CrossTable, rowLabelA: string, rowLabelB: string, title: string, unit: string, basis: string, file: string) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Biên bản", { pageSetup: { margins: MODERATE_MARGINS } });
  const n = 2 + Math.max(a.columns.length, b.columns.length);
  writeExcelHeading(ws, n, { title });
  const bodyFrom = ws.rowCount + 1;
  const headRows: number[] = [];
  const text = (t: string, bold = false, italic = false) => {
    const r = ws.addRow([t]);
    ws.mergeCells(r.number, 1, r.number, n);
    r.getCell(1).font = { bold, italic };
    r.getCell(1).alignment = { wrapText: true, vertical: "top" };
    return r;
  };
  text(`Đơn vị: ${unit}`, true);
  text("I. Thành phần hội đồng nghiệm thu Công ty", true);
  NT_COUNCIL.forEach(([name, role], i) => text(`${i + 1}/. ${name} — ${role}`));
  text("II/ Đại diện đơn vị", true);
  text(`1/. Ông ………………………… — Quản đốc ${unit}`);
  text(`* ${basis}`, false, true).height = 32;
  text("A. Chỉ tiêu sản lượng:", true);
  headRows.push(...writeCrossTable(ws, a, rowLabelA, n));
  ws.addRow([]);
  text("B. Khối lượng vận chuyển theo chủng loại thiết bị", true);
  headRows.push(...writeCrossTable(ws, b, rowLabelB, n));
  ws.addRow([]);
  const half = Math.floor(n / 2);
  const left = ws.addRow(["ĐẠI DIỆN ĐƠN VỊ"]);
  ws.getCell(left.number, 3).value = "HỘI ĐỒNG NGHIỆM THU CÔNG TY";
  ws.addRow(["QUẢN ĐỐC"]);
  ws.getCell(ws.rowCount, 3).value = "PHÓ GIÁM ĐỐC";
  NT_SIGN_DEPTS.forEach((d, i) => { ws.addRow([]); ws.getCell(ws.rowCount, 2).value = `${i + 2}. ${d}:………………`; });
  ws.getCell(ws.rowCount, Math.max(half, 3)).value = "NGUYỄN NGỌC DŨNG";
  ws.getColumn(2).width = 30;
  for (let c = 3; c <= n; c++) ws.getColumn(c).width = 12;
  applyBodyFonts(ws, bodyFrom, headRows);
  await saveWorkbook(wb, file);
}

/** Tờ biên bản nghiệm thu B3: gộp bảng A (specA) và bảng B (specB) của PXVT trong một kỳ. */
export default function NtDocPaper({ specA, specB, headA, headB, fileCode = "KT-B3" }: { specA: string; specB?: string; headA?: string; headB?: string; fileCode?: string }) {
  const sa = KT_SPECS[specA];
  const sb = specB ? KT_SPECS[specB] : undefined;
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const [unit, setUnit] = useState("");
  const paperRef = useRef<HTMLDivElement>(null);

  const units = useQuery({
    queryKey: ["stat-form-values", sa.unitDim, year, month, sa.fixedFilters ?? {}],
    queryFn: () => conveyorService.dynamicValues(year, month, sa.unitDim, sa.fixedFilters ?? {}),
    staleTime: 60_000,
  });
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const cargoCodes = useMemo(() => {
    const m: Record<string, string> = {};
    for (const t of sourceOpts.data?.cargoTypes ?? []) if (t.name && t.code) m[t.name.trim()] = t.code.trim();
    return m;
  }, [sourceOpts.data]);
  const A = useCrossBlock(sa, true, year, month, unit, cargoCodes);
  const B = useCrossBlock(sb, !!sb, year, month, unit, cargoCodes);

  const unitText = unit || "Phân xưởng vận tải";
  const title = `BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN THÁNG ${pad(month)} NĂM ${year}`;
  const basis = ntBasis(month, year, unit || "đơn vị");
  const loading = A.rows.isLoading || (!!sb && B.rows.isLoading);
  const error = A.rows.isError || (!!sb && B.rows.isError);
  const widthA = Math.max(760, 260 + A.table.columns.length * 84);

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
        <label className="flex items-center gap-1">{sa.unitLabel}
          <select className={SEL} value={unit} onChange={(e) => setUnit(e.target.value)}>
            <option value="">Tất cả</option>
            {(units.data ?? []).filter(Boolean).map((u) => <option key={u} value={u}>{u}</option>)}
          </select>
        </label>
        <Button size="sm" variant="outline" className="ml-auto" disabled={loading || error} onClick={() => paperRef.current && void copyPaper(paperRef.current)} title="Sao chép cả tờ biên bản, dán vào Word hoặc Excel">
          <Copy className="h-4 w-4" /> Sao chép
        </Button>
        <Button
          size="sm"
          variant="outline"
          disabled={loading || error}
          onClick={() => void exportDoc(A.table, B.table, sa.rowLabel, sb?.rowLabel ?? "", title, unitText, basis, `${fileCode}_${unit || "tat-ca"}_T${pad(month)}-${year}.xlsx`)}
        >
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={title} disabled={loading} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} contentEditable suppressContentEditableWarning spellCheck={false} title="Bấm vào ô để nhập / sửa trực tiếp" className="mx-auto border outline-none bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ width: widthA, fontFamily: FONT }}>
          <FormHeading title={title} />
          <p className="mb-2 font-bold">Đơn vị: {unitText}</p>

          <p className="font-bold">I. Thành phần hội đồng nghiệm thu Công ty</p>
          <table className="mb-2 w-full border-collapse">
            <tbody>
              {NT_COUNCIL.map(([name, role], i) => (
                <tr key={name}>
                  <td className="w-[45%] py-0.5">{i + 1}/. {name}</td>
                  <td className="py-0.5">{role}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="font-bold">II/ Đại diện đơn vị</p>
          <p className="mb-2">1/. Ông ………………………… — Quản đốc {unit || "đơn vị"}</p>
          <p className="mb-3 italic">* {basis}</p>

          {error ? (
            <div className="py-10 text-center text-red-600">Không tải được số liệu (có thể tài khoản chưa có quyền xem Báo cáo).</div>
          ) : (
            <>
              {headA ? <p className="mb-1 font-bold">{headA}</p> : null}
              <CrossTableView table={A.table} rowLabel={sa.rowLabel} loading={A.rows.isLoading} />
              {sb && (
                <>
                  <p className="mb-1 mt-4 font-bold">{headB}</p>
                  <CrossTableView table={B.table} rowLabel={sb.rowLabel} loading={B.rows.isLoading} />
                </>
              )}
            </>
          )}
          {(A.table.truncated || B.table.truncated) && <div className="mt-2 text-red-600">Bảng quá lớn, đã cắt bớt — hãy chọn đơn vị cụ thể.</div>}
          <div className="mt-2 italic">Kế hoạch và So sánh chưa có trong Thống kê: bấm vào ô để nhập; sửa trực tiếp được, rồi Sao chép dán sang Word / Excel. Thể trọng = tấn ÷ m3, cung độ = Tkm ÷ tấn.</div>

          <div className="mt-6 grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="font-bold">ĐẠI DIỆN ĐƠN VỊ</div>
              <div className="font-bold">QUẢN ĐỐC</div>
            </div>
            <div className="space-y-3 text-left">
              {NT_SIGN_DEPTS.map((d, i) => <div key={d}>{i + 2}. {d}:………………</div>)}
            </div>
            <div>
              <div className="font-bold">HỘI ĐỒNG NGHIỆM THU CÔNG TY</div>
              <div className="font-bold">PHÓ GIÁM ĐỐC</div>
              <div className="mt-16 font-bold">NGUYỄN NGỌC DŨNG</div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
