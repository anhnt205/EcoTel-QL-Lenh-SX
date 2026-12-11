import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Save } from "lucide-react";
import { useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import ConveyorForm from "./ConveyorForm";
import ConveyorPaper from "./ConveyorPaper";
import { exportConveyor } from "./conveyorExcel";
import { blankDoc, buildConveyorSheet, normalizeDoc, type ConveyorDoc } from "./conveyorLogic";
import { conveyorService } from "./conveyorService";

/**
 * Màn của MỘT báo cáo trong danh sách: trái nhập chữ / người ký, phải xem trước tờ báo cáo đổi theo ngay.
 * reportKey "bang-tai" = Băng tải – Bản kê (có bảng số liệu); "head-<id>" = báo cáo mới tạo, chưa có bảng.
 */
export default function ConveyorReportPage({ name, reportKey }: { name: string; reportKey: string }) {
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
  const doc = drafts[period] ?? normalizeDoc(saved.data?.data, fromOtherMonth, hasData ? undefined : blankDoc(name));
  const dirty = !!drafts[period];
  const ready = saved.isSuccess;
  const edit = (patch: Partial<ConveyorDoc>) => ready && setDrafts((d) => ({ ...d, [period]: { ...(d[period] ?? doc), ...patch } }));

  const sheet = useMemo(() => buildConveyorSheet(rows.data ?? [], doc.adjusted), [rows.data, doc.adjusted]);
  const focusField = (id: string) => {
    const el = document.getElementById(id);
    el?.scrollIntoView({ block: "nearest" });
    el?.focus({ preventScroll: true });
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
    <div className="p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <div className="mr-2">
          <Link to={ROUTES.BAO_CAO.DAU_BAO_CAO} className="text-xs text-blue-700 hover:underline">← Danh sách báo cáo</Link>
          <h1 className="text-lg font-bold uppercase">{name}</h1>
        </div>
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
          <label className="flex items-center gap-1.5">
            <input type="checkbox" checked={doc.adjusted} onChange={(e) => edit({ adjusted: e.target.checked })} />
            Áp hệ số trắc địa
          </label>
        )}
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant="outline" className={dirty ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700 hover:text-white" : ""} disabled={!ready || busy} onClick={save}>
            <Save className="h-4 w-4" /> Lưu chữ và người ký
          </Button>
          {hasData && (
            <Button size="sm" variant="outline" disabled={!ready || !rows.isSuccess} onClick={() => void exportConveyor(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
              <Download className="h-4 w-4" /> Tải Excel
            </Button>
          )}
        </div>
      </div>
      <div className="mb-2 text-xs text-gray-500">
        {hasData && (
          <>
            Số liệu: Chủng loại hàng <b>DaBunKe</b>, Nơi nhận tải <b>Băng tải</b>, lấy theo báo cáo Nhập liệu Khai thác (Mô hình × số chuyến), gom theo nhóm vỉa.{" "}
          </>
        )}
        Gõ ở khung trái, tờ bên phải đổi theo; bấm vào một chỗ trên tờ giấy để nhảy tới ô của nó.
        {fromOtherMonth && !dirty && <span className="text-amber-700"> Đang dùng chữ và người ký của tháng {saved.data!.savedPeriod!.split("-").reverse().join("/")}.</span>}
        {sheet.pending > 0 && <span className="text-amber-700"> Có {sheet.pending} chuyến Khai thác chưa tính được (thiếu Mô hình hoặc Tỷ trọng trong danh mục) nên chưa nằm đủ trong bảng.</span>}
        {(rows.isError || saved.isError) && <span className="text-red-600"> Không tải được số liệu.</span>}
      </div>

      <div className="grid items-start gap-3 lg:grid-cols-[340px_minmax(0,1fr)]">
        <aside className="rounded border bg-white p-3 shadow-sm lg:sticky lg:top-2 lg:max-h-[calc(100vh-1rem)] lg:overflow-y-auto">
          {ready ? <ConveyorForm doc={doc} edit={edit} hasData={hasData} /> : <div className="text-sm text-gray-500">Đang tải…</div>}
        </aside>
        <div className="min-w-0 rounded border bg-gray-100 p-3">
          <ConveyorPaper doc={doc} sheet={sheet} year={year} month={month} loading={rows.isLoading} hasData={hasData} onFocusField={focusField} />
        </div>
      </div>
    </div>
  );
}
