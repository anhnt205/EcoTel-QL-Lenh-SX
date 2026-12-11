import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, Eye, FilePlus2, Pencil, Trash2 } from "lucide-react";
import { useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { conveyorService, type VersionDetail, type VersionMeta } from "./conveyorService";

const pad2 = (n: number) => String(n).padStart(2, "0");

/** "Báo cáo <tên> - 12/2026 - Tạo ngày 31/12/2026 - Ver.01" */
export function versionLabel(name: string, v: Pick<VersionMeta, "period" | "createdAt" | "version">): string {
  const [y, m] = v.period.split("-");
  const d = new Date(v.createdAt);
  const day = `${pad2(d.getDate())}/${pad2(d.getMonth() + 1)}/${d.getFullYear()}`;
  const base = /^báo cáo/i.test(name.trim()) ? name.trim() : `Báo cáo ${name.trim()}`;
  return `${base} - ${m}/${y} - Tạo ngày ${day} - Ver.${pad2(v.version)}`;
}

export const VERSIONS_KEY = "report-versions";

/**
 * Danh sách báo cáo ĐÃ LƯU (mỗi lần bấm Lưu = một phiên bản Ver.01, 02… trong tháng): Xem / Sửa / Xóa.
 * Hiện ngay sau khi Lưu (2026-12-12, chủ dự án).
 */
export default function VersionList({
  reportKey,
  name,
  leading,
  onBack,
  onView,
  onEdit,
}: {
  reportKey: string;
  name: string;
  leading?: ReactNode;
  onBack: () => void;
  onView: (v: VersionDetail) => void;
  onEdit: (v: VersionDetail) => void;
}) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: [VERSIONS_KEY, reportKey], queryFn: () => conveyorService.versions(reportKey), staleTime: 0 });
  const [busyId, setBusyId] = useState<number | null>(null);

  const open = async (v: VersionMeta, then: (d: VersionDetail) => void) => {
    setBusyId(v.id);
    try {
      then(await conveyorService.version(reportKey, v.id));
    } catch {
      toast.error("Không mở được phiên bản này.");
    } finally {
      setBusyId(null);
    }
  };
  const remove = async (v: VersionMeta) => {
    if (!window.confirm(`Xóa "${versionLabel(name, v)}"? Không khôi phục lại được.`)) return;
    setBusyId(v.id);
    try {
      await conveyorService.deleteVersion(reportKey, v.id);
      toast.success("Đã xóa phiên bản.");
      await client.invalidateQueries({ queryKey: [VERSIONS_KEY, reportKey] });
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      toast.error(status === 403 ? "Bạn chưa có quyền Xóa ở mục Đầu báo cáo." : "Không xóa được, thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  const rows = list.data ?? [];
  const btn = "h-8 gap-1.5 px-2.5 text-xs font-semibold";
  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        {leading}
        <h1 className="text-sm font-bold uppercase text-slate-800">{name}</h1>
        <span className="rounded-full bg-blue-50 px-2 py-0.5 text-xs font-semibold text-blue-700">Đã lưu: {rows.length}</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={onBack}>
          <FilePlus2 className="h-4 w-4" /> Soạn / lưu bản mới
        </Button>
      </div>
      <div className="bg-[#eef2f9] p-3">
        {list.isLoading && <div className="rounded-lg bg-white p-6 text-center text-sm text-slate-500">Đang tải…</div>}
        {list.isError && <div className="rounded-lg bg-white p-6 text-center text-sm text-red-600">Không tải được danh sách.</div>}
        {list.isSuccess && rows.length === 0 && (
          <div className="rounded-lg bg-white p-10 text-center text-sm text-slate-500">
            Chưa có báo cáo nào được lưu. Bấm <b>Lưu</b> khi soạn xong để tạo Ver.01.
          </div>
        )}
        <ul className="space-y-2">
          {rows.map((v) => (
            <li key={v.id} className="flex flex-wrap items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
              <span className="flex h-9 min-w-[56px] items-center justify-center rounded-md bg-blue-600 px-2 text-xs font-bold text-white">Ver.{pad2(v.version)}</span>
              <div className="min-w-0 flex-1">
                <div className="truncate text-sm font-semibold text-slate-800" title={versionLabel(name, v)}>{versionLabel(name, v)}</div>
                <div className="text-xs text-slate-500">
                  {v.createdByName ? `Người tạo: ${v.createdByName}` : ""}
                  {v.updatedAt ? `${v.createdByName ? " · " : ""}Sửa lần cuối ${new Date(v.updatedAt).toLocaleString("vi-VN")}` : ""}
                </div>
              </div>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" className={`${btn} border-blue-300 text-blue-700 hover:bg-blue-50`} disabled={busyId === v.id} onClick={() => void open(v, onView)}>
                  <Eye className="h-3.5 w-3.5" /> Xem
                </Button>
                <Button size="sm" variant="outline" className={btn} disabled={busyId === v.id} onClick={() => void open(v, onEdit)}>
                  <Pencil className="h-3.5 w-3.5" /> Sửa
                </Button>
                <Button size="sm" variant="outline" className={`${btn} border-red-200 text-red-600 hover:bg-red-50`} disabled={busyId === v.id} onClick={() => void remove(v)}>
                  <Trash2 className="h-3.5 w-3.5" /> Xóa
                </Button>
              </div>
            </li>
          ))}
        </ul>
        <div className="mt-2 flex items-center gap-1 text-xs text-slate-500">
          <ArrowLeft className="h-3 w-3" /> Mỗi lần bấm Lưu là một phiên bản mới của tháng (Ver.01, 02…); Xem hiện đúng số liệu lúc lưu.
        </div>
      </div>
    </div>
  );
}
