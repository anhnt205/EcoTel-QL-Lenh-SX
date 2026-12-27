import { useQuery } from "@tanstack/react-query";
import { Download } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import api from "@/config/api.config";
import { FormHeading, Signers } from "./CrossFormPaper";
import { buildDoiSoat, isLocked, totalOf, YELLOW_MAX_PCT, type DayRow, type DetailRow, type Level, type RecIn, type SummaryIn } from "./doiSoat";
import { applyBodyFonts, MODERATE_MARGINS, writeExcelHeading } from "@/lib/paperHeading";

/**
 * Biểu 1.3 — Báo cáo đối soát số liệu 03 nguồn và xử lý sai lệch, dạng tờ báo cáo (doiSoat.ts). Đọc hai API sẵn có của màn
 * Đối chiếu (bộ nhớ đệm máy chủ, < 1s), tối đa 31 ngày mỗi lần xem; bảng chi tiết chỉ in tối đa MAX_DETAIL dòng.
 */
const TD = "border border-black px-1.5 py-0.5";
const SEL = "h-8 rounded-md border border-slate-300 bg-white px-2 text-sm";
const UNIT = "Phòng Kế toán thống kê";
const TITLE = "Báo cáo đối soát số liệu 03 nguồn và xử lý sai lệch";
const SIGNERS = ["Người lập biểu", "Trưởng phòng ĐKSX", "Trưởng phòng KTTK"];
const MAX_DAYS = 31;
const MAX_DETAIL = 1500;
const LEVEL_BG: Record<Level, string> = { "Xanh": "bg-emerald-100", "Vàng": "bg-amber-100", "Đỏ": "bg-red-100" };
const LEVEL_ARGB: Record<Level, string> = { "Xanh": "FFD1FAE5", "Vàng": "FFFEF3C7", "Đỏ": "FFFEE2E2" };
const DAY_COLS = ["Ngày", "Ca", "Số cặp xe – máy xúc", "Chuyến Vận tải", "Chuyến Khai thác", "Chênh lệch (VT − KT)", "% lệch", "Xanh (khớp)", `Vàng (≤ ${YELLOW_MAX_PCT}%)`, `Đỏ (> ${YELLOW_MAX_PCT}% / thiếu bên)`, "Đã duyệt", "Chờ duyệt", "Yêu cầu sửa", "Khoá sổ"];
const DETAIL_COLS = ["Ngày", "Ca", "Số xe", "Máy xúc", "Chuyến Vận tải", "Chuyến Khai thác", "Chênh lệch (VT − KT)", "% lệch", "Mức sai lệch", "Nguyên nhân", "Chủng loại hàng", "Xử lý"];

const pad = (n: number) => String(n).padStart(2, "0");
const ymd = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const vn = (s: string) => s.split("-").reverse().join("/");
const num = (n: number | null) => (n == null ? "" : n.toLocaleString("vi-VN", { maximumFractionDigits: 0 }));
const pctText = (n: number | null) => (n == null ? "" : `${n.toLocaleString("vi-VN")}%`);
const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;
const daysBetween = (a: string, b: string) => Math.round((new Date(b).getTime() - new Date(a).getTime()) / 86_400_000) + 1;

function dayCells(d: DayRow, lockDay: number | null | undefined, locked: boolean | null): (string | number | null)[] {
  return [d.date ? vn(d.date) : "", d.shift, d.pairs, d.vt, d.kt, d.diff, d.pct, d.green, d.yellow, d.red, d.approved, d.pending, d.revision,
    lockDay === undefined ? "" : locked === null ? "" : locked ? "Đã khoá" : "Chưa khoá"];
}
const detailCells = (r: DetailRow): (string | number | null)[] =>
  [vn(r.date), r.shift, r.vehicle, r.excavator, r.vt, r.kt, r.diff, r.pct, r.level, r.reason, r.cargo, r.handling];

