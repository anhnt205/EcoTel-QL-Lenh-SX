import { useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyPlus, Download, Eraser, FilePlus2, Pencil, RotateCcw, Save, Truck, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useFitViewport } from "@/hooks/useFitViewport";
import { PrintButton } from "@/components/PrintButton";
import { conveyorService, type SheetDataResult, type VersionDetail } from "../conveyor/conveyorService";
import SheetForm, { textFields } from "./SheetForm";
import SheetSourcesPanel, { Pick } from "./SheetSourcesPanel";
import AddPicker from "../conveyor/AddPicker";
import { HeadingSections, Section, SignerSections } from "../conveyor/ConveyorForm";
import { cleanHeadTexts, defaultHeadTexts, hideOldHead, standardFonts, usesPaperHead, type HeadTexts } from "./sheetPaperHead";
import { buildPaModel, cleanLayout, cleanPick, defaultPick, DYN_SPECS, dynFilters, paChoices, paCombos, paLayout, paRequest, paSources, pickedMachines, pickedUnits, resolveDynPick, type PaPick, type PaUnit } from "./paDynamic";
import { cleanSign, defaultSign, templateHasSigners, type SheetSign } from "./sheetSign";
import { Columns3, Database } from "lucide-react";
import { boundCells, cleanSources, defaultSourcesFor, effectiveFilters, EMPTY_SOURCES, EXTRA_DIMS, fixColumns, hasFixedColumns, resolveCatalogFilters, sourcesStorageKey, type ExtraDim, type SourcesConfig, type SourceValues } from "./sheetSources";
import { expandColumns, FLEX_COLUMNS, remapCol, remapOverrides, remapSources, resolveGroups, type ColumnGroups } from "./sheetColumns";
import SheetColumnsPanel from "./SheetColumnsPanel";
import { NO_HIDDEN } from "../conveyor/conveyorLogic";
import type { ReportCommand } from "../conveyor/ConveyorReportPage";
import { VERSIONS_KEY, versionLabel } from "../conveyor/versionLabel";
import { optionLabel } from "../conveyor/reportState";
import SheetGrid from "./SheetGrid";
import { exportSheet } from "./sheetExcel";
import { colLetter, type Overrides, type SheetModel } from "./sheetModel";
import { loadSheetModel } from "./sheetModels";
import { excelModel, excelMonth } from "./excelMonth";
import { vtExcelCells } from "./excelVt";
import { THNL_CODE, thnlBound, thnlRequest } from "./thnl";
import { VT_ROW_SPECS, VT_SERVICE_COL, VT_TRIPS_COL, vtCellsFromNames, vtInputsByName, type VtInputs } from "./vtDynamic";
import VtServiceDialog from "./VtServiceDialog";
import { createCatalogService } from "@/modules/catalog/catalogService";
import { reportKeyOf } from "../reportKey";
import { buildRowDynModel, cleanRowLayout, ROW_DYN_SPECS, rowDynLayout, rowDynRequest, rowDynSources, type RowGroup } from "./rowDynamic";
import { buildTongHopModel, cleanThLayout, loadTongHop, TONG_HOP_CODE, tongHopBound, UNIT_SPECS, type ThSection } from "./tongHop";

const cellsOf = (data: unknown): Overrides => {
  const c = (data as { cells?: unknown } | null)?.cells;
  return c && typeof c === "object" ? (c as Overrides) : {};
};

const sourcesOf = (data: unknown): SourcesConfig => cleanSources((data as { sources?: unknown } | null)?.sources);
const NO_CELLS: Overrides = {};
const boundOf = (v: VersionDetail | null): Overrides => {
  const b = (v?.snapshot as { bound?: unknown } | undefined)?.bound;
  return b && typeof b === "object" ? (b as Overrides) : {};
};

/**
 * Báo cáo dựng từ một sheet Excel mẫu (2026-12-12): bảng đúng bố cục mẫu, ô công thức tự tính, ô còn lại gõ tay.
 * Lưu / phiên bản Ver.NN / cây báo cáo / Tải xuống (Excel) giống các báo cáo khác.
 */
