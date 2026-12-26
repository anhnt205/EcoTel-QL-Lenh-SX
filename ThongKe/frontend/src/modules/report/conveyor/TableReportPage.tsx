import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyPlus, Download, FilePlus2, Pencil, Save, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ComponentType, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useFitViewport } from "@/hooks/useFitViewport";
import { PrintButton } from "@/components/PrintButton";
import ConveyorForm from "./ConveyorForm";
import ListFilter from "./ListFilter";
import { VERSIONS_KEY, versionLabel } from "./versionLabel";
import { normalizeDoc, NO_HIDDEN, type ConveyorDoc, type ConveyorHidden, type ConveyorRow } from "./conveyorLogic";
import { cleanHidden, cleanSource, optionLabel, sameIds } from "./reportState";
import { conveyorService, NO_SOURCE, type ConveyorSource, type VersionDetail, type VersionSnapshot } from "./conveyorService";
import type { ReportCommand } from "./ConveyorReportPage";

/** Bộ phận riêng của từng báo cáo bảng số liệu: dữ liệu, bảng, tờ xem trước, Excel, ô lọc. Phần còn lại (Lưu / Ver / cây / nguồn) dùng chung. */
export interface TableReportSpec<R, S> {
  defaultDoc: (year: number, month: number) => ConveyorDoc;
  fetchRows: (year: number, month: number, source: ConveyorSource, param?: unknown) => Promise<R[]>;
  /** param: giá trị lấy từ doc làm đổi bảng (ví dụ thể trọng) — chỉ tính lại bảng khi nó đổi */
  param?: (doc: ConveyorDoc) => unknown;
  /** phần của param làm đổi câu hỏi gửi máy chủ (đưa vào khoá tải lại) */
  rowsKey?: (param: unknown) => unknown;
  build: (rows: R[], hidden: ConveyorHidden, param: unknown) => S;
  pendingOf: (sheet: S) => number;
  hiddenCount: (sheet: S, hidden: ConveyorHidden) => number;
  filters: (sheet: S, hidden: ConveyorHidden, change: (patch: Partial<ConveyorHidden>) => void) => ReactNode;
  /** thanh lọc riêng của báo cáo (cần doc để đọc/ghi bộ lọc đã lưu) — Báo cáo động */
  filterBar?: (doc: ConveyorDoc, edit: (patch: Partial<ConveyorDoc>) => void, period: { year: number; month: number }) => ReactNode;
  Paper: ComponentType<{ doc: ConveyorDoc; sheet: S; year: number; month: number; loading: boolean; onFocusField: (id: string) => void; activeField?: string | null }>;
  exportExcel: (sheet: S, doc: ConveyorDoc, year: number, month: number) => Promise<void>;
  extraForm?: (doc: ConveyorDoc, edit: (patch: Partial<ConveyorDoc>) => void, sheet: S, period: { year: number; month: number }) => ReactNode;
  /** true: không chọn chủng loại hàng = mọi loại (mặc định của báo cáo Băng tải là DaBunKe) */
  cargoAllByDefault?: boolean;
  /** true: mặc định Nơi dỡ tải = Băng tải và mọi Nơi nhận tải (biểu 03, 2026-12-22); không đặt = Nơi nhận tải Băng tải, mọi nơi dỡ tải */
  unloadingBangTaiByDefault?: boolean;
  /** true: báo cáo không lấy từ chuyến Vận tải nên không có các ô chọn nguồn (khu vực xúc, chủng loại hàng, nơi nhận / dỡ tải) */
  hideSource?: boolean;
  /** true: không có ô chọn Khu vực xúc (báo cáo lấy mọi khu vực; lựa chọn cũ đã lưu trên máy bị bỏ qua) */
  hideArea?: boolean;
  /** true: khung thiết kế riêng (extraForm) đặt ĐẦU khung nhập, trước "1. Tiêu đề báo cáo" */
  extraFirst?: boolean;
  note: ReactNode;
  warn?: (doc: ConveyorDoc) => ReactNode;
}

/**
 * Khung chung của các báo cáo bảng số liệu (2026-12-12): Lưu / phiên bản Ver.NN / cây báo cáo / ô chọn nguồn / lọc / Tải xuống Excel.
 * Báo cáo Băng tải – Bản kê vẫn dùng ConveyorReportPage riêng (có Gộp nhóm vỉa).
 */
