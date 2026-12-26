import { useQuery } from "@tanstack/react-query";
import { ChevronRight, FileText, FolderOpen, PanelLeftClose, PanelLeftOpen, Save, Search, Download } from "lucide-react";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { useEmbedAutoHeight } from "@/hooks/useEmbedAutoHeight";
import { useFitViewport } from "@/hooks/useFitViewport";
import { createCatalogService } from "@/modules/catalog/catalogService";
import type { ReportCommand } from "./conveyor/ConveyorReportPage";
import ReportVersionNodes from "./ReportVersionNodes";
import { FreezePanes } from "./FreezePanes"; // cố định hàng tiêu đề / cột đầu cho mọi báo cáo (2026-12-24)
import { orderGroupItems } from "./headOrder";
import { reportKeyOf } from "./reportKey";
import { hasSheetModel } from "./sheet/sheetModels";
import { ALL_STAT_REPORTS, hasData, slugOf, statBySlug, type StatReport } from "./stat/statReports";

const ReportPage = lazy(() => import("./conveyor/ConveyorReportPage"));
const OutBunkerPage = lazy(() => import("./conveyor/OutBunkerReportPage"));
const MatrixPage = lazy(() => import("./conveyor/MatrixReportPage"));
const PivotPage = lazy(() => import("./conveyor/PivotReportPage"));
const TargetPage = lazy(() => import("./stat/NtChiTieuPage"));
const DynamicPage = lazy(() => import("./conveyor/DynamicReportPage"));
const SheetPage = lazy(() => import("./sheet/SheetReportPage"));
// 2026-12-20 (chủ dự án: "đưa hết vào Đầu báo cáo. Và chia thư mục ra"): các biểu I–IV (HĐ 9197 + Phòng Kế toán) là thư mục của màn này
const StatBody = lazy(() => import("./stat/StatReportWorkspace").then((m) => ({ default: m.ReportBody })));
const service = createCatalogService<{ id?: number; code?: string; name?: string; groupName?: string; note?: string }>("/report-heads");

/** Bỏ dấu + chữ thường để tìm "bang tai" ra "Băng tải". */
const fold = (s: string | undefined) =>
  (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/g, "d").toLowerCase();

/**
 * Màn Báo cáo (2026-12-12, theo ảnh mẫu chủ dự án gửi): trái là DANH SÁCH báo cáo (tìm kiếm, đánh số, thu gọn được), phải là
 * vùng xem trước — bấm tên báo cáo thì nhập chữ / chọn người ký ở khung trái của nó và tờ báo cáo hiện ngay bên phải.
 */
