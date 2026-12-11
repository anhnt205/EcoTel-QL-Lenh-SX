import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyPlus, Download, FilePlus2, Mountain, Pencil, Save, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConveyorForm from "./ConveyorForm";
import ListFilter from "./ListFilter";
import OutPaper from "./OutPaper";
import { VERSIONS_KEY, versionLabel } from "./versionLabel";
import { exportOutBunker } from "./outExcel";
import { normalizeDoc, NO_HIDDEN, type ConveyorDoc, type ConveyorHidden, type ConveyorRow } from "./conveyorLogic";
import { buildOutSheet, defaultOutDoc, parseDensity, type OutRow } from "./outLogic";
import { cleanHidden, cleanSource, optionLabel, sameIds } from "./reportState";
import { conveyorService, NO_SOURCE, type ConveyorSource, type VersionDetail, type VersionSnapshot } from "./conveyorService";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * Báo cáo "Đá xúc ra khỏi bunke băng tải" (2026-12-12, "làm y vậy chỉ khác mẫu báo cáo"): cùng cách làm với Băng tải – Bản kê
 * (Lưu / phiên bản Ver.NN / cây báo cáo / ô chọn nguồn / bộ lọc / Tải xuống Excel), chỉ khác bảng: ngày × máy xúc × PXVT × số xe.
 */
