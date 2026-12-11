import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Save } from "lucide-react";
import { useMemo, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import ConveyorForm from "./ConveyorForm";
import ConveyorPaper from "./ConveyorPaper";
import ListFilter from "./ListFilter";
import { exportConveyor } from "./conveyorExcel";
import { blankDoc, buildConveyorSheet, defaultDoc, normalizeDoc, NO_HIDDEN, type ConveyorDoc, type ConveyorHidden } from "./conveyorLogic";
import { conveyorService } from "./conveyorService";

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
  const [hidden, setHidden] = useState<ConveyorHidden>(() => {
    try {
      const v = JSON.parse(localStorage.getItem(hiddenKey) ?? "null");
      const list = (x: unknown) => (Array.isArray(x) ? x.filter((s) => typeof s === "string") : []);
      return v ? { areas: list(v.areas), floors: list(v.floors), excavators: list(v.excavators) } : NO_HIDDEN;
    } catch {
      return NO_HIDDEN;
    }
  });
  const changeHidden = (patch: Partial<ConveyorHidden>) => {
    const next = { ...hidden, ...patch };
    setHidden(next);
    try {
      localStorage.setItem(hiddenKey, JSON.stringify(next));
    } catch {
      /* trình duyệt chặn lưu — bỏ qua */
    }
  };
  const sheet = useMemo(() => buildConveyorSheet(rows.data ?? [], hidden), [rows.data, hidden]);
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
  const save = async () => {
    setBusy(true);
    try {
      const result = await conveyorService.save(reportKey, period, doc);
      client.setQueryData(["report-documents", reportKey, "doc", period], result);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      toast.success(`Đã lưu chữ và người ký của tháng ${month}/${year}.`);
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      toast.error(status === 403 ? "Bạn chưa có quyền Sửa ở mục Đầu báo cáo." : "Không lưu được, thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2 text-sm">
        {leading}
        <h1 className="mr-2 text-sm font-bold uppercase text-slate-800">{name}</h1>
        <label className="flex items-center gap-1">
          Tháng
          <select className={select} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          Năm
          <select className={select} value={year} onChange={(e) => setYear(Number(e.target.value))}>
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
          <Button size="sm" variant="outline" className={dirty ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" : ""} disabled={!ready || busy} onClick={save}>
            <Save className="h-4 w-4" /> Lưu
          </Button>
          {hasData && (
            <Button size="sm" variant="outline" disabled={!ready || !rows.isSuccess} onClick={() => void exportConveyor(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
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
