import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Trash2 } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { conveyorService, type VersionMeta } from "./conveyor/conveyorService";
import { VERSIONS_KEY, versionLabel, versionShortLabel } from "./conveyor/versionLabel";

/**
 * Các nhánh con (phiên bản đã lưu Ver.01, 02…) của một báo cáo trong cây bên trái.
 * Bấm nhánh = xem bản đó ở vùng phải; bút = chỉnh sửa; thùng rác = xóa.
 */
export default function ReportVersionNodes({
  reportKey,
  name,
  activeId,
  onView,
  onEdit,
  onDeleted,
}: {
  reportKey: string;
  name: string;
  activeId: number | null;
  onView: (id: number) => void;
  onEdit: (id: number) => void;
  onDeleted: (id: number) => void;
}) {
  const client = useQueryClient();
  const list = useQuery({ queryKey: [VERSIONS_KEY, reportKey], queryFn: () => conveyorService.versions(reportKey), staleTime: 0 });
  const [busyId, setBusyId] = useState<number | null>(null);

  const remove = async (v: VersionMeta) => {
    if (!window.confirm(`Xóa "${versionLabel(name, v)}"? Không khôi phục lại được.`)) return;
    setBusyId(v.id);
    try {
      await conveyorService.deleteVersion(reportKey, v.id);
      toast.success("Đã xóa phiên bản.");
      await client.invalidateQueries({ queryKey: [VERSIONS_KEY, reportKey] });
      onDeleted(v.id);
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      toast.error(status === 403 ? "Bạn chưa có quyền Xóa ở mục Đầu báo cáo." : "Không xóa được, thử lại.");
    } finally {
      setBusyId(null);
    }
  };

  const rows = list.data ?? [];
  return (
    <ul className="relative ml-[22px] border-l border-slate-200 pb-1 pl-2">
      {list.isLoading && <li className="px-2 py-1.5 text-xs text-slate-400">Đang tải…</li>}
      {list.isError && <li className="px-2 py-1.5 text-xs text-red-500">Không tải được các bản đã lưu.</li>}
      {list.isSuccess && rows.length === 0 && <li className="px-2 py-1.5 text-xs text-slate-400">Chưa có bản nào đã lưu.</li>}
      {rows.map((v) => {
        const active = activeId === v.id;
        return (
          <li key={v.id} className="group/ver relative">
            <span className="absolute -left-2 top-1/2 h-px w-2 bg-slate-200" />
            <div className={`flex items-center rounded-md ${active ? "bg-blue-100 text-blue-800" : "text-slate-600 hover:bg-slate-50"}`}>
              <button type="button" disabled={busyId === v.id} onClick={() => onView(v.id)} className="flex min-w-0 flex-1 items-center gap-2 px-2 py-1.5 text-left text-[12.5px]" title={versionLabel(name, v)}>
                <span className={`rounded px-1.5 text-[11px] font-bold ${active ? "bg-blue-600 text-white" : "bg-slate-100 text-slate-600"}`}>Ver.{String(v.version).padStart(2, "0")}</span>
                <span className="truncate">{versionShortLabel(v).replace(/ - Ver\.\d+$/, "")}</span>
              </button>
              <span className="flex shrink-0 gap-0.5 pr-1 opacity-0 transition-opacity group-hover/ver:opacity-100 focus-within:opacity-100">
                <button type="button" disabled={busyId === v.id} onClick={() => onEdit(v.id)} className="rounded p-1 text-slate-500 hover:bg-white hover:text-blue-700" title="Chỉnh sửa">
                  <Pencil className="h-3.5 w-3.5" />
                </button>
                <button type="button" disabled={busyId === v.id} onClick={() => void remove(v)} className="rounded p-1 text-slate-500 hover:bg-white hover:text-red-600" title="Xóa">
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </span>
            </div>
          </li>
        );
      })}
    </ul>
  );
}