async function exportDoiSoat(days: DayRow[], detail: DetailRow[], period: string, notes: string[], lockDay: number | null | undefined) {
  const [{ default: Excel }, { saveWorkbook }] = await Promise.all([import("exceljs"), import("@/lib/excelBook")]);
  const wb = new Excel.Workbook();
  const ws = wb.addWorksheet("Biểu", { pageSetup: { margins: MODERATE_MARGINS } });
  const width = 1 + Math.max(DAY_COLS.length, DETAIL_COLS.length);
  const border = { top: { style: "thin" }, left: { style: "thin" }, bottom: { style: "thin" }, right: { style: "thin" } } as const;
  writeExcelHeading(ws, width, { unit: UNIT, title: TITLE, period });
  const bodyFrom = ws.rowCount + 1;
  const headRows: number[] = [];
  const table = (caption: string, cols: string[], rows: (string | number | null)[][], fills?: (Level | null)[], total?: (string | number | null)[]) => {
    ws.addRow([caption]).font = { bold: true };
    const h = ws.addRow(["TT", ...cols]);
    headRows.push(h.number);
    h.eachCell((c) => {
      c.font = { bold: true };
      c.border = border;
      c.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
      c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFDBE5F1" } };
    });
    rows.forEach((r, i) => {
      const row = ws.addRow([i + 1, ...r]);
      row.eachCell({ includeEmpty: true }, (c, n) => {
        if (n > cols.length + 1) return;
        c.border = border;
        const lv = fills?.[i];
        if (lv) c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: LEVEL_ARGB[lv] } };
      });
    });
    if (total) {
      const r = ws.addRow([null, ...total]);
      r.font = { bold: true };
      r.eachCell({ includeEmpty: true }, (c, n) => { if (n <= cols.length + 1) c.border = border; });
    }
    ws.addRow([]);
  };
  const t = totalOf(days);
  table("I. TỔNG HỢP KẾT QUẢ ĐỐI SOÁT THEO NGÀY, CA", DAY_COLS, days.map((d) => dayCells(d, lockDay, lockDay == null ? null : isLocked(d.date, lockDay))), undefined,
    ["Cộng", "", ...dayCells(t, undefined, null).slice(2, 13)]);
  table("II. CHI TIẾT SAI LỆCH THEO XE – MÁY XÚC", DETAIL_COLS, detail.map(detailCells), detail.map((r) => r.level));
  for (const n of notes) ws.addRow([n]).font = { italic: true };
  ws.addRow([]);
  ws.addRow(SIGNERS.map((s) => s.toUpperCase())).font = { bold: true };
  ws.getColumn(1).width = 5;
  for (let c = 2; c <= width; c++) ws.getColumn(c).width = 13;
  applyBodyFonts(ws, bodyFrom, headRows);
  await saveWorkbook(wb, `HD9197-1.3_doi-soat_${days[0]?.date ?? ""}_${days[days.length - 1]?.date ?? ""}.xlsx`);
}

