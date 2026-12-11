import { useQuery, useQueryClient } from "@tanstack/react-query";
import { CopyPlus, Download, FilePlus2, Layers, Pencil, Save, X } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConveyorForm from "./ConveyorForm";
import ConveyorPaper from "./ConveyorPaper";
import ListFilter from "./ListFilter";
import { VERSIONS_KEY, versionLabel } from "./versionLabel";
import { exportConveyor } from "./conveyorExcel";
import { blankDoc, buildConveyorSheet, defaultDoc, normalizeDoc, NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";
import { conveyorService, NO_SOURCE, type ConveyorSource, type SourceOption, type VersionDetail, type VersionSnapshot } from "./conveyorService";

const cleanHidden = (v: Partial<ConveyorHidden> | null | undefined): ConveyorHidden => {
  const list = (x: unknown) => (Array.isArray(x) ? x.filter((s): s is string => typeof s === "string") : []);
  return v ? { areas: list(v.areas), floors: list(v.floors), excavators: list(v.excavators) } : NO_HIDDEN;
};

const cleanSource = (v: Partial<ConveyorSource> | null | undefined): ConveyorSource => {
  const ids = (x: unknown) => (Array.isArray(x) ? x.filter((n): n is number => typeof n === "number") : []);
  return v ? { cargoIds: ids(v.cargoIds), loadingIds: ids(v.loadingIds), unloadingIds: ids(v.unloadingIds), areaIds: ids(v.areaIds) } : NO_SOURCE;
};
const sameIds = (a: number[], b: number[]) => a.length === b.length && a.every((x) => b.includes(x));
const optionLabel = (o: SourceOption) => (o.name && o.code ? `${o.name} (${o.code})` : (o.name ?? o.code ?? String(o.id)));

/**
 * Màn của MỘT báo cáo trong danh sách: trái nhập chữ / người ký, phải xem trước tờ báo cáo đổi theo ngay.
 * reportKey "bang-tai" = Băng tải – Bản kê (có bảng số liệu); "head-<id>" = báo cáo mới tạo, chưa có bảng.
 */
/** Lệnh từ cây báo cáo bên trái: mở báo cáo gốc ("new"), xem hay chỉnh sửa một phiên bản đã lưu. nonce đổi = lệnh mới (bấm lại cùng chỗ vẫn chạy). */
export interface ReportCommand {
  /** khóa báo cáo nhận lệnh (lệnh của báo cáo khác bị bỏ qua) */
  key: string;
  mode: "new" | "view" | "edit";
  id?: number;
  nonce: number;
}

export default function ConveyorReportPage({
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
  /** đã lưu xong một phiên bản: cây mở nhánh báo cáo này */
  onSaved?: () => void;
  /** phiên bản đang xem / sửa (null = báo cáo gốc) để cây tô sáng */
  onActiveVersion?: (id: number | null) => void;
}) {
  const hasData = reportKey === "bang-tai";
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const client = useQueryClient();

  // Nguồn số liệu do người dùng chọn: Chủng loại hàng (mặc định DaBunKe) và Nơi dỡ tải (mặc định tất cả) — nhớ theo máy
  const sourceKey = `tk.report.${reportKey}.source`;
  const loadSource = (): ConveyorSource => {
    try {
      return cleanSource(JSON.parse(localStorage.getItem(sourceKey) ?? "null"));
    } catch {
      return NO_SOURCE;
    }
  };
  const [source, setSource] = useState<ConveyorSource>(loadSource);
  const sourceOpts = useQuery({ queryKey: ["report-documents", reportKey, "source-options"], queryFn: conveyorService.sourceOptions, staleTime: 5 * 60_000, enabled: hasData });
  const rows = useQuery({
    queryKey: ["report-documents", reportKey, "rows", year, month, source.cargoIds, source.loadingIds, source.unloadingIds, source.areaIds],
    queryFn: () => conveyorService.rows(year, month, source),
    staleTime: 0,
    enabled: hasData,
  });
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
  // Nút "Gộp nhóm vỉa": mặc định tách riêng từng vỉa; bật thì 13-1, 13-2, 13-1+13-2 gộp thành "CỤM VỈA 13-2, 13-1"
  const mergeKey = `tk.report.${reportKey}.merge`;
  const loadMerge = () => {
    try {
      return localStorage.getItem(mergeKey) === "1";
    } catch {
      return false;
    }
  };
  const [mergeSeams, setMergeSeams] = useState<boolean>(loadMerge);
  const changeMerge = (on: boolean) => {
    setMergeSeams(on);
    changeHidden({ areas: [] }); // nhãn nhóm vỉa đổi theo chế độ nên bỏ lọc nhóm vỉa cũ
    try {
      localStorage.setItem(mergeKey, on ? "1" : "0");
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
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
  const [screen, setScreen] = useState<"edit" | "view">("edit");
  const [editing, setEditing] = useState<VersionDetail | null>(null);
  const [viewing, setViewing] = useState<VersionDetail | null>(null);
  // Đang chỉnh sửa một bản: dùng số liệu lúc lưu, cho tới khi người dùng đổi nguồn (chủng loại hàng / nơi dỡ tải) thì lấy số mới
  const [editLive, setEditLive] = useState(false);
  const snapshotRows = editing && !editLive ? (editing.snapshot?.rows ?? null) : null;
  const sourceRows = snapshotRows ?? rows.data ?? [];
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
  const sheet = useMemo(() => buildConveyorSheet(sourceRows, hidden, mergeSeams), [sourceRows, hidden, mergeSeams]);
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
  const snapshot = (): VersionSnapshot => ({ rows: sourceRows, hidden, source, mergeSeams });
  /** asNew: tạo phiên bản mới (mặc định); ngược lại ghi đè bản đang sửa. Xong → xem bản vừa lưu, cây bên trái mở nhánh báo cáo. */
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
      setMergeSeams(loadMerge());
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
    setDrafts((d) => ({ ...d, [v.period]: normalizeDoc(v.data, false, hasData ? defaultDoc(y, m) : blankDoc(name, y, m), y, m) }));
    setHidden(cleanHidden(v.snapshot?.hidden));
    setSource(cleanSource(v.snapshot?.source));
    setMergeSeams(v.snapshot?.mergeSeams === true);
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
    setMergeSeams(loadMerge());
    if (editing) {
      setViewing(editing);
      setScreen("view");
    } else setScreen("edit");
  };
  /** Về báo cáo gốc (soạn mới). */
  const openOriginal = () => {
    setEditing(null);
    setEditLive(false);
    setHidden(loadHidden());
    setSource(loadSource());
    setMergeSeams(loadMerge());
    setScreen("edit");
  };

  // Lệnh từ cây bên trái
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

  if (screen === "view" && viewing) {
    const [vy, vm] = viewing.period.split("-").map(Number);
    const vDoc = normalizeDoc(viewing.data, false, hasData ? defaultDoc(vy, vm) : blankDoc(name, vy, vm), vy, vm);
    const vSheet = buildConveyorSheet(viewing.snapshot?.rows ?? [], cleanHidden(viewing.snapshot?.hidden), viewing.snapshot?.mergeSeams === true);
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
          {hasData && (
            <Button size="sm" variant="outline" onClick={() => void exportConveyor(vSheet, vDoc, vy, vm).catch(() => toast.error("Không tạo được file Excel."))}>
              <Download className="h-4 w-4" /> Tải xuống (Excel)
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
            <ListFilter title="Nhóm vỉa" options={sheet.options.areas.map((v) => ({ value: v, label: v }))} hidden={hidden.areas} onChange={(areas) => changeHidden({ areas })} />
            <button
              type="button"
              onClick={() => changeMerge(!mergeSeams)}
              aria-pressed={mergeSeams}
              title="Gộp 13-1, 13-2, 13-1+13-2 thành một dòng CỤM VỈA 13-2, 13-1 (tắt: tách riêng từng vỉa)"
              className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium shadow-sm ${mergeSeams ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
            >
              <Layers className="h-4 w-4" /> Gộp nhóm vỉa
            </button>
            <ListFilter title="Máy xúc" options={sheet.options.excavators.map((v) => ({ value: v, label: v || "(chưa có máy xúc)" }))} hidden={hidden.excavators} onChange={(excavators) => changeHidden({ excavators })} />
            <ListFilter title="Tầng xúc" options={sheet.options.floors.map((v) => ({ value: v, label: v === "" ? "(chưa có tầng)" : v }))} hidden={hidden.floors} onChange={(floors) => changeHidden({ floors })} />
          </>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" className="border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" disabled={!ready || busy || (hasData && !editing && !rows.isSuccess)} onClick={() => void save(false)}>
            <Save className="h-4 w-4" /> Lưu
          </Button>
          {editing && (
            <Button size="sm" variant="outline" className="border-emerald-600 bg-emerald-600 text-white hover:bg-emerald-700 hover:text-white" disabled={!ready || busy} onClick={() => void save(true)}>
              <CopyPlus className="h-4 w-4" /> Lưu thành bản mới
            </Button>
          )}
          {hasData && (
            <Button size="sm" variant="outline" disabled={!ready || (!editing && !rows.isSuccess)} onClick={() => void exportConveyor(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
              <Download className="h-4 w-4" /> Tải xuống (Excel)
            </Button>
          )}
        </div>
      </div>
      <div className="border-b border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-gray-500">
        {hasData && (
          <>
            Số liệu: Chủng loại hàng, Nơi nhận tải, Nơi dỡ tải và Khu vực xúc theo ô chọn ở trên (mặc định <b>DaBunKe</b>, nơi nhận tải <b>Băng tải</b>, mọi nơi dỡ tải, mọi khu vực xúc), lấy theo số liệu Vận tải báo (tính nhanh, chưa cần khớp), gom theo nhóm vỉa.{" "}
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