export default function TableReportPage<R, S>({
  name,
  reportKey,
  leading,
  command,
  onSaved,
  onActiveVersion,
  spec,
}: {
  name: string;
  reportKey: string;
  leading?: ReactNode;
  command?: ReportCommand | null;
  onSaved?: () => void;
  onActiveVersion?: (id: number | null) => void;
  spec: TableReportSpec<R, S>;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const client = useQueryClient();

  // Nguồn số liệu người dùng chọn — nhớ theo máy
  const sourceKey = `tk.report.${reportKey}.source`;
  const loadSource = (): ConveyorSource => {
    try {
      return cleanSource(JSON.parse(localStorage.getItem(sourceKey) ?? "null"));
    } catch {
      return NO_SOURCE;
    }
  };
  const [source, setSource] = useState<ConveyorSource>(loadSource);
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const saved = useQuery({ queryKey: ["report-documents", reportKey, "doc", period], queryFn: () => conveyorService.document(reportKey, period), staleTime: 0 });

  const [drafts, setDrafts] = useState<Record<string, ConveyorDoc>>({});
  const fromOtherMonth = !!saved.data?.savedPeriod && saved.data.savedPeriod !== period;
  const doc = drafts[period] ?? normalizeDoc(saved.data?.data, fromOtherMonth, spec.defaultDoc(year, month), year, month);
  const dirty = !!drafts[period];
  const ready = saved.isSuccess;
  const edit = (patch: Partial<ConveyorDoc>) => ready && setDrafts((d) => ({ ...d, [period]: { ...(d[period] ?? doc), ...patch } }));

  // Bộ lọc: areas = PXVT, floors = Số xe, excavators = Máy xúc (giá trị người dùng tắt) — nhớ theo máy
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

  const rowsParam = spec.param?.(doc);
  const fetchSource = spec.hideArea ? { ...source, areaIds: [] } : source;
  const rows = useQuery({
    queryKey: ["report-documents", reportKey, "rows", year, month, fetchSource.cargoIds, fetchSource.loadingIds, fetchSource.unloadingIds, fetchSource.areaIds, spec.rowsKey?.(rowsParam) ?? null],
    queryFn: () => spec.fetchRows(year, month, fetchSource, rowsParam),
    staleTime: 0,
  });

  const [screen, setScreen] = useState<"edit" | "view">("edit");
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  const [editLive, setEditLive] = useState(false);
  const snapshotRows = editing && !editLive ? ((editing.snapshot?.rows as unknown as R[] | undefined) ?? null) : null;
  const sourceRows: R[] = snapshotRows ?? rows.data ?? [];
  const changeSource = (next: ConveyorSource) => {
    setSource(next);
    setEditLive(true);
    try {
      localStorage.setItem(sourceKey, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  const cargoOptions = (sourceOpts.data?.cargoTypes ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const defaultCargoIds = (sourceOpts.data?.cargoTypes ?? [])
    .filter((o) => spec.cargoAllByDefault || (o.code ?? "").toLowerCase() === (sourceOpts.data?.defaultCargoCode ?? "dabunke"))
    .map((o) => o.id);
  const cargoSelected = source.cargoIds.length ? source.cargoIds : defaultCargoIds;
  const loadingOptions = (sourceOpts.data?.loadingPoints ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const defaultLoadingIds = spec.unloadingBangTaiByDefault ? (sourceOpts.data?.loadingPoints ?? []).map((o) => o.id) : (sourceOpts.data?.defaultLoadingIds ?? []);
  const loadingSelected = source.loadingIds.length ? source.loadingIds : defaultLoadingIds;
  const areaOptions = (sourceOpts.data?.excavationAreas ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const areaSelected = source.areaIds.length ? source.areaIds : (sourceOpts.data?.excavationAreas ?? []).map((o) => o.id);
  const unloadingOptions = (sourceOpts.data?.unloadingPoints ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const defaultUnloadingIds = spec.unloadingBangTaiByDefault ? (sourceOpts.data?.defaultUnloadingIds ?? []) : (sourceOpts.data?.unloadingPoints ?? []).map((o) => o.id);
  const unloadingSelected = source.unloadingIds.length ? source.unloadingIds : defaultUnloadingIds;

  const param = spec.param?.(doc);
  const sheet = useMemo(() => spec.build(sourceRows, hidden, param), [sourceRows, hidden, param]); // eslint-disable-line react-hooks/exhaustive-deps
  const hiddenCount = spec.hiddenCount(sheet, hidden);

  const [active, setActive] = useState<string | null>(null);
  const focusField = (id: string) => {
    const wrap = document.querySelector<HTMLElement>(`[data-field="${id}"]`);
    const el = document.getElementById(id) ?? wrap?.querySelector<HTMLElement>("input, textarea, button");
    el?.scrollIntoView({ block: "nearest" });
    el?.focus({ preventScroll: true });
    el?.animate?.([{ backgroundColor: "#bae6fd" }, { backgroundColor: "#f0f9ff" }], { duration: 900, easing: "ease-out" });
  };

  const [busy, setBusy] = useState(false);
  const snapshot = (): VersionSnapshot => ({ rows: sourceRows as unknown as ConveyorRow[], hidden, source });
  const save = async (asNew: boolean) => {
    setBusy(true);
    try {
      const body = { period, data: doc, snapshot: snapshot() };
      const result = !asNew && editing ? await conveyorService.updateVersion(reportKey, editing.id, body) : await conveyorService.createVersion(reportKey, body);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      setEditing(null);
      setEditLive(false);
      setHidden(loadHidden());
      setSource(loadSource());
      await client.invalidateQueries({ queryKey: [VERSIONS_KEY, reportKey] });
      await client.invalidateQueries({ queryKey: ["report-documents", reportKey, "doc"] });
      if (result.duplicate) toast.info(`Nội dung trùng ${versionLabel(name, result)} — không tạo thêm phiên bản.`);
      else toast.success(`Đã lưu ${versionLabel(name, result)}`);
      setViewing(result);
      setScreen("view");
      onSaved?.();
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
    setDrafts((d) => ({ ...d, [v.period]: normalizeDoc(v.data, false, spec.defaultDoc(y, m), y, m) }));
    setHidden(cleanHidden(v.snapshot?.hidden));
    setSource(cleanSource(v.snapshot?.source));
    setEditLive(false);
    setEditing(v);
    setScreen("edit");
  };
  const cancelEdit = () => {
    if (editing) setDrafts(({ [editing.period]: _x, ...rest }) => rest);
    setEditing(null);
    setEditLive(false);
    setHidden(loadHidden());
    setSource(loadSource());
    if (editing) {
      setViewing(editing);
      setScreen("view");
    } else setScreen("edit");
  };
  const openOriginal = () => {
    setEditing(null);
    setEditLive(false);
    setHidden(loadHidden());
    setSource(loadSource());
    setScreen("edit");
  };

  const lastNonce = useRef<number | null>(null);
  useEffect(() => {
    if (!command || command.key !== reportKey || command.nonce === lastNonce.current) return;
    lastNonce.current = command.nonce;
    if (command.mode === "new" || command.id == null) {
      openOriginal();
      return;
    }
    let live = true;
    conveyorService
      .version(reportKey, command.id)
      .then((v) => {
        if (!live) return;
        if (command.mode === "edit") startEdit(v);
        else {
          setEditing(null);
          setViewing(v);
          setScreen("view");
        }
      })
      .catch(() => toast.error("Không mở được phiên bản này."));
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [command]);
  const paperRef = useRef<HTMLDivElement>(null); // tờ báo cáo đang xem — nút In
  const asideRef = useRef<HTMLElement>(null); // khung bên trái: cao vừa màn hình (hooks/useFitViewport)
  useFitViewport(asideRef);
  const activeId = screen === "view" ? (viewing?.id ?? null) : (editing?.id ?? null);
  useEffect(() => {
    onActiveVersion?.(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";

  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vDoc = normalizeDoc(viewing.data, false, spec.defaultDoc(vy, vm), vy, vm);
    const vSheet = spec.build((viewing.snapshot?.rows as unknown as R[] | undefined) ?? [], cleanHidden(viewing.snapshot?.hidden), spec.param?.(vDoc));
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
          {leading}
          <Button size="sm" variant="outline" onClick={openOriginal}>
            <FilePlus2 className="h-4 w-4" /> Báo cáo gốc
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800" title={versionLabel(name, viewing)}>{versionLabel(name, viewing)}</h1>
          <Button size="sm" variant="outline" onClick={() => startEdit(viewing)}>
            <Pencil className="h-4 w-4" /> Chỉnh sửa
          </Button>
          <PrintButton target={paperRef} title={versionLabel(name, viewing)} />
          <Button size="sm" variant="outline" onClick={() => void spec.exportExcel(vSheet, vDoc, vy, vm).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
        <div className="bg-[#eef2f9] p-3" ref={paperRef}>
          <spec.Paper doc={vDoc} sheet={vSheet} year={vy} month={vm} loading={false} activeField={null} onFocusField={() => undefined} />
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
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" className="border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" disabled={!ready || busy || (!editing && !rows.isSuccess)} onClick={() => void save(false)}>
            <Save className="h-4 w-4" /> Lưu
          </Button>
          {editing && (
            <Button size="sm" variant="outline" className="border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white" disabled={!ready || busy} onClick={() => void save(true)}>
              <CopyPlus className="h-4 w-4" /> Lưu thành bản mới
            </Button>
          )}
          <PrintButton target={paperRef} title={`${name} tháng ${month}-${year}`} disabled={!ready || (!editing && !rows.isSuccess)} />
          <Button size="sm" variant="outline" disabled={!ready || (!editing && !rows.isSuccess)} onClick={() => void spec.exportExcel(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
        {!spec.hideSource && (
          <>
        {!spec.hideArea && (
        <ListFilter
          title="Khu vực xúc"
          hint="Chọn khu vực xúc lấy vào báo cáo"
          options={areaOptions}
          hidden={areaOptions.map((o) => o.value).filter((v) => !areaSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = areaOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, areaIds: sel.length === 0 || sel.length === areaOptions.length ? [] : sel });
          }}
        />
        )}
        <ListFilter
          title="Chủng loại hàng"
          hint="Chọn chủng loại hàng lấy vào báo cáo"
          options={cargoOptions}
          hidden={cargoOptions.map((o) => o.value).filter((v) => !cargoSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = cargoOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, cargoIds: sel.length === 0 || sameIds(sel, defaultCargoIds) ? [] : sel });
          }}
        />
        <ListFilter
          title="Nơi nhận tải"
          hint={spec.unloadingBangTaiByDefault ? "Chọn nơi nhận tải lấy vào báo cáo (mặc định tất cả)" : "Chọn nơi nhận tải lấy vào báo cáo (mặc định Băng tải)"}
          options={loadingOptions}
          hidden={loadingOptions.map((o) => o.value).filter((v) => !loadingSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = loadingOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, loadingIds: sel.length === 0 || sameIds(sel, defaultLoadingIds) ? [] : sel });
          }}
        />
        <ListFilter
          title="Nơi dỡ tải"
          hint={spec.unloadingBangTaiByDefault ? "Chọn nơi dỡ tải lấy vào báo cáo (mặc định Băng tải)" : "Chọn nơi dỡ tải lấy vào báo cáo"}
          options={unloadingOptions}
          hidden={unloadingOptions.map((o) => o.value).filter((v) => !unloadingSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = unloadingOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, unloadingIds: sel.length === 0 || sameIds(sel, defaultUnloadingIds) ? [] : sel });
          }}
        />
          </>
        )}
        {spec.filters(sheet, hidden, changeHidden)}
        {ready && spec.filterBar?.(doc, edit, { year, month })}
      </div>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        {spec.note}
        {fromOtherMonth && !dirty && <span className="text-amber-700"> Đang dùng chữ và người ký của tháng {saved.data!.savedPeriod!.split("-").reverse().join("/")}.</span>}
        {hiddenCount > 0 && <span className="text-blue-700"> Đang lọc bớt ({hiddenCount} giá trị bị ẩn): bảng và tổng chỉ tính phần đang hiện.</span>}
        {spec.pendingOf(sheet) > 0 && <span className="text-amber-700"> Có {spec.pendingOf(sheet)} chuyến Vận tải chưa tính được V (thiếu Mô hình hoặc Tỷ trọng trong danh mục) nên chưa có m³ trong bảng.</span>}
        {spec.warn?.(doc)}
        {(rows.isError || saved.isError) && <span className="text-red-600"> Không tải được số liệu.</span>}
      </div>

      <div className="grid items-start gap-3 bg-[#eef2f9] p-3 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside ref={asideRef}
          onFocusCapture={(e) => {
            const t = e.target as HTMLElement;
            setActive(t.closest<HTMLElement>("[data-field]")?.dataset.field ?? t.id ?? null);
          }}
          onBlurCapture={() => setActive(null)}
          className="rounded border bg-white p-3 shadow-sm lg:sticky lg:top-2 lg:overflow-y-auto">
          {ready ? <ConveyorForm doc={doc} edit={edit} hasData={false} extraFirst={spec.extraFirst} extra={spec.extraForm?.(doc, edit, sheet, { year, month })} /> : <div className="text-sm text-gray-500">Đang tải…</div>}
        </aside>
        <div className="min-w-0 rounded-lg" ref={paperRef}>
          <spec.Paper doc={doc} sheet={sheet} year={year} month={month} loading={rows.isLoading} activeField={active} onFocusField={focusField} />
        </div>
      </div>
    </div>
  );
}
