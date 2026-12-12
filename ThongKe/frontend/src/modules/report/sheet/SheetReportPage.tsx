import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyPlus, Download, Eraser, FilePlus2, Pencil, Save, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { conveyorService, type VersionDetail } from "../conveyor/conveyorService";
import SheetSourcesPanel from "./SheetSourcesPanel";
import { boundCells, cleanSources, EMPTY_SOURCES, type SourcesConfig, type SourceValues } from "./sheetSources";
import { NO_HIDDEN } from "../conveyor/conveyorLogic";
import type { ReportCommand } from "../conveyor/ConveyorReportPage";
import { VERSIONS_KEY, versionLabel } from "../conveyor/versionLabel";
import SheetGrid from "./SheetGrid";
import { exportSheet } from "./sheetExcel";
import { type Overrides } from "./sheetModel";
import { loadSheetModel } from "./sheetModels";

const cellsOf = (data: unknown): Overrides => {
  const c = (data as { cells?: unknown } | null)?.cells;
  return c && typeof c === "object" ? (c as Overrides) : {};
};

const sourcesOf = (data: unknown): SourcesConfig => cleanSources((data as { sources?: unknown } | null)?.sources);
const boundOf = (v: VersionDetail | null): Overrides => {
  const b = (v?.snapshot as { bound?: unknown } | undefined)?.bound;
  return b && typeof b === "object" ? (b as Overrides) : {};
};

/**
 * Báo cáo dựng từ một sheet Excel mẫu (2026-12-12): bảng đúng bố cục mẫu, ô công thức tự tính, ô còn lại gõ tay.
 * Lưu / phiên bản Ver.NN / cây báo cáo / Tải xuống (Excel) giống các báo cáo khác.
 */
