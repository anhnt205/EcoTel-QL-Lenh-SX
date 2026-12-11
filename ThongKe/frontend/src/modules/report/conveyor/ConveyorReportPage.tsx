import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Download, Layers, Save, X } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConveyorForm from "./ConveyorForm";
import ConveyorPaper from "./ConveyorPaper";
import ListFilter from "./ListFilter";
import VersionList, { VERSIONS_KEY, versionLabel } from "./VersionList";
import { exportConveyor } from "./conveyorExcel";
import { blankDoc, buildConveyorSheet, defaultDoc, normalizeDoc, NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";
import { conveyorService, type VersionDetail, type VersionSnapshot } from "./conveyorService";

const cleanHidden = (v: Partial<ConveyorHidden> | null | undefined): ConveyorHidden => {
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  return v ? { areas: list(v.areas), floors: list(v.floors), excavators: list(v.excavators) } : NO_HIDDEN;
};

/**
 * Màn của MỘT báo cáo trong danh sách: trái nhập chữ / người ký, phải xem trước tờ báo cáo đổi theo ngay.
 * reportKey "bang-tai" = Băng tải – Bản kê (có bảng số liệu); "head-<id>" = báo cáo mới tạo, chưa có bảng.
 */
export default function ConveyorReportPage({ name, reportKey, leading }: { name: string; reportKey: string; leading?: ReactNode }) {
  const hasData = reportKey === "bang-tai";
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const client = useQueryClient();

  const rows = useQuery({ queryKey: ["report-documents", reportKey, "rows", year, month], queryFn: () => conveyorService.rows(year, month), staleTime: 0, enabled: hasData });
  const saved = useQuery({ queryKey: ["report-documents", reportKey, "doc", period], queryFn: () => conveyorService.document(reportKey, period), staleTime: 0 });

  /** Bản đang sửa chưa lưu, theo từng tháng — đổi tháng rồi quay lại không mất chữ đã gõ. */
  const [drafts, setDrafts] = useState<Record<string, ConveyorDoc>>({});
  const fromOtherMonth = !!saved.data?.savedPeriod && saved.data.savedPeriod !== period;
  const doc = drafts[period] ?? normalizeDoc(saved.data?.data, fromOtherMonth, hasData ? defaultDoc(year, month) : blankDoc(name, year, month), year, month);
  const dirty = !!drafts[period];
  const ready = saved.isSuccess;
  const edit = (patch: Partial<ConveyorDoc>) => ready && setDrafts((d) => ({ ...d, [period]: { ...(d[period] ?? doc), ...patch } }));

  // Bộ lọc nhóm vỉa / tầng xúc / máy xúc: giá trị người dùng tắt — nhớ theo máy và theo báo cáo
  const hiddenKey = `tk.report.${reportKey}.hidden`;
  const loadHidden = (): ConveyorHidden => {
    try {
      return cleanHidden(JSON.parse(localStorage.getItem(hiddenKey) ?? "null"));
    } catch {
      return NO_HIDDEN;
    }
  };
  const [hidden, setHidden] = useState<ConveyorHidden>(loadHidden);
  const changeHidden = (patch: Partial<ConveyorHidden>) => {
    const next = { ...hidden, ...patch };
    setHidden(next);
    try {
      localStorage.setItem(hiddenKey, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  // Phiên bản báo cáo (2026-12-12): Lưu → danh sách Ver.01, 02…; Sửa một bản dùng ảnh chụp số liệu lúc lưu của bản đó.
  const [screen, setScreen] = useState<"edit" | "list" | "view">("edit");
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  const snapshotRows = editing?.snapshot?.rows ?? null;
  const sourceRows = snapshotRows ?? rows.data ?? [];
  const sheet = useMemo(() => buildConveyorSheet(sourceRows, hidden), [sourceRows, hidden]);
  const hiddenCount =
    hidden.areas.filter((a) => sheet.options.areas.includes(a)).length +
    hidden.floors.filter((a) => sheet.options.floors.includes(a)).length +
    hidden.excavators.filter((a) => sheet.options.excavators.includes(a)).length;
  // ô đang gõ bên trái → làm sáng chỗ tương ứng trên tờ giấy bên phải
  const [active, setActive] = useState<string | null>(null);
  const focusField = (id: string) => {
    const wrap = document.querySelector<HTMLElement>(`[data-field="${id}"]`);
    const el = document.getElementById(id) ?? wrap?.querySelector<HTMLElement>("input, textarea, button");
    el?.scrollIntoView({ block: "nearest" });
    el?.focus({ preventScroll: true });
    // nháy xanh nhạt để thấy ô vừa nhảy tới
    el?.animate?.([{ backgroundColor: "#bae6fd" }, { backgroundColor: "#f0f9ff" }], { duration: 900, easing: "ease-out" });
  };

  const [busy, setBusy] = useState(false);
  const versionCount = useQuery({ queryKey: [VERSIONS_KEY, reportKey], queryFn: () => conveyorService.versions(reportKey), staleTime: 0 });
  const snapshot = (): VersionSnapshot => ({ rows: sourceRows, hidden });
  /** asNew: tạo phiên bản mới (mặc định); ngược lại ghi đè bản đang sửa. Xong → hiện danh sách. */
  const save = async (asNew: boolean) => {
    setBusy(true);
    try {
      const body = { period, data: doc, snapshot: snapshot() };
      const result = !asNew && editing ? await conveyorService.updateVersion(reportKey, editing.id, body) : await conveyorService.createVersion(reportKey, body);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      setEditing(null);
      setHidden(loadHidden());
      await client.invalidateQueries({ queryKey: [VERSIONS_KEY, reportKey] });
      await client.invalidateQueries({ queryKey: ["report-documents", reportKey, "doc"] });
      toast.success(`Đã lưu ${versionLabel(name, result)}`);
      setScreen("list");
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      toast.error(status === 403 ? "Bạn chưa có quyền Sửa ở mục Đầu báo cáo." : "Không lưu được, thử lại.");
    } finally {
      setBusy(false);
    }
  };
  const startEdit = (v: VersionDetail) => {
    const [y, m] = v.period.split("-").map(Number);
    setYear(y);
    setMonth(m);
    setDrafts((d) => ({ ...d, [v.period]: normalizeDoc(v.data, false, hasData ? defaultDoc(y, m) : blankDoc(name, y, m), y, m) }));
    setHidden(cleanHidden(v.snapshot?.hidden));
    setEditing(v);
    setScreen("edit");
  };
  const cancelEdit = () => {
    if (editing) setDrafts(({ [editing.period]: _x, ...rest }) => rest);
    setEditing(null);
    setHidden(loadHidden());
    setScreen("list");
  };

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";

  if (screen === "list") {
    return (
      <VersionList
        reportKey={reportKey}
        name={name}
        leading={leading}
        onBack={() => setScreen("edit")}
        onView={(v) => {
          setViewing(v);
          setScreen("view");
        }}
        onEdit={startEdit}
      />
    );
  }
  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vDoc = normalizeDoc(viewing.data, false, hasData ? defaultDoc(vy, vm) : blankDoc(name, vy, vm), vy, vm);
    const vSheet = buildConveyorSheet(viewing.snapshot?.rows ?? [], cleanHidden(viewing.snapshot?.hidden));
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
          {leading}
          <Button size="sm" variant="outline" onClick={() => setScreen("list")}>
            <ArrowLeft className="h-4 w-4" /> Danh sách
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800" title={versionLabel(name, viewing)}>{versionLabel(name, viewing)}</h1>
          <Button size="sm" variant="outline" onClick={() => startEdit(viewing)}>Sửa bản này</Button>
          {hasData && (
            <Button size="sm" variant="outline" onClick={() => void exportConveyor(vSheet, vDoc, vy, vm).catch(() => toast.error("Không tạo được file Excel."))}>
              <Download className="h-4 w-4" /> Tải Excel
            </Button>
          )}
        </div>
        <div className="bg-[#eef2f9] p-3">
          <ConveyorPaper doc={vDoc} sheet={vSheet} year={vy} month={vm} loading={false} hasData={hasData} activeField={null} onFocusField={() => undefined} />
        </div>
      </div>
    );
  }

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      {editing && (
        <div className="flex flex-wrap items-center gap-2 border-b border-amber-200 bg-amber-50 px-3 py-1.5 text-xs text-amber-900">
          Đang sửa <b>{versionLabel(name, editing)}</b>. Bấm <b>Lưu</b> để ghi đè bản này, hoặc <b>Lưu thành bản mới</b> để tạo thêm một phiên bản.
          <Button size="sm" variant="ghost" className="ml-auto h-7 gap-1 px-2 text-xs" onClick={cancelEdit}><X className="h-3.5 w-3.5" /> Hủy sửa</Button>
        </div>
      )}
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
        {leading}
        <h1 className="mr-2 text-sm font-bold uppercase text-slate-800">{name}</h1>
        <label className="flex items-center gap-1">
          Tháng
          <select className={select} value={month} disabled={!!editing} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          Năm
          <select className={select} value={year} disabled={!!editing} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        {hasData && (
          <>
            <ListFilter title="Nhóm vỉa" options={sheet.options.areas.map((v) => ({ value: v, label: v }))} hidden={hidden.areas} onChange={(areas) => changeHidden({ areas })} />
            <ListFilter title="Tầng xúc" options={sheet.options.floors.map((v) => ({ value: v, label: v === "" ? "(chưa có tầng)" : v }))} hidden={hidden.floors} onChange={(floors) => changeHidden({ floors })} />
            <ListFilter title="Máy xúc" options={sheet.options.excavators.map((v) => ({ value: v, label: v || "(chưa có máy xúc)" }))} hidden={hidden.excavators} onChange={(excavators) => changeHidden({ excavators })} />
          </>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" disabled={busy} onClick={() => setScreen("list")} title="Xem danh sách các phiên bản đã lưu">
            <Layers className="h-4 w-4" /> Đã lưu{versionCount.data ? ` (${versionCount.data.length})` : ""}
          </Button>
          <Button size="sm" variant="outline" className="border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" disabled={!ready || busy || (hasData && !editing && !rows.isSuccess)} onClick={() => void save(false)}>
            <Save className="h-4 w-4" /> Lưu
          </Button>
          {editing && (
            <Button size="sm" variant="outline" disabled={!ready || busy} onClick={() => void save(true)}>
              Lưu thành bản mới
            </Button>
          )}
          {hasData && (
            <Button size="sm" variant="outline" disabled={!ready || (!editing && !rows.isSuccess)} onClick={() => void exportConveyor(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
              <Download className="h-4 w-4" /> Tải Excel
            </Button>
          )}
        </div>
      </div>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        {hasData && (
          <>
            Số liệu: Chủng loại hàng <b>DaBunKe</b>, Nơi nhận tải <b>Băng tải</b>, lấy theo số liệu Vận tải báo (tính nhanh, chưa cần khớp), gom theo nhóm vỉa.{" "}
          </>
        )}
        Gõ ở khung trái, tờ bên phải đổi theo; bấm vào một chỗ trên tờ giấy để nhảy tới ô của nó.
        {fromOtherMonth && !dirty && <span className="text-amber-700"> Đang dùng chữ và người ký của tháng {saved.data!.savedPeriod!.split("-").reverse().join("/")}.</span>}
        {hiddenCount > 0 && <span className="text-blue-700"> Đang lọc bớt ({hiddenCount} giá trị bị ẩn): bảng và tổng chỉ tính phần đang hiện.</span>}
        {sheet.pending > 0 && <span className="text-amber-700"> Có {sheet.pending} chuyến Vận tải chưa tính được (thiếu Mô hình hoặc Tỷ trọng trong danh mục) nên chưa nằm đủ trong bảng.</span>}
        {(rows.isError || saved.isError) && <span className="text-red-600"> Không tải được số liệu.</span>}
      </div>

      <div className="grid items-start gap-3 bg-[#eef2f9] p-3 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside
          onFocusCapture={(e) => {
            const t = e.target as HTMLElement;
            setActive(t.closest<HTMLElement>("[data-field]")?.dataset.field ?? t.id ?? null);
          }}
          onBlurCapture={() => setActive(null)}
          className="rounded border bg-white p-3 shadow-sm lg:sticky lg:top-2 lg:max-h-[760px] lg:overflow-y-auto">
          {ready ? <ConveyorForm doc={doc} edit={edit} hasData={hasData} /> : <div className="text-sm text-gray-500">Đang tải…</div>}
        </aside>
        <div className="min-w-0 rounded-lg">
          <ConveyorPaper doc={doc} sheet={sheet} year={year} month={month} loading={rows.isLoading} hasData={hasData} activeField={active} onFocusField={focusField} />
        </div>
      </div>
    </div>
  );
}
