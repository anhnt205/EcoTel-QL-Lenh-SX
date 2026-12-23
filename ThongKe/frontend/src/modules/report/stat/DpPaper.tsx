import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { FormHeading, Signers } from "./CrossFormPaper";
import { DP_SPECS, dpParams, type DpResponse, type DpTable } from "./dpReports";
import { applyBodyFonts, MODERATE_MARGINS, writeExcelHeading } from "@/lib/paperHeading";

const DP_UNIT = "Phòng Điều khiển sản xuất";

const TD = "border border-black px-1.5 py-0.5";
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";
const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const vn = (s: string) => s.split("-").reverse().join("/");

/** Gọi API chỉ-đọc của Điều phối (cùng origin, token Điều phối trong localStorage "token"). */
async function fetchDp(endpoint: string, params: Record<string, string>): Promise<DpResponse> {
  const token = localStorage.getItem("token");
  if (!token) throw new Error("Chưa đăng nhập Điều phối — mở báo cáo này từ menu của phần mềm Điều phối.");
  const res = await fetch(`/api/contract-reports/${endpoint}?${new URLSearchParams(params)}`, { headers: { Authorization: `Bearer ${token}` } });
  const body = await res.json().catch(() => null);
  if (res.status === 401) throw new Error("Phiên đăng nhập Điều phối đã hết hạn — đăng nhập lại.");
  if (res.status === 403) throw new Error("Tài khoản chưa có quyền xem Báo cáo thống kê.");
  if (!res.ok) throw new Error(body?.message || `Lỗi máy chủ Điều phối (${res.status})`);
  return body as DpResponse;
}

async function exportDp(tables: DpTable[], title: string, period: string, signers: string[], file: string) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Biểu", { pageSetup: { margins: MODERATE_MARGINS } });
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  const width = Math.max(...tables.map((t) => t.columns.length + 1));
  writeExcelHeading(ws, width, { unit: DP_UNIT, title, period });
  const bodyFrom = ws.rowCount + 1;
  const headRows: number[] = [];
  for (const t of tables) {
    ws.addRow([]);
    if (t.title) ws.addRow([t.title]).font = { bold: true, italic: true };
    const h = ws.addRow(["TT", ...t.columns]);
    headRows.push(h.number);
    h.eachCell((c) => {
      c.font = { bold: true };
      c.border = border;
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } };
    });
    t.rows.forEach((row, i) => ws.addRow([i + 1, ...row]).eachCell({ includeEmpty: true }, (c, n) => { if (n <= t.columns.length + 1) c.border = border; }));
    if (t.total) {
      const r = ws.addRow([null, ...t.total]);
      r.font = { bold: true };
      r.eachCell({ includeEmpty: true }, (c, n) => { if (n <= t.columns.length + 1) c.border = border; });
    }
    if (t.note) ws.addRow([t.note]).font = { italic: true };
  }
  ws.addRow([]);
  ws.addRow(signers).font = { bold: true };
  for (let c = 2; c <= width; c++) ws.getColumn(c).width = 16;
  applyBodyFonts(ws, bodyFrom, headRows);
  await saveWorkbook(wb, file);
}