export default function SheetReportPage({
  name,
  code,
  reportKey,
  leading,
  command,
  onSaved,
  onActiveVersion,
}: {
  name: string;
  code: string;
  reportKey: string;
  leading?: ReactNode;
  command?: ReportCommand | null;
  onSaved?: () => void;
  onActiveVersion?: (id: number | null) => void;
}) {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const client = useQueryClient();
  const model = useQuery({ queryKey: ["sheet-model", code], queryFn: () => loadSheetModel(code), staleTime: Infinity });
  const saved = useQuery({ queryKey: ["report-documents", reportKey, "doc", period], queryFn: () => conveyorService.document(reportKey, period), staleTime: 0 });

  const [drafts, setDrafts] = useState<Record<string, Overrides>>({});
  const savedCells = saved.data?.savedPeriod === period ? cellsOf(saved.data.data) : {};
  const cells = drafts[period] ?? savedCells;
  const ready = saved.isSuccess && model.isSuccess;
  const change = (key: string, value: string | number) => ready && setDrafts((d) => ({ ...d, [period]: { ...(d[period] ?? savedCells), [key]: value } }));

  // Nguồn số liệu tự động: nhớ theo máy cho từng báo cáo; mở bản đã lưu thì dùng cấu hình + số đã chụp lúc lưu
  const sourcesKey = `tk.sheet.${code}.sources`;
  const loadSources = (): SourcesConfig => {
    try {
      return cleanSources(JSON.parse(localStorage.getItem(sourcesKey) ?? "null"));
    } catch {
      return EMPTY_SOURCES;
    }
  };
  const [sources, setSourcesState] = useState<SourcesConfig>(loadSources);
  const [live, setLive] = useState(true);
  const changeSources = (next: SourcesConfig) => {
    setSourcesState(next);
    setLive(true);
    try {
      localStorage.setItem(sourcesKey, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const request = sources.items.map((s) => ({ id: s.id, measure: s.measure, filters: s.filters }));
  const sheetData = useQuery({
    queryKey: ["sheet-data", year, month, JSON.stringify(request)],
    queryFn: () => conveyorService.sheetData(year, month, request),
    staleTime: 0,
  });
  const [snapshotBound, setSnapshotBound] = useState<Overrides>({});
  const liveBound = useMemo(
    () => (model.data && sheetData.data ? boundCells(model.data, sources, sheetData.data.values as SourceValues, year, month) : {}),
    [model.data, sheetData.data, sources, year, month],
  );
  const bound = live ? liveBound : snapshotBound;

  const [screen, setScreen] = useState<"edit" | "view">("edit");
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const hasHidden = (model.data?.hiddenCols.length ?? 0) > 0;
  const hiddenToggle = hasHidden && (
    <label className="flex items-center gap-1 text-xs text-slate-600" title="File mẫu đang ẩn một số cột (thường là cột không có số liệu tháng đó)">
      <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Hiện cột mẫu đang ẩn ({model.data?.hiddenCols.length})
    </label>
  );

  const save = async (asNew: boolean) => {
    setBusy(true);
    try {
      const body = { period, data: { cells, sources } as never, snapshot: { rows: [], hidden: NO_HIDDEN, bound } as never };
      const result = !asNew && editing ? await conveyorService.updateVersion(reportKey, editing.id, body) : await conveyorService.createVersion(reportKey, body);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      setEditing(null);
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
    setDrafts((d) => ({ ...d, [v.period]: cellsOf(v.data) }));
    setSourcesState(sourcesOf(v.data));
    setSnapshotBound(boundOf(v));
    setLive(false);
    setEditing(v);
    setScreen("edit");
  };
  const cancelEdit = () => {
    if (editing) setDrafts(({ [editing.period]: _x, ...rest }) => rest);
    const was = editing;
    setSourcesState(loadSources());
    setLive(true);
    setEditing(null);
    if (was) {
      setViewing(was);
      setScreen("view");
    } else setScreen("edit");
  };
  const openOriginal = () => {
    setSourcesState(loadSources());
    setLive(true);
    setEditing(null);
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
  const activeId = screen === "view" ? (viewing?.id ?? null) : (editing?.id ?? null);
  useEffect(() => {
    onActiveVersion?.(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";
  const failed = model.isError || saved.isError;
  const effective = { ...bound, ...cells };
  const autoKeys = new Set(Object.keys(bound).filter((k) => !(k in cells)));

  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vBound = boundOf(viewing);
    const vCells = { ...vBound, ...cellsOf(viewing.data) };
    const vAuto = new Set(Object.keys(vBound).filter((k) => !(k in cellsOf(viewing.data))));
    return (
      <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
        <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
          {leading}
          <Button size="sm" variant="outline" onClick={openOriginal}>
            <FilePlus2 className="h-4 w-4" /> Báo cáo gốc
          </Button>
          <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800" title={versionLabel(name, viewing)}>{versionLabel(name, viewing)}</h1>
          {hiddenToggle}
          <Button size="sm" variant="outline" onClick={() => startEdit(viewing)}>
            <Pencil className="h-4 w-4" /> Chỉnh sửa
          </Button>
          <Button size="sm" variant="outline" disabled={!model.data} onClick={() => model.data && void exportSheet(model.data, vCells, vy, vm, name, showHidden).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
        <div className="bg-[#eef2f9] p-3">{model.data ? <SheetGrid model={model.data} overrides={vCells} year={vy} month={vm} readOnly showHidden={showHidden} boundKeys={vAuto} /> : <div className="text-sm text-slate-500">Đang tải…</div>}</div>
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
        <div className="ml-auto flex items-center gap-2">
          {hiddenToggle}
          <Button size="sm" variant="outline" disabled={!ready || Object.keys(cells).length === 0} onClick={() => setDrafts((d) => ({ ...d, [period]: {} }))} title="Xóa hết số đã nhập của tháng này (chưa lưu thì chưa mất)">
            <Eraser className="h-4 w-4" /> Xóa số nhập
          </Button>
          <Button size="sm" variant="outline" className="border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" disabled={!ready || busy} onClick={() => void save(false)}>
            <Save className="h-4 w-4" /> Lưu
          </Button>
          {editing && (
            <Button size="sm" variant="outline" className="border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white" disabled={!ready || busy} onClick={() => void save(true)}>
              <CopyPlus className="h-4 w-4" /> Lưu thành bản mới
            </Button>
          )}
          <Button size="sm" variant="outline" disabled={!ready} onClick={() => model.data && void exportSheet(model.data, effective, year, month, name, showHidden).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
      </div>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        Bảng dựng đúng theo sheet mẫu. Ô nền vàng nhạt là ô nhập tay (bấm vào để gõ số; Enter xuống dòng, Tab sang phải); ô công thức tự tính lại khi bạn nhập.
        Muốn tính nhanh có thể gõ phép tính bắt đầu bằng dấu = (ví dụ =37+69+504). Chữ <b>THÁNG … NĂM …</b> theo ô Tháng / Năm ở trên.
        {failed && <span className="text-red-600"> Không tải được dữ liệu.</span>}
      </div>
      {model.data && (
        <SheetSourcesPanel
          model={model.data}
          config={sources}
          onChange={changeSources}
          options={sheetData.data?.options ?? { units: [], products: [], excavators: [] }}
          ids={sourceOpts.data}
          loading={sheetData.isFetching && live}
        />
      )}
      {!live && editing && (
        <div className="flex items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-1 text-xs text-slate-600">
          Đang dùng số tự động đã chụp lúc lưu bản này.
          <button type="button" className="rounded border border-blue-600 px-2 py-0.5 text-blue-700 hover:bg-blue-50" onClick={() => setLive(true)}>Lấy lại số mới nhất</button>
        </div>
      )}
      <div className="bg-[#eef2f9] p-3">{model.data ? <SheetGrid model={model.data} overrides={effective} year={year} month={month} showHidden={showHidden} boundKeys={autoKeys} onChange={change} /> : <div className="text-sm text-slate-500">Đang tải…</div>}</div>
    </div>
  );
}
