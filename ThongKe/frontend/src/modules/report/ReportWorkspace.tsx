import { useQuery } from "@tanstack/react-query";
import { FileText, PanelLeftClose, PanelLeftOpen, Save, Search, Settings2, Download } from "lucide-react";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { useEmbedAutoHeight } from "@/hooks/useEmbedAutoHeight";
import { createCatalogService } from "@/modules/catalog/catalogService";

const ReportPage = lazy(() => import("./conveyor/ConveyorReportPage"));
const service = createCatalogService<{ id?: number; code?: string; name?: string; note?: string }>("/report-heads");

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
  useEmbedAutoHeight(ref, 40);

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
      .filter(({ h }) => !key || fold(h.name).includes(key) || fold(h.code).includes(key) || fold(h.note).includes(key));
  }, [heads, q]);
  const current = heads.find((h) => String(h.id) === id);
  const reportKey = current ? ((current.code ?? "").trim().toUpperCase() === "BANG-TAI" ? "bang-tai" : `head-${current.id}`) : "";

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
    <div ref={ref} className="min-h-full bg-[#eef2f9] p-3">
      <div className={`grid items-start gap-3 ${collapsed ? "" : "lg:grid-cols-[320px_minmax(0,1fr)]"}`}>
        {!collapsed && (
          <aside className="flex flex-col overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm lg:sticky lg:top-2 lg:max-h-[720px]">
            <div className="flex items-center justify-between gap-2 border-b border-slate-100 px-4 py-3">
              <div className="flex items-center gap-2">
                <h2 className="text-[15px] font-bold text-slate-800">Danh sách báo cáo</h2>
                <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">{heads.length}</span>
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
            <nav className="mt-2 min-h-[120px] flex-1 overflow-y-auto px-2 pb-2">
              {list.isLoading && <div className="px-3 py-6 text-center text-sm text-slate-400">Đang tải…</div>}
              {!list.isLoading && shown.length === 0 && (
                <div className="px-3 py-6 text-center text-sm text-slate-400">{heads.length === 0 ? "Chưa có báo cáo nào." : "Không có báo cáo khớp."}</div>
              )}
              {shown.map(({ h, no }) => {
                const active = String(h.id) === id;
                return (
                  <button
                    key={h.id}
                    type="button"
                    onClick={() => navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`)}
                    className={`group relative mb-0.5 flex w-full items-center gap-3 rounded-lg px-2.5 py-2.5 text-left text-sm transition-colors ${
                      active ? "bg-blue-50 font-semibold text-blue-800" : "text-slate-700 hover:bg-slate-50"
                    }`}
                  >
                    {active && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-blue-600" />}
                    <span className={`flex h-6 min-w-[28px] items-center justify-center rounded-md px-1 text-[11px] font-bold ${active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-500 group-hover:bg-slate-200"}`}>
                      {String(no).padStart(2, "0")}
                    </span>
                    <span className="leading-snug">{h.name}</span>
                  </button>
                );
              })}
            </nav>
            <div className="border-t border-slate-100 px-3 py-2">
              <Link to={ROUTES.BAO_CAO.QUAN_LY} className="flex items-center gap-1.5 rounded-md px-2 py-1.5 text-xs font-medium text-slate-500 hover:bg-slate-50 hover:text-blue-700">
                <Settings2 className="h-3.5 w-3.5" /> Quản lý danh sách (thêm, sửa, xóa)
              </Link>
            </div>
          </aside>
        )}

        <div className="min-w-0">
          {current ? (
            <Suspense fallback={<div className="rounded-xl bg-white p-6 text-sm text-slate-500 shadow-sm">Đang tải…</div>}>
              <ReportPage key={reportKey} name={current.name ?? ""} reportKey={reportKey} leading={collapsed ? toggle : undefined} />
            </Suspense>
          ) : (
            <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
              <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
                {collapsed && toggle}
                <h1 className="text-sm font-bold text-slate-800">{id && !list.isLoading ? "Không tìm thấy báo cáo" : "Chưa chọn báo cáo"}</h1>
                <div className="ml-auto flex gap-2">
                  <Button size="sm" variant="outline" disabled><Save className="h-4 w-4" /> Lưu chữ và người ký</Button>
                  <Button size="sm" variant="outline" disabled><Download className="h-4 w-4" /> Tải Excel</Button>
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