/** Biểu lấy số liệu phần Lệnh (Điều phối) — 1.1, 1.2, 1.8, 2.1, 2.3, 2.5. */
export default function DpPaper({ specId }: { specId: string }) {
  const spec = DP_SPECS[specId];
  const today = ymd(new Date());
  const [from, setFrom] = useState(spec.singleDay ? today : `${today.slice(0, 8)}01`);
  const [to, setTo] = useState(today);
  const [shift, setShift] = useState("");
  const { params, error } = dpParams(spec, from, to, shift);
  const q = useQuery({
    queryKey: ["stat-dp", spec.endpoint, params],
    queryFn: () => fetchDp(spec.endpoint, params),
    enabled: !error,
    staleTime: 30_000,
    retry: false,
  });
  const paperRef = useRef<HTMLDivElement>(null); // tờ biểu — nút In
  const tables = useMemo(() => (q.data ? spec.tables(q.data) : []), [q.data, spec]);
  const notes = [...(spec.notes ?? []), ...(q.data?.notes ?? [])];
  const period = (spec.singleDay || from === to ? `Ngày ${vn(from)}` : `Từ ngày ${vn(from)} đến ngày ${vn(to)}`) + (shift ? ` — Ca ${shift}` : "");

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">{spec.singleDay ? "Ngày" : "Thời gian bắt đầu"}
          <input type="date" className={SEL} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        {!spec.singleDay && (
          <label className="flex items-center gap-1">Thời gian kết thúc
            <input type="date" className={SEL} value={to} onChange={(e) => setTo(e.target.value)} />
          </label>
        )}
        <label className="flex items-center gap-1">Ca
          <select className={SEL} value={shift} onChange={(e) => setShift(e.target.value)}>
            <option value="">Tất cả</option>
            {["1", "2", "3"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <span className="text-xs text-slate-500">Nguồn: phần mềm Điều phối (Lệnh sản xuất), tối đa 62 ngày mỗi lần xem.</span>
        <Button
          size="sm"
          variant="outline"
          className="ml-auto"
          disabled={!tables.some((t) => t.rows.length)}
          onClick={() => void exportDp(tables, spec.title, period, spec.signers, `HD9197-${spec.id}_${from}${spec.singleDay ? "" : `_${to}`}.xlsx`)}
        >
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={`${spec.title} ${period}`} disabled={!!error || q.isLoading} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto max-w-[1400px] border bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ fontFamily: "'Times New Roman', serif" }}>
          <FormHeading unit={DP_UNIT} title={spec.title} period={period} />
          {error ? (
            <div className="py-10 text-center text-red-600">{error}</div>
          ) : q.isLoading ? (
            <div className="py-10 text-center text-slate-500">Đang tải…</div>
          ) : q.isError ? (
            <div className="py-10 text-center text-red-600">{(q.error as Error).message}</div>
          ) : (
            tables.map((t, ti) => (
              <div key={ti} className="mb-4">
                {t.title && <div className="mb-1 font-bold italic">{t.title}</div>}
                <table className="w-full border-collapse">
                  <thead>
                    <tr>
                      <th className={`${TD} text-[14pt] w-10 bg-[#dbe5f1]`}>TT</th>
                      {t.columns.map((c) => <th key={c} className={`${TD} text-[14pt] bg-[#dbe5f1] text-center font-bold`}>{c}</th>)}
                    </tr>
                  </thead>
                  <tbody>
                    {t.rows.length === 0 && (
                      <tr><td colSpan={t.columns.length + 1} className={`${TD} py-6 text-center italic text-slate-500`}>Không có số liệu trong kỳ / bộ lọc này.</td></tr>
                    )}
                    {t.rows.map((r, i) => (
                      <tr key={i}>
                        <td className={`${TD} text-center`}>{i + 1}</td>
                        {r.map((v, j) => <td key={j} className={`${TD} ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{v ?? ""}</td>)}
                      </tr>
                    ))}
                    {t.total && t.rows.length > 0 && (
                      <tr className="bg-amber-50 font-bold">
                        <td className={TD} />
                        {t.total.map((v, j) => <td key={j} className={`${TD} ${typeof v === "number" ? "text-right tabular-nums" : ""}`}>{v ?? ""}</td>)}
                      </tr>
                    )}
                  </tbody>
                </table>
                {t.note && <div className="mt-1 italic text-amber-700">{t.note}</div>}
              </div>
            ))
          )}
          {q.data?.truncated && <div className="mt-2 text-red-600">Quá 2000 dòng, đã cắt bớt — hãy thu hẹp khoảng ngày hoặc chọn ca.</div>}
          {notes.length > 0 && (
            <ul className="mt-2 list-disc pl-5 italic text-slate-600">
              {[...new Set(notes)].map((n) => <li key={n}>{n}</li>)}
            </ul>
          )}
          <Signers names={spec.signers} />
        </div>
      </div>
    </div>
  );
}
