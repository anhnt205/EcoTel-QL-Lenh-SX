import { CheckCircle2, ChevronRight, CircleAlert, FileText, FolderOpen, PanelLeftClose, PanelLeftOpen, Search } from "lucide-react";
import { lazy, Suspense, useMemo, useRef, useState, type ReactNode } from "react";
import { useFitViewport } from "@/hooks/useFitViewport";
import { useNavigate, useParams } from "react-router-dom";
import { ROUTES } from "@/constants/routes";
import { useEmbedAutoHeight } from "@/hooks/useEmbedAutoHeight";
import { KHOAN_CONFIG, THE_KHO_CONFIG } from "@/modules/deptentry/entryConfigs";
import { FormHeading, Signers } from "./CrossFormPaper";
import { ALL_STAT_REPORTS, hasData, slugOf, statBySlug, type StatEmbed, type StatForm, type StatReport } from "./statReports";
import LegacyLinks from "./LegacyLinks";
import { FreezePanes } from "../FreezePanes"; // cố định hàng tiêu đề / cột đầu (2026-12-24)

const CrossFormPaper = lazy(() => import("./CrossFormPaper"));
const Pxvt04Paper = lazy(() => import("./Pxvt04Paper"));
const TtlPaper = lazy(() => import("./TtlPaper"));
const NtDocPaper = lazy(() => import("./NtDocPaper"));
const NtDocManual = lazy(() => import("./NtDocManual"));
const DpPaper = lazy(() => import("./DpPaper"));
const DoiSoatPaper = lazy(() => import("./DoiSoatPaper"));
const KhoanView = lazy(() => import("@/modules/deptentry/SheetProductionView").then((m) => ({ default: m.SheetProductionView })));
const CoKhiView = lazy(() => import("@/modules/deptentry/CoKhiProductionView").then((m) => ({ default: m.CoKhiProductionView })));
const QuickProductionView = lazy(() => import("@/modules/dataentry/quickproduction/QuickProductionView"));
const ReconciliationPage = lazy(() => import("@/modules/reconciliation/pages/ReconciliationPage").then((m) => ({ default: m.ReconciliationPage })));
const TheKhoPage = lazy(() => import("@/modules/deptentry/TheKhoPage"));
const FuelSettlementPage = lazy(() => import("@/modules/production/FuelSettlementPage"));

const fold = (s: string | undefined) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/g, "d").toLowerCase();

/** Bảng có sẵn của Thống kê, dùng lại (không làm trùng); khi xem ở đây có đầu biểu chuẩn (2026-12-20: "đưa header, tiêu đề vào cho đủ"). */
function Embedded({ which }: { which: StatEmbed }) {
  if (which === "khoan") return <KhoanView config={KHOAN_CONFIG} paperUnit="Công trường Khoan" />;
  if (which === "coKhi") return <CoKhiView paper={{ unit: "Cơ khí cầu đường", formCode: "Mẫu 07B-CKCĐ" }} />;
  if (which === "sangTuyen") return <QuickProductionView side="sangTuyen" paper={{ unit: "Công trường Sàng tuyển tiêu thụ", title: "Báo cáo sản lượng than sàng tuyển và tiêu thụ" }} />;
  if (which === "doiChieu") return <ReconciliationPage />;
  if (which === "theKho") return <TheKhoPage config={THE_KHO_CONFIG} />;
  return <FuelSettlementPage />;
}

/** Biểu chưa có số: đúng khung cột (và các dòng cố định nếu mẫu có), không một con số nào. */
function TemplatePaper({ form }: { form: Extract<StatForm, { kind: "template" }> }) {
  const blankRows = form.fixedRows ?? ["", "", ""];
  const TD = "border border-black px-1.5 py-1";
  return (
    <div className="overflow-x-auto bg-slate-100 p-4">
      <div className="mx-auto max-w-[1100px] border bg-white px-8 py-8 text-[13px] text-black shadow-md" style={{ fontFamily: "'Times New Roman', serif" }}>
        <FormHeading unit="……………" formCode={form.formCode} title={form.title} period="Ngày …… tháng …… năm ……" />
        <table className="w-full border-collapse">
          <thead>
            <tr>{form.columns.map((c) => <th key={c} className={`${TD} bg-[#dbe5f1] text-center font-bold`}>{c}</th>)}</tr>
          </thead>
          <tbody>
            {blankRows.map((label, i) => (
              <tr key={i}>
                {form.columns.map((c, j) => (
                  <td key={c} className={`${TD} h-7 ${j === 0 ? "text-center" : ""}`}>{j === 0 ? i + 1 : j === 1 && form.fixedRows ? label : ""}</td>
                ))}
              </tr>
            ))}
            <tr>
              <td colSpan={form.columns.length} className={`${TD} py-4 text-center italic text-amber-700`}>
                Chưa có dữ liệu trong phần mềm Thống kê — khung biểu mẫu để tham chiếu, chưa có số.
              </td>
            </tr>
          </tbody>
        </table>
        <Signers names={form.signers} />
      </div>
    </div>
  );
}