export default function ReportWorkspace() {
  const { id } = useParams();
  const navigate = useNavigate();
  const [collapsed, setCollapsed] = useState(false);
  const [q, setQ] = useState("");
  const ref = useRef<HTMLDivElement>(null);
  // đo khung lưới bên trong, KHÔNG đo khối ngoài có min-h-full (min-h-full = cao bằng iframe → iframe cao dần mãi); 64 = lề p-3 (24) + 40
  useEmbedAutoHeight(ref, 64);

  const list = useQuery({
    queryKey: ["/report-heads", "workspace"],
    queryFn: () => service.getAll({ page: 0, size: 200, sort: "id,asc" }),
    staleTime: 0,
  });
  const heads = useMemo(() => list.data?.content ?? [], [list.data]);
  const shown = useMemo(() => {
    const key = fold(q.trim());
    return heads
      .map((h, i) => ({ h, no: i + 1 }))
      .filter(({ h }) => !key || fold(h.name).includes(key) || fold(h.code).includes(key) || fold(h.note).includes(key) || fold(h.groupName).includes(key));
  }, [heads, q]);
  /** Cây cấp 1: nhóm báo cáo (tên file) theo thứ tự xuất hiện; báo cáo chưa xếp nhóm vào nhóm "Chưa xếp nhóm". */
  const groups = useMemo(() => {
    const out: { name: string; items: typeof shown }[] = [];
    for (const it of shown) {
      const name = (it.h.groupName ?? "").trim() || "Chưa xếp nhóm";
      let g = out.find((x) => x.name === name);
      if (!g) out.push((g = { name, items: [] }));
      g.items.push(it);
    }
    return out.map((g) => ({ ...g, items: orderGroupItems(g.items, (it) => it.h.code) }));
  }, [shown]);
  const [closedGroups, setClosedGroups] = useState<Set<string>>(new Set());
  const searching = q.trim() !== "";
  const toggleGroup = (name: string) =>
    setClosedGroups((prev) => {
      const next = new Set(prev);
      if (next.has(name)) next.delete(name);
      else next.add(name);
      return next;
    });
  const current = heads.find((h) => String(h.id) === id);
  // biểu thống kê: URL /bao-cao/dau-bao-cao/HD9197-1.4, /bao-cao/dau-bao-cao/KT-1A (mã chữ, không lẫn id số của đầu báo cáo)
  const statCurrent = !current && id && !/^\d+$/.test(id) ? statBySlug(id) : undefined;
  /** Thư mục biểu thống kê (I–IV) đứng sau các nhóm đầu báo cáo, cùng ô tìm kiếm. */
  const statGroups = useMemo(() => {
    const key = fold(q.trim());
    const out: { name: string; items: StatReport[] }[] = [];
    for (const r of ALL_STAT_REPORTS) {
      if (key && ![r.code, r.name, r.content, r.group, slugOf(r)].some((s) => fold(s).includes(key))) continue;
      let g = out.find((x) => x.name === r.group);
      if (!g) out.push((g = { name: r.group, items: [] }));
      g.items.push(r);
    }
    return out;
  }, [q]);
  // Cây: mỗi báo cáo thả xuống các phiên bản đã lưu; bấm tên báo cáo = bản gốc, bấm nhánh = xem / chỉnh sửa bản đó
  const [expanded, setExpanded] = useState<Set<string>>(new Set());
  const [command, setCommand] = useState<ReportCommand | null>(null);
  const [activeVersion, setActiveVersion] = useState<number | null>(null);
  const keyOf = reportKeyOf;
  const setOpen = (k: string, open: boolean) =>
    setExpanded((prev) => {
      const next = new Set(prev);
      if (open) next.add(k);
      else next.delete(k);
      return next;
    });
  const send = (mode: ReportCommand["mode"], key: string, vid?: number) => setCommand({ key, mode, id: vid, nonce: Date.now() });
  /** Mở một phiên bản của báo cáo h: chuyển sang báo cáo đó (nếu đang ở báo cáo khác) rồi gửi lệnh. */
  const openVersion = (h: { id?: number; code?: string }, mode: "view" | "edit", vid: number) => {
    if (String(h.id) !== id) navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`);
    send(mode, keyOf(h), vid);
  };
  const reportKey = current ? keyOf(current) : "";

  // Mở thẳng một báo cáo (đường dẫn, F5): cuộn danh sách tới mục đang chọn nếu nó khuất. Bấm chọn trong danh sách thì
  // mục đã nằm trong khung nên không cuộn — danh sách đứng yên đúng chỗ (chủ dự án 2026-12-20).
  const navRef = useRef<HTMLElement>(null);
  const asideRef = useRef<HTMLElement>(null); // danh sách báo cáo: cao vừa màn hình (hooks/useFitViewport)
  useFitViewport(asideRef, { narrowFraction: 0.45 }, collapsed);
  const listReady = !list.isLoading;
  useEffect(() => {
    const nav = navRef.current;
    const el = nav?.querySelector<HTMLElement>("[data-active]");
    if (!nav || !el) return;
    const top = el.getBoundingClientRect().top - nav.getBoundingClientRect().top;
    if (top < 0 || top + el.offsetHeight > nav.clientHeight) nav.scrollTop += top - (nav.clientHeight - el.offsetHeight) / 2;
  }, [id, listReady, collapsed]);

  const toggle = (
    <button
      type="button"
      onClick={() => setCollapsed((v) => !v)}
      className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-2.5 text-sm font-medium text-slate-700 shadow-sm hover:bg-slate-50"
      title={collapsed ? "Hiện danh sách" : "Thu gọn danh sách"}
    >
      {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <PanelLeftClose className="h-4 w-4" />}
      Danh sách
    </button>
  );

  return (
    <div className="min-h-full bg-[#eef2f9] p-3">
      <div ref={ref} className={`grid items-start gap-3 ${collapsed ? "" : "lg:grid-cols-[260px_minmax(0,1fr)] xl:grid-cols-[320px_minmax(0,1fr)]"}`}>
        {!collapsed && (
          <aside ref={asideRef} className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-2">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-slate-800">Danh sách báo cáo</h2>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{heads.length + ALL_STAT_REPORTS.length}</span>
              </div>
              <button type="button" onClick={() => setCollapsed(true)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-slate-600" title="Thu gọn">
                <PanelLeftClose className="h-4 w-4" />
              </button>
            </div>
            <div className="px-3 pt-3">
              <label className="flex h-9 items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 text-sm focus-within:border-blue-400 focus-within:ring-2 focus-within:ring-blue-100">
                <Search className="h-4 w-4 text-slate-400" />
                <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Tìm tên, mã báo cáo…" className="w-full bg-transparent outline-none placeholder:text-slate-400" />
              </label>
            </div>
            <nav ref={navRef} className="mt-2 min-h-[120px] flex-1 overflow-y-auto px-2 pb-2">
              {list.isLoading && <div className="px-3 py-6 text-center text-sm text-slate-400">Đang tải…</div>}
              {!list.isLoading && shown.length === 0 && statGroups.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-slate-400">{heads.length === 0 ? "Chưa có báo cáo nào." : "Không có báo cáo khớp."}</div>
              )}
              {groups.map((g) => {
                const groupOpen = searching || !closedGroups.has(g.name);
                return (
                  <div key={g.name} className="mb-1">
                    <button
                      type="button"
                      onClick={() => toggleGroup(g.name)}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-left text-[13px] font-bold text-slate-800 hover:bg-slate-50"
                      aria-expanded={groupOpen}
                      title={g.name}
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${groupOpen ? "rotate-90" : ""}`} />
                      <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
                      <span className="min-w-0 flex-1 break-words leading-snug">{g.name}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-500">{g.items.length}</span>
                    </button>
                    {groupOpen && (
                      <div className="ml-3 border-l border-slate-100 pl-1">
              {g.items.map(({ h, no }) => {
                const active = String(h.id) === id;
                const k = keyOf(h);
                const open = expanded.has(k);
                return (
                  <div key={h.id} className="mb-0.5">
                    <div data-active={active || undefined} className={`group relative flex items-center rounded-lg transition-colors ${active && activeVersion == null ? "bg-blue-100 font-semibold text-blue-800 ring-1 ring-blue-300" : "text-slate-700 hover:bg-slate-50"}`}>
                      {active && activeVersion == null && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-blue-600" />}
                      <button
                        type="button"
                        onClick={() => setOpen(k, !open)}
                        className="ml-1 rounded p-1 text-slate-400 hover:bg-slate-200 hover:text-slate-700"
                        title={open ? "Thu gọn các bản đã lưu" : "Xem các bản đã lưu"}
                        aria-expanded={open}
                      >
                        <ChevronRight className={`h-4 w-4 transition-transform ${open ? "rotate-90" : ""}`} />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (!active) navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`);
                          send("new", k);
                        }}
                        className="flex min-w-0 flex-1 items-center gap-2.5 py-2.5 pl-1 pr-2.5 text-left text-sm"
                      >
                        <span className={`flex h-6 min-w-[28px] items-center justify-center rounded-md px-1 text-[11px] font-bold ${active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-slate-200"}`}>
                          {String(no).padStart(2, "0")}
                        </span>
                        <span className="leading-snug">{h.name}</span>
                      </button>
                    </div>
                    {open && (
                      <ReportVersionNodes
                        reportKey={k}
                        name={h.name ?? ""}
                        activeId={active ? activeVersion : null}
                        onView={(vid) => openVersion(h, "view", vid)}
                        onEdit={(vid) => openVersion(h, "edit", vid)}
                        onDeleted={(vid) => {
                          if (active && activeVersion === vid) send("new", k);
                        }}
                      />
                    )}
                  </div>
                );
              })}
                      </div>
                    )}
                  </div>
                );
              })}
              {statGroups.map((g) => {
                const groupOpen = searching || !closedGroups.has(g.name);
                return (
                  <div key={g.name} className="mb-1">
                    <button
                      type="button"
                      onClick={() => toggleGroup(g.name)}
                      className="flex w-full items-center gap-1.5 rounded-lg px-2 py-2 text-left text-[13px] font-bold text-slate-800 hover:bg-slate-50"
                      aria-expanded={groupOpen}
                      title={g.name}
                    >
                      <ChevronRight className={`h-4 w-4 shrink-0 text-slate-400 transition-transform ${groupOpen ? "rotate-90" : ""}`} />
                      <FolderOpen className="h-4 w-4 shrink-0 text-amber-500" />
                      <span className="min-w-0 flex-1 break-words leading-snug">{g.name}</span>
                      <span className="rounded-full bg-slate-100 px-1.5 text-[11px] font-semibold text-slate-500">{g.items.length}</span>
                    </button>
                    {groupOpen && (
                      <div className="ml-3 border-l border-slate-100 pl-1">
                        {g.items.map((r) => {
                          const active = statCurrent === r;
                          return (
                            <button
                              key={r.code}
                              type="button"
                              onClick={() => navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${slugOf(r)}`)}
                              data-active={active || undefined}
                              className={`group relative mb-0.5 flex w-full items-center gap-2.5 rounded-lg py-2.5 pl-2 pr-2.5 text-left text-sm ${active ? "bg-blue-100 font-semibold text-blue-800 ring-1 ring-blue-300" : "text-slate-700 hover:bg-slate-50"}`}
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
            <Suspense fallback={<div className="rounded-xl bg-white p-6 text-sm text-slate-500 shadow-sm">Đang tải…</div>}>
              {hasSheetModel(current.code) ? (
                <SheetPage
                  key={reportKey}
                  name={current.name ?? ""}
                  code={current.code ?? ""}
                  reportKey={reportKey}
                  leading={collapsed ? toggle : undefined}
                  command={command}
                  onSaved={() => setOpen(reportKey, true)}
                  onActiveVersion={setActiveVersion}
                />
              ) : (() => {
                const Page = reportKey === "xuc-ra-bunke" ? OutBunkerPage : reportKey === "tk-bang-tai" ? MatrixPage : reportKey === "san-luong" ? PivotPage : reportKey === "chi-tieu" ? TargetPage : reportKey === "bao-cao-dong" || reportKey === "soat-cd" || reportKey === "hs-ngay-mua" || reportKey === "chenh-lech-tdia" || reportKey === "ca-xe-sx" || reportKey === "vuot-may-xuc" ? DynamicPage : ReportPage;
                return (
              <Page
                key={reportKey}
                name={current.name ?? ""}
                reportKey={reportKey}
                leading={collapsed ? toggle : undefined}
                command={command}
                onSaved={() => setOpen(reportKey, true)}
                onActiveVersion={setActiveVersion}
              />
                );
              })()}
            </Suspense>
            </FreezePanes>
          ) : statCurrent ? (
            <FreezePanes>
            <Suspense fallback={<div className="rounded-xl bg-white p-6 text-sm text-slate-500 shadow-sm">Đang tải…</div>}>
              <StatBody key={statCurrent.code} r={statCurrent} leading={collapsed ? toggle : undefined} />
            </Suspense>
            </FreezePanes>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
                {collapsed && toggle}
                <h1 className="text-sm font-bold text-slate-800">{id && !list.isLoading ? "Không tìm thấy báo cáo" : "Chưa chọn báo cáo"}</h1>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" disabled><Save className="h-4 w-4" /> Lưu chữ và người ký</Button>
                  <Button size="sm" variant="outline" disabled><Download className="h-4 w-4" /> Tải xuống (Excel)</Button>
                </div>
              </div>
              <div className="flex min-h-[420px] flex-col items-center justify-center gap-2 bg-slate-50/70 px-6 py-16 text-center">
                <span className="flex h-16 w-16 items-center justify-center rounded-2xl bg-white text-slate-400 shadow-sm ring-1 ring-slate-200">
                  <FileText className="h-8 w-8" />
                </span>
                <div className="mt-2 text-base font-semibold text-slate-700">Chọn một báo cáo từ danh sách</div>
                <div className="text-sm text-slate-400">Bản xem trước và nút xuất file sẽ hiện ở vùng này.</div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