export default function OutBunkerReportPage({
  name,
  reportKey,
  leading,
  command,
  onSaved,
  onActiveVersion,
}: {
  name: string;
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
  const rows = useQuery({
    queryKey: ["report-documents", reportKey, "rows", year, month, source.cargoIds, source.loadingIds, source.unloadingIds, source.areaIds],
    queryFn: () => conveyorService.outRows(year, month, source),
    staleTime: 0,
  });
  const saved = useQuery({ queryKey: ["report-documents", reportKey, "doc", period], queryFn: () => conveyorService.document(reportKey, period), staleTime: 0 });

  const [drafts, setDrafts] = useState<Record<string, ConveyorDoc>>({});
  const fromOtherMonth = !!saved.data?.savedPeriod && saved.data.savedPeriod !== period;
  const doc = drafts[period] ?? normalizeDoc(saved.data?.data, fromOtherMonth, defaultOutDoc(year, month), year, month);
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

  const [screen, setScreen] = useState<"edit" | "view">("edit");
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  const [editLive, setEditLive] = useState(false);
  const snapshotRows = editing && !editLive ? ((editing.snapshot?.rows as unknown as OutRow[] | undefined) ?? null) : null;
  const sourceRows: OutRow[] = snapshotRows ?? rows.data ?? [];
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
  const defaultCargoIds = (sourceOpts.data?.cargoTypes ?? []).filter((o) => (o.code ?? "").toLowerCase() === (sourceOpts.data?.defaultCargoCode ?? "dabunke")).map((o) => o.id);
  const cargoSelected = source.cargoIds.length ? source.cargoIds : defaultCargoIds;
  const loadingOptions = (sourceOpts.data?.loadingPoints ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const defaultLoadingIds = sourceOpts.data?.defaultLoadingIds ?? [];
  const loadingSelected = source.loadingIds.length ? source.loadingIds : defaultLoadingIds;
  const areaOptions = (sourceOpts.data?.excavationAreas ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const areaSelected = source.areaIds.length ? source.areaIds : (sourceOpts.data?.excavationAreas ?? []).map((o) => o.id);
  const unloadingOptions = (sourceOpts.data?.unloadingPoints ?? []).map((o) => ({ value: String(o.id), label: optionLabel(o) }));
  const unloadingSelected = source.unloadingIds.length ? source.unloadingIds : (sourceOpts.data?.unloadingPoints ?? []).map((o) => o.id);

  const density = parseDensity(doc.density);
  const sheet = useMemo(() => buildOutSheet(sourceRows, hidden, density), [sourceRows, hidden, density]);
  const hiddenCount =
    hidden.areas.filter((a) => sheet.options.units.includes(a)).length +
    hidden.floors.filter((a) => sheet.options.vehicles.includes(a)).length +
    hidden.excavators.filter((a) => sheet.options.excavators.includes(a)).length;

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
    setDrafts((d) => ({ ...d, [v.period]: normalizeDoc(v.data, false, defaultOutDoc(y, m), y, m) }));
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
  const activeId = screen === "view" ? (viewing?.id ?? null) : (editing?.id ?? null);
  useEffect(() => {
    onActiveVersion?.(activeId);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeId]);

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";

  /** Ô nhập thể trọng bình quân (cột THỂ TRỌNG, ô D1 trong file Excel). */
  const densityBox = (
    <section className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex items-center gap-2 bg-blue-600 px-3 py-2 text-white">
        <span className="flex h-6 w-6 items-center justify-center rounded-md bg-white/20"><Mountain className="h-3.5 w-3.5" /></span>
        <h2 className="text-[13px] font-bold">3. Thể trọng bình quân</h2>
      </div>
      <p className="px-3 pt-2 text-xs leading-snug text-slate-500">Khối lượng (tấn) = thể trọng × V (m³), làm tròn tới tấn. Đổi số này thì cả bảng tính lại.</p>
      <div className="p-3 pt-2">
        <label className="block">
          <span className="text-xs font-semibold text-slate-700">Thể trọng (tấn/m³)</span>
          <input
            id="f-density"
            value={doc.density ?? ""}
            onChange={(e) => edit({ density: e.target.value })}
            inputMode="decimal"
            className="mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-right text-sm text-slate-800 shadow-sm outline-none hover:border-slate-400 focus:border-sky-500"
          />
        </label>
      </div>
    </section>
  );

  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vDoc = normalizeDoc(viewing.data, false, defaultOutDoc(vy, vm), vy, vm);
    const vSheet = buildOutSheet((viewing.snapshot?.rows as unknown as OutRow[] | undefined) ?? [], cleanHidden(viewing.snapshot?.hidden), parseDensity(vDoc.density));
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
          <Button size="sm" variant="outline" onClick={() => void exportOutBunker(vSheet, vDoc, vy, vm).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
        <div className="bg-[#eef2f9] p-3">
          <OutPaper doc={vDoc} sheet={vSheet} year={vy} month={vm} loading={false} activeField={null} onFocusField={() => undefined} />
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
          <Button size="sm" variant="outline" disabled={!ready || (!editing && !rows.isSuccess)} onClick={() => void exportOutBunker(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải xuống (Excel)
          </Button>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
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
          hint="Chọn nơi nhận tải lấy vào báo cáo (mặc định Băng tải)"
          options={loadingOptions}
          hidden={loadingOptions.map((o) => o.value).filter((v) => !loadingSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = loadingOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, loadingIds: sel.length === 0 || sameIds(sel, defaultLoadingIds) ? [] : sel });
          }}
        />
        <ListFilter
          title="Nơi dỡ tải"
          hint="Chọn nơi dỡ tải lấy vào báo cáo"
          options={unloadingOptions}
          hidden={unloadingOptions.map((o) => o.value).filter((v) => !unloadingSelected.includes(Number(v)))}
          onChange={(hid) => {
            const sel = unloadingOptions.map((o) => Number(o.value)).filter((id) => !hid.includes(String(id)));
            changeSource({ ...source, unloadingIds: sel.length === 0 || sel.length === unloadingOptions.length ? [] : sel });
          }}
        />
        <ListFilter title="Máy xúc" options={sheet.options.excavators.map((v) => ({ value: v, label: v || "(chưa có máy xúc)" }))} hidden={hidden.excavators} onChange={(excavators) => changeHidden({ excavators })} />
        <ListFilter title="PXVT" options={sheet.options.units.map((v) => ({ value: v, label: v || "(chưa có PXVT)" }))} hidden={hidden.areas} onChange={(areas) => changeHidden({ areas })} />
        <ListFilter title="Số xe" options={sheet.options.vehicles.map((v) => ({ value: v, label: v || "(chưa có số xe)" }))} hidden={hidden.floors} onChange={(floors) => changeHidden({ floors })} />
      </div>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        Số liệu: Chủng loại hàng, Nơi nhận tải, Nơi dỡ tải và Khu vực xúc theo ô chọn ở trên (mặc định <b>DaBunKe</b>, nơi nhận tải <b>Băng tải</b>); mỗi dòng là một ngày × máy xúc × PXVT × số xe, cộng số chuyến và V (m³) từ các chuyến Vận tải. Gõ ở khung trái, tờ bên phải đổi theo; bấm vào một chỗ trên tờ giấy để nhảy tới ô của nó.
        {fromOtherMonth && !dirty && <span className="text-amber-700"> Đang dùng chữ và người ký của tháng {saved.data!.savedPeriod!.split("-").reverse().join("/")}.</span>}
        {hiddenCount > 0 && <span className="text-blue-700"> Đang lọc bớt ({hiddenCount} giá trị bị ẩn): bảng và tổng chỉ tính phần đang hiện.</span>}
        {sheet.pending > 0 && <span className="text-amber-700"> Có {sheet.pending} chuyến Vận tải chưa tính được V (thiếu Mô hình hoặc Tỷ trọng trong danh mục): vẫn tính số chuyến nhưng chưa có m³.</span>}
        {density === null && <span className="text-red-600"> Chưa nhập thể trọng nên cột khối lượng (tấn) đang để 0.</span>}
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
          {ready ? <ConveyorForm doc={doc} edit={edit} hasData={false} extra={densityBox} /> : <div className="text-sm text-gray-500">Đang tải…</div>}
        </aside>
        <div className="min-w-0 rounded-lg">
          <OutPaper doc={doc} sheet={sheet} year={year} month={month} loading={rows.isLoading} activeField={active} onFocusField={focusField} />
        </div>
      </div>
    </div>
  );
}