const headService = createCatalogService<{ id?: number; code?: string }>("/report-heads");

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

  // Nguồn số liệu tự động: nhớ theo máy cho từng báo cáo; mở bản đã lưu thì dùng cấu hình + số đã chụp lúc lưu
  const sourcesKey = sourcesStorageKey(code);
  const loadSources = (): SourcesConfig => {
    try {
      const own = cleanSources(JSON.parse(localStorage.getItem(sourcesKey) ?? "null"));
      return own.items.length ? own : defaultSourcesFor(code); // chưa khai nguồn nào → dùng nguồn khai sẵn của mẫu (nếu có)
    } catch {
      return defaultSourcesFor(code);
    }
  };
  const [ownSources, setSourcesState] = useState<SourcesConfig>(loadSources);
  const [live, setLive] = useState(true);
  // PA (2026-12-23): cột tự sinh theo đơn vị × máy xúc có số trong tháng (paDynamic); người dùng chỉ chọn Đơn vị / Máy xúc — nhớ theo máy, lưu kèm bản
  // (cùng cách cho Bùn moong — DYN_SPECS; isPa = "tờ tự sinh cột theo máy")
  const dyn = DYN_SPECS[code];
  const isPa = !!dyn;
  const pickKey = `tk.sheet.${code}.pick.v2`; // v2 (2026-12-23): chưa chọn = theo máy có số trong tháng — bỏ lựa chọn cũ
  const [paPick, setPaPickState] = useState<PaPick>(() => {
    const fallback = dyn ? defaultPick(dyn) : {};
    try {
      const raw = JSON.parse(localStorage.getItem(pickKey) ?? "null");
      return raw ? cleanPick(raw) : fallback;
    } catch {
      return fallback;
    }
  });
  const setPaPick = (p: PaPick) => {
    setPaPickState(p);
    setLive(true);
    try {
      localStorage.setItem(pickKey, JSON.stringify(p));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  // bản đã lưu đang sửa (nút Chỉnh sửa)
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  // Tháng có số từ Excel (2026-12-28): đúng bố cục sheet, mọi số gõ / dán được. Bản lưu theo cách cũ không che số Excel — vẫn mở lại được
  // từ lịch sử phiên bản (khi đó hiện đúng như lúc lưu).
  const doc = (editing?.period === period ? editing.data : saved.data?.savedPeriod === period ? saved.data.data : null) as { excel?: boolean } | null;
  const excel = saved.isSuccess && (editing?.period !== period || doc?.excel === true) ? excelMonth(code, period) : null;
  // Biểu nghiệm thu nhiên liệu STTT / Khoan / CKCĐ (2026-12-23): hàng tự sinh theo danh mục máy của đơn vị, nhóm theo nhóm máy (rowDynamic)
  const rowDyn = excel ? undefined : ROW_DYN_SPECS[code];
  // Báo cáo quyết toán NL Vận tải (2026-12-28): cột có nguồn cộng theo phân xưởng × chủng loại xe (thnl), cột còn lại gõ tay
  const isThnl = code === THNL_CODE;
  const request = isThnl
    ? thnlRequest()
    : dyn
    ? paRequest(dyn, paPick)
    : rowDyn
      ? rowDynRequest(rowDyn)
      : (excel ? EMPTY_SOURCES : ownSources).items.filter((s) => s.value == null && !s.formula).map((s) => ({ id: s.id, measure: s.measure, filters: effectiveFilters(ownSources, s) }));
  const catalogUnits = rowDyn && !rowDyn.vt ? [rowDyn.unit] : undefined;
  // Báo cáo quyết toán NL Khai thác (2026-12-23): thân biểu = các biểu đơn vị đã lưu của tháng (tongHop) — không lấy số trực tiếp từ kết quả tính
  const th = !excel && code === TONG_HOP_CODE;
  const sheetData = useQuery({
    queryKey: ["sheet-data", year, month, JSON.stringify(request), catalogUnits?.join(",") ?? ""],
    queryFn: () => conveyorService.sheetData(year, month, request, catalogUnits),
    staleTime: 0,
    enabled: !th && (!excel || isThnl),
  });
  const thData = useQuery({ queryKey: ["ntnl-tong-hop", year, month], queryFn: () => loadTongHop(year, month), staleTime: 0, enabled: th });
  const paAll = useMemo(() => (isPa && sheetData.data ? paCombos(sheetData.data.values as SourceValues, sheetData.data.unitNames ?? {}) : []), [isPa, sheetData.data]);
  // ô chọn Đơn vị / Máy xúc: đủ danh mục; có số trong tháng thì tick sẵn
  const paChoiceList = useMemo(
    () => (dyn && sheetData.data ? paChoices(paAll, sheetData.data.machineCatalog ?? {}, dyn.units, sheetData.data.unitNames ?? {}) : []),
    [dyn, paAll, sheetData.data],
  );
  const savedLayoutJson =
    saved.data?.savedPeriod === period && (isPa || rowDyn || th)
      ? JSON.stringify(isPa ? cleanLayout((saved.data.data as { layout?: unknown } | null)?.layout) : th ? cleanThLayout((saved.data.data as { thLayout?: unknown } | null)?.thLayout) : cleanRowLayout((saved.data.data as { rowLayout?: unknown } | null)?.rowLayout))
      : "null";
  /** bố cột của bản đang sửa (startEdit) — khác bản mới nhất của tháng khi sửa bản cũ */
  const [snapLayoutJson, setSnapLayoutJson] = useState("null");
  const layout: PaUnit[] = useMemo(() => {
    const kept = JSON.parse(snapLayoutJson !== "null" ? snapLayoutJson : savedLayoutJson) as PaUnit[] | null;
    return live || !kept ? paLayout(paChoiceList, paPick, paAll) : kept; // đang sửa bản đã lưu (số đã chụp) → đúng bố cột lúc lưu
  }, [live, snapLayoutJson, savedLayoutJson, paAll, paChoiceList, paPick]);
  const layoutJson = JSON.stringify(layout);
  const paModel = useMemo(() => (isPa ? buildPaModel(layout) : undefined), [isPa, layoutJson]); // eslint-disable-line react-hooks/exhaustive-deps
  // hàng theo máy: số mới nhất → theo danh mục hiện tại; đang sửa bản đã lưu (số đã chụp) → đúng bố cục lúc lưu
  const rowGroups: RowGroup[] = useMemo(() => {
    if (!rowDyn) return [];
    const kept = JSON.parse(snapLayoutJson !== "null" ? snapLayoutJson : savedLayoutJson) as RowGroup[] | null;
    return live || !kept ? rowDynLayout(rowDyn, sheetData.data?.devices ?? [], sheetData.data) : kept;
  }, [rowDyn, live, snapLayoutJson, savedLayoutJson, sheetData.data]);
  const rowJson = JSON.stringify(rowGroups);
  const thSections: ThSection[] = useMemo(() => {
    if (!th) return [];
    const kept = JSON.parse(snapLayoutJson !== "null" ? snapLayoutJson : savedLayoutJson) as ThSection[] | null;
    return live || !kept ? (thData.data ?? []) : kept;
  }, [th, live, snapLayoutJson, savedLayoutJson, thData.data]);
  const thJson = JSON.stringify(thSections);
  const thModel = useMemo(() => (th && model.data ? buildTongHopModel(model.data, thSections) : undefined), [th, model.data, thJson]); // eslint-disable-line react-hooks/exhaustive-deps
  const rowModel = useMemo(() => (rowDyn && model.data ? buildRowDynModel(model.data, rowDyn, rowGroups) : undefined), [rowDyn, model.data, rowJson]); // eslint-disable-line react-hooks/exhaustive-deps
  const sources = useMemo(
    () => (dyn ? paSources(layout, dynFilters(dyn, paPick)) : rowDyn ? rowDynSources(rowDyn, rowGroups) : th || excel || isThnl ? EMPTY_SOURCES : ownSources),
    [dyn, rowDyn, th, excel, isThnl, layoutJson, rowJson, ownSources, paPick], // eslint-disable-line react-hooks/exhaustive-deps
  );
  // Cột tự thêm (FLEX_COLUMNS): tờ = mẫu đã chèn các cột thêm theo cấu hình cột của nguồn số (nhớ theo máy, lưu kèm từng bản)
  const flex = excel ? undefined : FLEX_COLUMNS[code];
  const sourceOpts = useQuery({ queryKey: ["report-documents", "bang-tai", "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000 });
  const excelBase = useMemo(() => (excel && model.data ? excelModel(model.data, excel) : undefined), [excel, model.data]);
  const base = isPa ? paModel : rowDyn ? rowModel : th ? thModel : excel ? excelBase : model.data;
  const groupsFor = (cfg: SourcesConfig): ColumnGroups => (base && flex ? resolveGroups(base, flex, cfg.columns) : {});
  const sheetFor = (cfg: SourcesConfig): SheetModel | undefined => (base && flex ? expandColumns(base, flex, groupsFor(cfg)) : base);
  const sheet = useMemo(() => sheetFor(sources), // eslint-disable-next-line react-hooks/exhaustive-deps
    [base, flex, JSON.stringify(sources.columns ?? null)]);
  // tờ ĐKSX: đầu trang theo chuẩn báo cáo động (sheetPaperHead) — ẩn các dòng đầu trang cũ của mẫu, sửa đầu trang ở khung "1. Tiêu đề báo cáo" / "2. Đầu trang"
  const paperHead = usesPaperHead(code);
  // + cỡ chữ chung trong bảng (tiêu đề cột 14, thân bảng 12 — chủ dự án 2026-12-23: "báo cáo bạn làm chung size chữ như tôi đã nhắn")
  const shownOf = (m: SheetModel | undefined) => (m && paperHead ? standardFonts(hideOldHead(m)) : m);
  const shown = useMemo(() => shownOf(sheet), [sheet, paperHead]); // eslint-disable-line react-hooks/exhaustive-deps
  const headOf = (data: unknown, y: number, m: number): HeadTexts => cleanHeadTexts((data as { head?: unknown } | null)?.head, defaultHeadTexts(code, y, m));
  const [headDrafts, setHeadDrafts] = useState<Record<string, HeadTexts>>({});
  // tờ chưa có chỗ ký trong file mẫu: khối Người ký / Ký nháy như báo cáo động (sheetSign), lưu kèm từng bản (data.sign)
  const signed = useMemo(() => !!base && !templateHasSigners(base), [base]);
  const signOf = (data: unknown): SheetSign => cleanSign((data as { sign?: unknown } | null)?.sign);
  const [signDrafts, setSignDrafts] = useState<Record<string, SheetSign>>({});
  /** ô của một bản lưu với cấu hình cột khác → toạ độ của cấu hình đang dùng */
  const toCurrent = (c: Overrides, cfg: SourcesConfig): Overrides => (base && flex ? remapOverrides(c, (col) => remapCol(base, flex, groupsFor(cfg), groupsFor(sources), col)) : c);
  // biên bản từng xe PXVT: số gõ tay của file Excel nạp theo tên xe (excelVt)
  const vtSeed = useMemo(
    () => (rowDyn?.vt ? vtExcelCells(code, period, rowGroups.flatMap((g) => g.machines), rowDyn.vt.bodyFrom) : null),
    [code, period, rowDyn, rowJson], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const seeded: Overrides = excel?.cells ?? vtSeed ?? NO_CELLS;
  const storedCells = saved.data?.savedPeriod === period && (!excel || doc?.excel) ? toCurrent(cellsOf(saved.data.data), sourcesOf(saved.data.data)) : null;
  // biên bản từng xe PXVT: bản lưu ghi số gõ tay theo tên xe → đặt lại đúng dòng khi danh sách xe đổi
  const vtNames = rowDyn?.vt ? rowGroups.flatMap((g) => g.machines) : [];
  const vtStored = rowDyn?.vt ? (saved.data?.data as { vtInputs?: VtInputs; rowLayout?: unknown } | null | undefined) : undefined;
  const savedCells =
    storedCells && rowDyn?.vt && vtStored?.vtInputs && vtNames.length
      ? vtCellsFromNames(storedCells, vtStored.vtInputs, vtNames, cleanRowLayout(vtStored.rowLayout)?.flatMap((g) => g.machines).length ?? 0, rowDyn.vt.bodyFrom)
      : (storedCells ?? seeded); // tháng chưa lưu bản nào → nạp sẵn số nhập tay từ Excel (nếu có)
  const cells = drafts[period] ?? savedCells;
  const head = headDrafts[period] ?? (saved.data?.savedPeriod === period ? headOf(saved.data.data, year, month) : defaultHeadTexts(code, year, month));
  const sign = signDrafts[period] ?? (saved.data?.savedPeriod === period ? signOf(saved.data.data) : defaultSign());
  const ready = saved.isSuccess && model.isSuccess;
  const change = (key: string, value: string | number) => ready && setDrafts((d) => ({ ...d, [period]: { ...(d[period] ?? savedCells), [key]: value } }));

  const changeSources = (next: SourcesConfig) => {
    setSourcesState(next);
    setLive(true);
    try {
      localStorage.setItem(sourcesKey, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  const changeColumns = (next: ColumnGroups) => {
    if (!base || !flex) return;
    const from = groupsFor(sources);
    const map = (c: number) => remapCol(base, flex, from, next, c);
    setDrafts((d) => ({ ...d, [period]: remapOverrides(d[period] ?? savedCells, map) }));
    setSnapshotBound((b) => remapOverrides(b, map));
    changeSources({ ...remapSources(sources, map), columns: next });
  };
  // bộ lọc mặc định ghi bằng mã (chủng loại có chữ CN, nơi dỡ tải Băng tải., vỉa đuôi .BUN…) → chọn sẵn trong ô danh sách khi đã có danh mục
  // (chỉ cấu hình đang dùng, không đụng bản đã lưu đang xem)
  useEffect(() => {
    if (!sourceOpts.data || !live || excel || isThnl) return;
    if (dyn) {
      const p = resolveDynPick(dyn, paPick, sourceOpts.data); // Nhóm vỉa / Chủng loại hàng chọn sẵn theo mẫu
      if (p !== paPick) setPaPick(p);
      return;
    }
    const next = resolveCatalogFilters(sources, sourceOpts.data);
    if (next !== sources) changeSources(next);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sourceOpts.data, sources, live, paPick]);
  // tờ có nguồn số khai sẵn: cố định cột (fixColumns) — cấu hình nhớ trên máy từng bị dời / thêm / bỏ cột thì đưa về đúng bộ cột của mẫu;
  // tờ có cột tự thêm (PA: J, L, N) thì dời theo các cột đã thêm
  const fixed = hasFixedColumns(code) || isPa || !!rowDyn || th || isThnl;
  useEffect(() => {
    if (!fixed || !base || isPa || rowDyn || th || excel || isThnl) return;
    let next = fixColumns(sources, code);
    if (flex && sources.columns) {
      const plain = groupsFor({ ...sources, columns: undefined });
      next = { ...remapSources(next, (c) => remapCol(base, flex, plain, groupsFor(sources), c)), columns: sources.columns };
    }
    if (JSON.stringify(next) === JSON.stringify(sources)) return;
    setSourcesState(next); // không bật lại "số mới nhất" khi đang sửa bản đã lưu
    if (live)
      try {
        localStorage.setItem(sourcesKey, JSON.stringify(next));
      } catch {
        /* trình duyệt chặn lưu — bỏ qua */
      }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fixed, base, sources]);
  const [activeCell, setActiveCell] = useState<{ r: number; c: number } | null>(null);
  const setGlobal = (patch: Partial<SourcesConfig["global"]>) => changeSources({ ...sources, global: { ...sources.global, ...patch } });
  const lastOptions = useRef<SheetDataResult["options"] | undefined>(undefined);
  if (sheetData.data) lastOptions.current = sheetData.data.options;
  const extra = sources.global.extra ?? {};
  const extraIds = EXTRA_DIMS.map((d) => d.id).filter((id) => id in extra);
  const setExtra = (next: NonNullable<SourcesConfig["global"]["extra"]>) => setGlobal({ extra: next });
  // giá trị để chọn của từng trường: lấy từ chính dữ liệu tháng (máy chủ trả kèm), Loại hàng cố định Đất / Than
  const extraOptions = (id: ExtraDim) => {
    const o = sheetData.data?.options ?? lastOptions.current;
    const list = id === "classes" ? ["Đất", "Than"] : id === "units" ? o?.units : id === "products" ? o?.products : id === "excavators" ? o?.excavators : o?.excavatorUnits;
    return [...new Set([...(list ?? []), ...(extra[id] ?? [])])].map((v) => ({ value: v, label: v }));
  };
  const idOpts = (list?: { id: number; code?: string | null; name?: string | null }[]) => (list ?? []).map((o) => ({ value: o.id, label: optionLabel(o as never) }));
  const globalFilters = (
    <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm" data-testid="sheet-filters">
      <Pick title="Khu vực xúc" options={idOpts(sourceOpts.data?.excavationAreas)} selected={sources.global.areaIds} onChange={(v) => setGlobal({ areaIds: v })} />
      <Pick title="Chủng loại hàng" options={idOpts(sourceOpts.data?.cargoTypes)} selected={sources.global.cargoIds} onChange={(v) => setGlobal({ cargoIds: v })} />
      <Pick title="Nơi nhận tải" options={idOpts(sourceOpts.data?.loadingPoints)} selected={sources.global.loadingIds} onChange={(v) => setGlobal({ loadingIds: v })} />
      <Pick title="Nơi dỡ tải" options={idOpts(sourceOpts.data?.unloadingPoints)} selected={sources.global.unloadingIds} onChange={(v) => setGlobal({ unloadingIds: v })} />
      {extraIds.map((id) => (
        <span key={id} className="inline-flex items-center gap-0.5" data-testid={`sheet-extra-${id}`}>
          <Pick title={EXTRA_DIMS.find((d) => d.id === id)?.label ?? id} options={extraOptions(id)} selected={extra[id] ?? []} onChange={(v) => setExtra({ ...extra, [id]: v })} />
          <button type="button" title="Bỏ bộ lọc này" aria-label={`Bỏ bộ lọc ${id}`} onClick={() => { const { [id]: _drop, ...rest } = extra; setExtra(rest); }} className="rounded p-1 text-xs text-slate-400 hover:bg-red-50 hover:text-red-600">✕</button>
        </span>
      ))}
      <AddPicker label="Lọc thêm theo trường khác" searchHint="Tìm trường…" options={EXTRA_DIMS.filter((d) => !extraIds.includes(d.id))} onAdd={(ids) => setExtra({ ...extra, ...Object.fromEntries(ids.map((id) => [id, [] as string[]])) })} />
      <span className="text-xs text-gray-500">Lọc chung cho mọi cột số liệu tự động (kết hợp với bộ lọc riêng của từng cột).</span>
    </div>
  );
  const [snapshotBound, setSnapshotBound] = useState<Overrides>({});
  // quyết toán NL Vận tải: ca xe phục vụ lấy theo biên bản từng xe đã lưu của tháng (chưa lưu → số file Excel)
  const heads = useQuery({ queryKey: ["/report-heads", "workspace"], queryFn: () => headService.getAll({ page: 0, size: 200, sort: "id,asc" }), enabled: isThnl });
  const vtHeads = isThnl ? (heads.data?.content ?? []).filter((h) => VT_ROW_SPECS[h.code ?? ""]) : [];
  const vtDocs = useQueries({
    queries: vtHeads.map((h) => ({ queryKey: ["report-documents", reportKeyOf(h), "doc", period], queryFn: () => conveyorService.document(reportKeyOf(h), period), staleTime: 0 })),
  });
  const vtService = new Map<string, VtInputs>(); // đơn vị → số gõ tay theo xe của bản đã lưu
  vtHeads.forEach((h, i) => {
    const d = vtDocs[i]?.data;
    const inputs = d?.savedPeriod === period ? (d.data as { vtInputs?: VtInputs } | null)?.vtInputs : undefined;
    if (inputs) vtService.set(VT_ROW_SPECS[h.code ?? ""].unit, inputs);
  });
  const vtServiceJson = JSON.stringify([...vtService]);
  const thnl = useMemo(
    () => {
      if (!isThnl || !sheet || !sheetData.data) return null;
      const byUnit = new Map(JSON.parse(vtServiceJson) as [string, VtInputs][]);
      return thnlBound(sheet, sheetData.data, period, (unit, name) => (byUnit.has(unit) ? Number(byUnit.get(unit)![name]?.[VT_SERVICE_COL] ?? 0) || 0 : undefined));
    },
    [isThnl, sheet, sheetData.data, period, vtServiceJson],
  );
  const liveBound = useMemo(
    () => (isThnl ? (thnl?.cells ?? {}) : th ? tongHopBound(thSections) : sheet && sheetData.data ? boundCells(sheet, sources, sheetData.data.values as SourceValues, year, month) : {}),
    [isThnl, thnl, th, thJson, sheet, sheetData.data, sources, year, month], // eslint-disable-line react-hooks/exhaustive-deps
  );
  const bound = live ? liveBound : snapshotBound;

  const [screen, setScreen] = useState<"edit" | "view">("edit");
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  const [busy, setBusy] = useState(false);
  const [showHidden, setShowHidden] = useState(false);
  const hasHidden = (sheet?.hiddenCols.length ?? 0) > 0;
  const hiddenToggle = hasHidden && (
    <label className="flex items-center gap-1 text-xs text-slate-600" title="File mẫu đang ẩn một số cột (thường là cột không có số liệu tháng đó)">
      <input type="checkbox" checked={showHidden} onChange={(e) => setShowHidden(e.target.checked)} /> Hiện cột mẫu đang ẩn ({sheet?.hiddenCols.length})
    </label>
  );

  const [serviceOpen, setServiceOpen] = useState(false);
  const save = async (asNew: boolean, entered: Overrides = cells) => {
    setBusy(true);
    try {
      const body = { period, data: { cells: entered, ...(rowDyn?.vt ? { vtInputs: vtInputsByName(entered, vtNames, rowDyn.vt.bodyFrom) } : {}), sources, ...(excel ? { excel: true } : {}), ...(paperHead ? { head } : {}), ...(signed ? { sign } : {}), ...(isPa ? { layout, pick: paPick } : {}), ...(rowDyn ? { rowLayout: rowGroups } : {}), ...(th ? { thLayout: thSections } : {}) } as never, snapshot: { rows: [], hidden: NO_HIDDEN, bound } as never };
      const result = !asNew && editing ? await conveyorService.updateVersion(reportKey, editing.id, body) : await conveyorService.createVersion(reportKey, body);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      setHeadDrafts(({ [period]: _h, ...rest }) => rest);
      setSignDrafts(({ [period]: _s, ...rest }) => rest);
      setEditing(null);
      setSnapLayoutJson("null");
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
    setHeadDrafts((d) => ({ ...d, [v.period]: headOf(v.data, y, m) }));
    setSignDrafts((d) => ({ ...d, [v.period]: signOf(v.data) }));
    setSourcesState(sourcesOf(v.data));
    setSnapLayoutJson(
      isPa
        ? JSON.stringify(cleanLayout((v.data as { layout?: unknown } | null)?.layout))
        : ROW_DYN_SPECS[code]
          ? JSON.stringify(cleanRowLayout((v.data as { rowLayout?: unknown } | null)?.rowLayout))
          : code === TONG_HOP_CODE
            ? JSON.stringify(cleanThLayout((v.data as { thLayout?: unknown } | null)?.thLayout))
            : "null",
    );
    setSnapshotBound(boundOf(v));
    setLive(false);
    setEditing(v);
    setScreen("edit");
  };
  const cancelEdit = () => {
    if (editing) setDrafts(({ [editing.period]: _x, ...rest }) => rest);
    if (editing) setHeadDrafts(({ [editing.period]: _x, ...rest }) => rest);
    if (editing) setSignDrafts(({ [editing.period]: _x, ...rest }) => rest);
    const was = editing;
    setSnapLayoutJson("null");
    setSourcesState(loadSources());
    setLive(true);
    setEditing(null);
    if (was) {
      setViewing(was);
      setScreen("view");
    } else setScreen("edit");
  };
  const openOriginal = () => {
    setSnapLayoutJson("null");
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
  const failed = model.isError || saved.isError;
  const effective = { ...bound, ...cells };
  const autoKeys = new Set(Object.keys(bound).filter((k) => !(k in cells)));
  const tf = useMemo(() => (shown ? textFields(shown, effective, year, month) : { head: [], foot: [] }), [shown, effective, year, month]);
  const autoNo = (paperHead ? 3 : 1) + (tf.head.length ? 1 : 0) + (tf.foot.length ? 1 : 0);

  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vBound = boundOf(viewing);
    const vCells = { ...vBound, ...cellsOf(viewing.data) };
    const vAuto = new Set(Object.keys(vBound).filter((k) => !(k in cellsOf(viewing.data))));
    const vx = (viewing.data as { excel?: boolean } | null)?.excel ? excelMonth(code, viewing.period) : null;
    const vRowDyn = vx ? undefined : ROW_DYN_SPECS[code];
    const vThOn = !vx && code === TONG_HOP_CODE;
    const vRows = vRowDyn ? cleanRowLayout((viewing.data as { rowLayout?: unknown } | null)?.rowLayout) : null;
    const vTh = vThOn ? cleanThLayout((viewing.data as { thLayout?: unknown } | null)?.thLayout) : null;
    const vSheet = shownOf(
      vx && model.data
        ? excelModel(model.data, vx)
        : isPa
          ? buildPaModel(cleanLayout((viewing.data as { layout?: unknown } | null)?.layout) ?? [])
          : vRowDyn && vRows && model.data
            ? buildRowDynModel(model.data, vRowDyn, vRows)
            : vThOn && vTh && model.data
              ? buildTongHopModel(model.data, vTh)
              : vRowDyn || vThOn || excel
                ? model.data // bản lưu trước khi dựng hàng theo máy / theo biểu đơn vị / theo Excel: theo mẫu cũ
                : sheetFor(sourcesOf(viewing.data)),
    );
    const vHead = paperHead ? headOf(viewing.data, vy, vm) : undefined;
    const vSign = signed ? signOf(viewing.data) : undefined;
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
          <PrintButton target={paperRef} title={versionLabel(name, viewing)} disabled={!vSheet} />
          <Button size="sm" variant="outline" disabled={!vSheet} onClick={() => vSheet && void exportSheet(vSheet, vCells, vy, vm, name, showHidden, vHead, vSign).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
        <div className="bg-[#eef2f9] p-3" ref={paperRef}>{vSheet ? <SheetGrid model={vSheet} overrides={vCells} year={vy} month={vm} readOnly showHidden={showHidden} boundKeys={vAuto} head={vHead} sign={vSign} /> : <div className="text-sm text-slate-500">Đang tải…</div>}</div>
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
          {rowDyn?.vt && (
            <Button size="sm" variant="outline" className="border-sky-600 text-sky-700 hover:bg-sky-50" disabled={!ready || busy || !vtNames.length} onClick={() => setServiceOpen(true)} title="Gõ số ca xe phục vụ từng xe, cộng vào cột Ca xe">
              <Truck className="h-4 w-4" /> Nhập ca xe phục vụ
            </Button>
          )}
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
          <PrintButton target={paperRef} title={`${name} tháng ${month}-${year}`} disabled={!ready || !sheet} />
          <Button size="sm" variant="outline" disabled={!ready} onClick={() => shown && void exportSheet(shown, effective, year, month, name, showHidden, paperHead ? head : undefined, signed ? sign : undefined).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
      </div>
      {serviceOpen && rowDyn?.vt && (
        <VtServiceDialog
          title={`Ca xe phục vụ — ${rowDyn.vt.unit} tháng ${month}/${year}`}
          rows={vtNames.map((n, i) => {
            const row = rowDyn.vt!.bodyFrom + i;
            return { name: n, cls: rowGroups.map((g) => g.info?.[n]).find(Boolean) ?? "", trips: Number(effective[`${row},${VT_TRIPS_COL}`] ?? 0), value: String(effective[`${row},${VT_SERVICE_COL}`] ?? "") };
          })}
          busy={busy}
          onClose={() => setServiceOpen(false)}
          onSave={(values) => {
            const next: Overrides = { ...cells };
            values.forEach((v, i) => {
              const key = `${rowDyn.vt!.bodyFrom + i},${VT_SERVICE_COL}`;
              if (v.trim() === "") delete next[key];
              else next[key] = Number(v.trim().replace(",", "."));
            });
            setDrafts((d) => ({ ...d, [period]: next }));
            setServiceOpen(false);
            void save(false, next);
          }}
        />
      )}
      {!fixed && globalFilters /* tờ có nguồn khai sẵn: chỉ xem cấu thành dữ liệu, không lọc chung */}
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        Bảng dựng đúng theo sheet mẫu. Bấm vào ô của tờ bên phải để gõ số (Enter xuống dòng, Tab sang phải); ô công thức tự tính lại khi bạn nhập.
        Muốn tính nhanh có thể gõ phép tính bắt đầu bằng dấu = (ví dụ =37+69+504). Chữ <b>THÁNG … NĂM …</b> theo ô Tháng / Năm ở trên.
        {failed && <span className="text-red-600"> Không tải được dữ liệu.</span>}
      </div>
      <div className="grid items-start gap-3 bg-[#eef2f9] p-3 lg:grid-cols-[280px_minmax(0,1fr)] xl:grid-cols-[340px_minmax(0,1fr)]">
        <aside ref={asideRef} className="space-y-3 rounded border bg-white p-3 shadow-sm lg:sticky lg:top-2 lg:overflow-y-auto">
          {sheet ? (
            <>
              {paperHead && <HeadingSections texts={head} onChange={(t) => ready && setHeadDrafts((d) => ({ ...d, [period]: t }))} />}
              <SheetForm model={shown ?? sheet} overrides={effective} year={year} month={month} onChange={change} onFocusCell={setActiveCell} numberFrom={paperHead ? 3 : 1} />
              {flex && base && (
                <Section title="Cột tự nhập: sửa tiêu đề, thêm cột" hint="Các cột này không có số liệu tự động. Sửa tiêu đề hoặc thêm cột ngay bên cạnh; cột thêm cộng vào tổng như cột gốc." tone="blue" icon={Columns3}>
                  <SheetColumnsPanel model={base} anchors={flex} groups={groupsFor(sources)} onChange={changeColumns} />
                </Section>
              )}
              {isThnl && (
                <div className="rounded border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900" data-testid="thnl-note">
                  Cung độ, m3, Tkm, tấn than, NLĐM, nhiên liệu thực hiện và ca xe cộng từ phần mềm theo phân xưởng và chủng loại xe; dòng cộng tự tính. Dầu nhờn, mỡ, xe phục vụ gõ tay{excel ? " (tháng này nạp sẵn theo file Excel)" : ""}.
                  {live && !!thnl?.missing.length && <div className="mt-1 text-amber-700">Xe chưa vào dòng nào của mẫu: {thnl.missing.slice(0, 8).join("; ")}{thnl.missing.length > 8 ? ` và ${thnl.missing.length - 8} xe nữa` : ""}.</div>}
                </div>
              )}
              {excel && !isThnl && (
                <p className="rounded border border-sky-200 bg-sky-50 p-2 text-xs text-sky-900" data-testid="sheet-excel-month">
                  Tháng này hiện đúng bảng và số của file Excel: mọi số là ô nhập, sửa hoặc dán (Ctrl+V, hoặc chuột phải → Dán) được cả khối; ô tổng tự tính lại. Không lấy số tự động.
                </p>
              )}
              <Section title={`${autoNo}. Số liệu tự động`} hint="Cột nào của bảng lấy chỉ tiêu nào từ kết quả tính sản lượng." tone="blue" icon={Database}>
                {isPa && (
                  <div className="space-y-1.5 rounded border border-slate-200 bg-white p-2 text-xs" data-testid="pa-pick">
                    <div className="text-slate-600">
                      Cột tự sinh theo tháng: {dyn?.note} (tên theo danh mục), trong nhóm là các máy xúc. Ô Đơn vị / Máy xúc có đủ danh mục, cái nào có số trong tháng được tick sẵn; tick thêm máy chưa có số thì thêm cột trống.
                    </div>
                    <div className="flex flex-wrap items-center gap-2">
                      {dyn?.catalogPicks && (
                        <>
                          <Pick title="Nhóm vỉa" options={(sourceOpts.data?.loadingPoints ?? []).map((o) => ({ value: o.id, label: optionLabel(o as never) }))} selected={paPick.loadingIds ?? []} onChange={(v) => setPaPick({ ...paPick, loadingIds: v as number[] })} />
                          <Pick title="Chủng loại hàng" options={(sourceOpts.data?.cargoTypes ?? []).map((o) => ({ value: o.id, label: optionLabel(o as never) }))} selected={paPick.cargoIds ?? []} onChange={(v) => setPaPick({ ...paPick, cargoIds: v as number[] })} />
                        </>
                      )}
                      <Pick title="Đơn vị" options={paChoiceList.map((u) => ({ value: u.code, label: u.name }))} selected={pickedUnits(paChoiceList, paPick, paAll)} onChange={(v) => setPaPick({ ...paPick, units: v })} />
                      {(() => {
                        const units = pickedUnits(paChoiceList, paPick, paAll);
                        const opts = [...new Set(paChoiceList.filter((u) => units.includes(u.code)).flatMap((u) => u.machines))];
                        const sel = pickedMachines(paChoiceList, paPick, paAll).filter((m) => opts.includes(m));
                        return <Pick title="Máy xúc" options={opts.map((m) => ({ value: m, label: m }))} selected={sel} onChange={(v) => setPaPick({ ...paPick, machines: v })} />;
                      })()}
                    </div>
                    {dyn && (
                      <button type="button" className="flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 text-slate-700 hover:bg-slate-50" title="Trả các ô chọn về mặc định của mẫu" onClick={() => setPaPick(defaultPick(dyn))}>
                        <RotateCcw className="h-3.5 w-3.5" /> Lọc mặc định
                      </button>
                    )}
                    {sheetData.isSuccess && paAll.length === 0 && <div className="text-amber-700">Tháng này chưa có chuyến nào khớp bộ lọc.</div>}
                  </div>
                )}
                {rowDyn && (
                  <div className="rounded border border-slate-200 bg-white p-2 text-xs text-slate-600" data-testid="row-dyn-note">
                    {rowDyn.note} {rowDyn.vt ? "Xe có thêm / bớt chuyến thì bảng tự thêm / bớt dòng." : "Danh mục có thêm / bớt máy thì bảng tự thêm / bớt dòng."}
                    {vtSeed && <div className="text-sky-800" data-testid="vt-excel-note">Tháng này cột Nhiên liệu sử dụng (AH) và dầu giải trình (AE) nạp sẵn theo file Excel, sửa / dán được.</div>}
                    {sheetData.isSuccess && live && rowGroups.length === 0 && <div className="text-amber-700">{rowDyn.vt ? "Tháng này đơn vị chưa có xe nào có chuyến." : "Chưa có máy nào trong danh mục của đơn vị."}</div>}
                  </div>
                )}
                {th && (
                  <div className="space-y-1 rounded border border-slate-200 bg-white p-2 text-xs text-slate-600" data-testid="tong-hop-note">
                    <div>Thân biểu (công trường I–VI) lấy từ bản đã lưu mới nhất của tháng của từng biểu đơn vị, đủ cả số gõ tay; máy không có số được bỏ. Sửa ở biểu đơn vị, lưu, rồi mở lại biểu này để lấy số mới. PX SC1/2/3, Phòng TB gõ tay như cũ.</div>
                    {thData.isLoading && live && <div>Đang đọc các biểu đơn vị…</div>}
                    {thData.isError && live && <div className="text-red-600">Không đọc được các biểu đơn vị.</div>}
                    <ul className="list-disc pl-4">
                      {UNIT_SPECS.map((u) => {
                        const s = thSections.find((x) => x.code === u.code);
                        return (
                          <li key={u.code} className={s?.from ? "" : "text-amber-700"}>
                            {u.label}: {s?.from ? `bản ${s.from}` : "tháng này chưa lưu bản nào — đang lấy số tự động mới nhất (chưa có số gõ tay)"}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
                <SheetSourcesPanel
                  model={sheet}
                  config={sources}
                  onChange={changeSources}
                  options={sheetData.data?.options ?? { units: [], products: [], excavators: [], excavatorUnits: [] }}
                  ids={sourceOpts.data}
                  loading={sheetData.isFetching && live}
                  fixed={fixed}
                  onReset={fixed && !isPa && !rowDyn ? () => changeSources(defaultSourcesFor(code)) : undefined}
                  readOnly={isPa || (!!rowDyn && !rowDyn.vt) || th || isThnl}
                />
                {!live && editing && (
                  <div className="flex flex-wrap items-center gap-2 text-xs text-slate-600">
                    Đang dùng số tự động đã chụp lúc lưu bản này.
                    <button type="button" className="rounded border border-blue-600 px-2 py-0.5 text-blue-700 hover:bg-blue-50" onClick={() => setLive(true)}>Lấy lại số mới nhất</button>
                  </div>
                )}
              </Section>
              {signed && <SignerSections signers={sign.signers} reviewers={sign.reviewers} startNo={autoNo + 1} onChange={(p) => ready && setSignDrafts((d) => ({ ...d, [period]: { ...sign, ...p } }))} />}
            </>
          ) : (
            <div className="text-sm text-gray-500">Đang tải…</div>
          )}
        </aside>
        <div className="min-w-0 rounded-lg" ref={paperRef}>
          {!!sheet?.inputCols?.length && !showHidden && (
            <div className="mb-1 text-xs text-amber-700" data-testid="input-cols-note" data-no-print>
              Cột {sheet.inputCols.map(colLetter).join(", ")} (hệ số của Tổng NLĐM) chỉ hiện khi nhập — gõ tay, không có trên bản xem, bản in và Excel.
            </div>
          )}
          {sheet ? <SheetGrid model={shown ?? sheet} overrides={effective} year={year} month={month} showHidden={showHidden} boundKeys={autoKeys} onChange={change} activeCell={activeCell} head={paperHead ? head : undefined} sign={signed ? sign : undefined} /> : <div className="text-sm text-slate-500">Đang tải…</div>}</div>
      </div>
    </div>
  );
}