export default function DoiSoatPaper() {
  // mặc định HÔM QUA: báo cáo ngày lập cho ngày đã xong (hôm nay thường chưa nhập đủ chuyến)
  const yesterday = ymd(new Date(Date.now() - 86_400_000));
  const [from, setFrom] = useState(yesterday);
  const [to, setTo] = useState(yesterday);
  const [shift, setShift] = useState("");
  const [onlyDiff, setOnlyDiff] = useState(true);
  const paperRef = useRef<HTMLDivElement>(null); // tờ biểu — nút In
  const span = daysBetween(from, to);
  const error = !from || !to ? "Chọn ngày." : span < 1 ? "Đến ngày phải sau Từ ngày." : span > MAX_DAYS ? `Tối đa ${MAX_DAYS} ngày mỗi lần xem.` : "";
  const params = { fromDate: from, toDate: to };

  const summary = useQuery({
    queryKey: ["stat-13", "summary", params],
    queryFn: async () => unwrap<SummaryIn[]>(await api.get("/reconciliation/vehicle-summary", { params })) ?? [],
    enabled: !error,
    staleTime: 30_000,
  });
  const rec = useQuery({
    queryKey: ["stat-13", "rows", params],
    queryFn: async () => unwrap<{ content?: RecIn[] }>(await api.get("/reconciliation", { params: { ...params, all: true } }))?.content ?? [],
    enabled: !error,
    staleTime: 30_000,
  });
  const lock = useQuery({
    queryKey: ["stat-13", "lock"],
    queryFn: async () => unwrap<{ lockDay: number | null }>(await api.get("/system-settings/edit-lock"))?.lockDay ?? null,
    staleTime: 300_000,
    retry: false,
  });
  // undefined = không đọc được cài đặt khoá sổ (tài khoản không có quyền) → để trống cột Khoá sổ
  const lockDay = lock.isSuccess ? lock.data : undefined;

  const { days, detail } = useMemo(() => buildDoiSoat(summary.data ?? [], rec.data ?? [], shift), [summary.data, rec.data, shift]);
  const total = useMemo(() => totalOf(days), [days]);
  const shown = useMemo(() => (onlyDiff ? detail.filter((r) => r.level !== "Xanh") : detail), [detail, onlyDiff]);
  const period = (from === to ? `Ngày ${vn(from)}` : `Từ ngày ${vn(from)} đến ngày ${vn(to)}`) + (shift ? ` — Ca ${shift}` : "");
  const notes = [
    `Mức sai lệch so theo tổng số chuyến của từng cặp Ngày + Ca + Số xe + Máy xúc: % lệch = |Vận tải − Khai thác| ÷ số lớn hơn. Xanh = khớp; Vàng = lệch đến ${YELLOW_MAX_PCT}% (cần xem xét); Đỏ = lệch trên ${YELLOW_MAX_PCT}% hoặc một bên chưa báo (bất thường). Ngưỡng ${YELLOW_MAX_PCT}% là ngưỡng mặc định — chưa có màn khai báo ngưỡng.`,
    "Nguồn chuẩn: sản lượng tính theo chuyến Vận tải đã báo; số Khai thác dùng để đối chiếu. Sai lệch xử lý ở màn Đối chiếu (sửa, gộp chuyến, yêu cầu sửa, duyệt); nhật ký chỉnh sửa xem ở biểu tượng (i) của từng chuyến.",
    "Nguồn thứ 3 (Lệnh sản xuất / Điều phối) chưa đưa vào đối soát.",
    lockDay ? `Khoá sổ: số liệu tháng trước khoá sau ngày ${lockDay} hằng tháng (không thêm / sửa / xoá được nữa).` : lockDay === null ? "Khoá sổ: chưa đặt ngày khoá sổ hằng tháng." : "",
  ].filter(Boolean);
  const loading = summary.isLoading || rec.isLoading;
  const failed = summary.isError || rec.isError;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Thời gian bắt đầu
          <input type="date" className={SEL} value={from} onChange={(e) => setFrom(e.target.value)} />
        </label>
        <label className="flex items-center gap-1">Thời gian kết thúc
          <input type="date" className={SEL} value={to} onChange={(e) => setTo(e.target.value)} />
        </label>
        <label className="flex items-center gap-1">Ca
          <select className={SEL} value={shift} onChange={(e) => setShift(e.target.value)}>
            <option value="">Tất cả</option>
            {["1", "2", "3"].map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1">Bảng chi tiết
          <select className={SEL} value={onlyDiff ? "diff" : "all"} onChange={(e) => setOnlyDiff(e.target.value === "diff")}>
            <option value="diff">Chỉ cặp sai lệch (vàng, đỏ)</option>
            <option value="all">Tất cả các cặp</option>
          </select>
        </label>
        <span className="text-xs text-slate-500">Nguồn: màn Đối chiếu, tối đa {MAX_DAYS} ngày mỗi lần xem.</span>
        <Button size="sm" variant="outline" className="ml-auto" disabled={!days.length} onClick={() => void exportDoiSoat(days, shown, period, notes, lockDay)}>
          <Download className="h-4 w-4" /> Tải xuống (Excel)
        </Button>
        <PrintButton target={paperRef} title={`${TITLE} ${period}`} disabled={!!error || loading} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto max-w-[1400px] border bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ fontFamily: "'Times New Roman', serif" }}>
          <FormHeading unit={UNIT} title={TITLE} period={period} />
          {error ? (
            <div className="py-10 text-center text-red-600">{error}</div>
          ) : loading ? (
            <div className="py-10 text-center text-slate-500">Đang tải…</div>
          ) : failed ? (
            <div className="py-10 text-center text-red-600">Không tải được số liệu Đối chiếu (có thể tài khoản chưa có quyền xem Đối chiếu).</div>
          ) : (
            <>
              <div className="mb-1 font-bold">I. TỔNG HỢP KẾT QUẢ ĐỐI SOÁT THEO NGÀY, CA</div>
              <table className="mb-4 w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${TD} text-[14pt] w-10 bg-[#dbe5f1]`}>TT</th>
                    {DAY_COLS.map((c) => <th key={c} className={`${TD} text-[14pt] bg-[#dbe5f1] text-center font-bold`}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {days.length === 0 && (
                    <tr><td colSpan={DAY_COLS.length + 1} className={`${TD} py-6 text-center italic text-slate-500`}>Không có chuyến nào trong kỳ / bộ lọc này.</td></tr>
                  )}
                  {days.map((d, i) => (
                    <tr key={`${d.date}-${d.shift}`}>
                      <td className={`${TD} text-center`}>{i + 1}</td>
                      <td className={`${TD} text-center`}>{vn(d.date)}</td>
                      <td className={`${TD} text-center`}>{d.shift}</td>
                      <Num v={d.pairs} /><Num v={d.vt} /><Num v={d.kt} /><Num v={d.diff} />
                      <td className={`${TD} text-right tabular-nums`}>{pctText(d.pct)}</td>
                      <Num v={d.green} cls="bg-emerald-50" /><Num v={d.yellow} cls="bg-amber-50" /><Num v={d.red} cls="bg-red-50" />
                      <Num v={d.approved} /><Num v={d.pending} /><Num v={d.revision} />
                      <td className={`${TD} text-center`}>{lockDay === undefined ? "" : lockDay === null ? "Chưa khoá" : isLocked(d.date, lockDay) ? "Đã khoá" : "Chưa khoá"}</td>
                    </tr>
                  ))}
                  {days.length > 0 && (
                    <tr className="bg-amber-50 font-bold">
                      <td className={TD} />
                      <td className={`${TD} text-center`} colSpan={2}>Cộng</td>
                      <Num v={total.pairs} /><Num v={total.vt} /><Num v={total.kt} /><Num v={total.diff} />
                      <td className={`${TD} text-right tabular-nums`}>{pctText(total.pct)}</td>
                      <Num v={total.green} /><Num v={total.yellow} /><Num v={total.red} />
                      <Num v={total.approved} /><Num v={total.pending} /><Num v={total.revision} />
                      <td className={TD} />
                    </tr>
                  )}
                </tbody>
              </table>

              <div className="mb-1 font-bold">II. CHI TIẾT SAI LỆCH THEO XE – MÁY XÚC{onlyDiff ? " (chỉ các cặp mức vàng, đỏ)" : ""}</div>
              <table className="w-full border-collapse">
                <thead>
                  <tr>
                    <th className={`${TD} text-[14pt] w-10 bg-[#dbe5f1]`}>TT</th>
                    {DETAIL_COLS.map((c) => <th key={c} className={`${TD} text-[14pt] bg-[#dbe5f1] text-center font-bold`}>{c}</th>)}
                  </tr>
                </thead>
                <tbody>
                  {shown.length === 0 && (
                    <tr><td colSpan={DETAIL_COLS.length + 1} className={`${TD} py-6 text-center italic text-slate-500`}>{days.length ? "Không có cặp nào sai lệch — số chuyến hai bên khớp." : "Không có số liệu."}</td></tr>
                  )}
                  {shown.slice(0, MAX_DETAIL).map((r, i) => (
                    <tr key={`${r.date}-${r.shift}-${r.vehicle}-${r.excavator}-${i}`}>
                      <td className={`${TD} text-center`}>{i + 1}</td>
                      <td className={`${TD} text-center`}>{vn(r.date)}</td>
                      <td className={`${TD} text-center`}>{r.shift}</td>
                      <td className={TD}>{r.vehicle}</td>
                      <td className={TD}>{r.excavator}</td>
                      <Num v={r.vt} /><Num v={r.kt} /><Num v={r.diff} />
                      <td className={`${TD} text-right tabular-nums`}>{pctText(r.pct)}</td>
                      <td className={`${TD} text-center font-semibold ${LEVEL_BG[r.level]}`}>{r.level}</td>
                      <td className={TD}>{r.reason}</td>
                      <td className={TD}>{r.cargo}</td>
                      <td className={`${TD} ${r.handling === "Đã duyệt" ? "" : "text-red-700"}`}>{r.handling}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {shown.length > MAX_DETAIL && (
                <div className="mt-1 text-red-600">Có {shown.length.toLocaleString("vi-VN")} cặp — màn hình in {MAX_DETAIL.toLocaleString("vi-VN")} cặp đầu; tải Excel để có đủ, hoặc thu hẹp ngày / chọn ca.</div>
              )}
              <div className="mt-3 font-bold">III. NGUỒN THỨ 3 — LỆNH SẢN XUẤT (ĐIỀU PHỐI)</div>
              <div className="italic">Chưa đưa vào đối soát: phần mềm hiện so hai nguồn Vận tải ↔ Khai thác.</div>
            </>
          )}
          <ul className="mt-3 list-disc pl-5 italic text-slate-600">
            {notes.map((n) => <li key={n}>{n}</li>)}
          </ul>
          <Signers names={SIGNERS} />
        </div>
      </div>
    </div>
  );
}

function Num({ v, cls = "" }: { v: number | null; cls?: string }) {
  return <td className={`${TD} text-right tabular-nums ${cls}`}>{num(v)}</td>;
}