/** Dòng tên biểu (gọn) — 2026-12-21 chủ dự án "Đẩy form lên trước": biểu hiện ngay dưới tên, thông tin biểu chuyển xuống dưới. */
function ReportHeader({ r, leading }: { r: StatReport; leading?: ReactNode }) {
  const ready = hasData(r);
  return (
    <div className="border-b border-slate-200 px-4 py-2.5">
      <div className="flex flex-wrap items-center gap-2">
        {leading}
        <h1 className="text-[15px] font-bold text-slate-800">{r.code} {r.name}</h1>
        <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${ready ? "bg-emerald-50 text-emerald-700" : "bg-amber-50 text-amber-700"}`}>
          {ready ? <CheckCircle2 className="h-3.5 w-3.5" /> : <CircleAlert className="h-3.5 w-3.5" />}
          {ready ? "Có số liệu" : "Chưa có dữ liệu"}
        </span>
        <span className="ml-auto text-xs text-slate-400">{r.caption ?? "Bảng 5 — Phụ lục HĐ 9197/HĐ-TCS-KH"}</span>
      </div>
    </div>
  );
}

/** Thông tin biểu (nơi nhận, tần suất, nội dung, nguồn số liệu, còn thiếu) — thu gọn, nằm dưới biểu. */
function ReportInfo({ r }: { r: StatReport }) {
  const row = (k: string, v: string, warn = false) => (
    <>
      <dt className={`font-semibold ${warn ? "text-amber-700" : "text-slate-500"}`}>{k}</dt>
      <dd className={warn ? "text-amber-800" : ""}>{v}</dd>
    </>
  );
  return (
    <details className="group border-t border-slate-200 px-4 py-2 text-[13px] text-slate-600">
      <summary className="cursor-pointer select-none font-semibold text-slate-500 hover:text-slate-700">
        Thông tin biểu: nơi nhận, tần suất, nguồn số liệu{r.missing ? <span className="ml-1 font-normal text-amber-700">· có phần chưa có số</span> : null}
      </summary>
      <dl className="mt-2 grid gap-x-6 gap-y-1 sm:grid-cols-[auto_minmax(0,1fr)]">
        {row("Đơn vị lập → nơi nhận", r.route)}
        {row("Tần suất", r.freq)}
        {row("Nội dung chính", r.content)}
        {row("Chức năng", r.cn)}
        {row("Nguồn số liệu", r.source)}
        {r.missing && row("Chưa có", r.missing, true)}
      </dl>
    </details>
  );
}

/** Thân một biểu (đầu biểu + các tab mẫu). Dùng cả ở màn Đầu báo cáo (2026-12-20: các biểu I–IV là thư mục của Đầu báo cáo). */
export function ReportBody({ r, leading }: { r: StatReport; leading?: ReactNode }) {
  const [tab, setTab] = useState(0);
  const form = r.forms[Math.min(tab, r.forms.length - 1)];
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <ReportHeader r={r} leading={leading} />
      {r.forms.length > 1 && (
        <div className="flex flex-wrap gap-1 border-b border-slate-200 px-3">
          {r.forms.map((f, i) => (
            <button
              key={f.label}
              type="button"
              onClick={() => setTab(i)}
              className={`-mb-px border-b-2 px-3 py-2 text-sm font-semibold ${i === tab ? "border-blue-600 text-blue-700" : "border-transparent text-slate-500 hover:text-slate-800"}`}
            >
              {f.label}
            </button>
          ))}
        </div>
      )}
      <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang tải…</div>}>
        {form.kind === "cross" && form.spec === "KT-TTL" ? <TtlPaper key={`${form.spec}|${form.unit ?? ""}`} defaultUnit={form.unit} /> : form.kind === "cross" && (form.spec === "KT-04A" || form.spec === "04B") ? <Pxvt04Paper key={`${form.spec}|${form.unit ?? ""}`} specId={form.spec} defaultUnit={form.unit} /> : form.kind === "cross" ? <CrossFormPaper key={`${form.spec}|${form.unit ?? ""}`} specId={form.spec} defaultUnit={form.unit} /> : form.kind === "dp" ? <DpPaper key={form.spec} specId={form.spec} /> : form.kind === "ntDoc" ? <NtDocPaper key={form.specA} specA={form.specA} specB={form.specB} headA={form.headA} headB={form.headB} fileCode={form.fileCode} /> : form.kind === "ntManual" ? <NtDocManual key={form.template} template={form.template} /> : form.kind === "embed" ? <Embedded which={form.embed} /> : form.kind === "legacy" ? <LegacyLinks codes={form.codes} /> : form.kind === "doiSoat" ? <DoiSoatPaper /> : <TemplatePaper form={form} />}
      </Suspense>
      <ReportInfo r={r} />
    </div>
  );
}

/**
 * Mục "Báo cáo thống kê" (2026-12-19): 13 biểu Bảng 5 HĐ 9197, cây thư mục I / II như màn Báo cáo nhưng danh sách RIÊNG (statReports.ts),
 * không dùng chung danh sách Đầu báo cáo.
 */
export default function StatReportWorkspace() {
  const { code } = useParams();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const asideRef = useRef<HTMLElement>(null); // danh sách báo cáo: cao vừa màn hình (hooks/useFitViewport)
  useFitViewport(asideRef, { narrowFraction: 0.45 }, collapsed);
  const [q, setQ] = useState("");
  const [closed, setClosed] = useState<Set<string>>(new Set());
  const ref = useRef<HTMLDivElement>(null);
  // đo khung lưới bên trong, KHÔNG đo khối ngoài có min-h-full (min-h-full = cao bằng iframe → iframe cao dần mãi); 64 = lề p-3 (24) + 40
  useEmbedAutoHeight(ref, 64);
  const current = statBySlug(code);
  const groups = useMemo(() => {
    const key = fold(q.trim());
    const out: { name: string; items: StatReport[] }[] = [];
    for (const r of ALL_STAT_REPORTS) {
      if (key && ![r.code, r.name, r.content, r.group].some((s) => fold(s).includes(key))) continue;
      let g = out.find((x) => x.name === r.group);
      if (!g) out.push((g = { name: r.group, items: [] }));
      g.items.push(r);
    }
    return out;
  }, [q]);
  const searching = q.trim() !== "";
  const toggle = (
    <button
      type="button"
      onClick={() => setCollapsed((v) => !v)}
      className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
    >
      {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
      Danh sách
    </button>
  );

  return (
    <div className="min-h-full bg-[#eef2f9] p-3">
      <div ref={ref} className={`grid items-start gap-3 ${collapsed ? "" : "lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]"}`}>
        {!collapsed && (
          <aside ref={asideRef} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-slate-800">Báo cáo thống kê</h2>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{ALL_STAT_REPORTS.length}</span>
              </div>
              <button type="button" onClick={() => setCollapsed(true)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="Thu gọn">
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            <div className="px-3 pt-3">
              <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                <Search className="h-4 w-4 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm số, tên báo cáo…" className="w-full bg-transparent outline-none placeholder:text-slate-400" />
              </label>
            </div>
            <nav className="mt-2 flex-1 overflow-y-auto px-2 pb-2">
              {groups.length === 0 && <div className="px-3 py-6 text-center text-sm text-slate-400">Không có báo cáo khớp.</div>}
              {groups.map((g) => {
                const open = searching || !closed.has(g.name);
                return (
                  <div key={g.name} className="mb-1">
                    <button
                      type="button"
                      onClick={() => setClosed((p) => { const n = new Set(p); if (n.has(g.name)) n.delete(g.name); else n.add(g.name); return n; })}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-left text-[13px] font-bold text-slate-800 hover:bg-slate-50"
                      aria-expanded={open}
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${open ? "rotate-90" : ""}`} />
                      <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
                      <span className="min-w-0 flex-1 break-words leading-snug">{g.name}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-500">{g.items.length}</span>
                    </button>
                    {open && (
                      <div className="ml-3 border-l border-slate-100 pl-1">
                        {g.items.map((r) => {
                          const active = current === r;
                          return (
                            <button
                              key={r.code}
                              type="button"
                              onClick={() => navigate(`${ROUTES.BAO_CAO.BAO_CAO_THONG_KE}/${slugOf(r)}`)}
                              className={`group relative mb-0.5 flex w-full items-center gap-2.5 rounded-lg py-2 pl-2 pr-2.5 text-left text-sm ${active ? "bg-blue-50 font-semibold text-blue-800" : "text-slate-700 hover:bg-slate-50"}`}
                            >
                              {active && <span className="absolute bottom-2 left-0 top-2 w-1 rounded-r bg-blue-600" />}
                              <span className={`flex h-6 min-w-[32px] items-center justify-center rounded-md px-1 text-[11px] font-bold ${active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-slate-200"}`}>{r.code}</span>
                              <span className="leading-snug">{r.name}</span>
                              {!hasData(r) && <span className="ml-auto h-2 w-2 shrink-0 rounded-full bg-amber-400" title="Chưa có dữ liệu" />}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </nav>
          </aside>
        )}
        <div className="min-w-0">
          {current ? (
            <FreezePanes>
              <ReportBody key={current.code} r={current} leading={collapsed ? toggle : undefined} />
            </FreezePanes>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex items-center gap-2 border-b border-slate-200 px-3 py-2">
                {collapsed && toggle}
                <h1 className="text-sm font-bold text-slate-800">{code ? "Không tìm thấy báo cáo" : "Chưa chọn báo cáo"}</h1>
              </div>
              <div className="flex min-h-[420px] flex-col items-center justify-center gap-2 bg-slate-50/70 px-6 py-16 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
                  <FileText className="h-8 w-8" />
                </span>
                <div className="mt-2 text-base font-semibold text-slate-700">Chọn một báo cáo từ danh sách</div>
                <div className="text-sm text-slate-400">13 biểu mẫu theo Bảng 5, Phụ lục hợp đồng 9197/HĐ-TCS-KH và các biểu gửi Phòng Kế toán (công trường, phân xưởng; tổng hợp của Tổ thống kê).</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
