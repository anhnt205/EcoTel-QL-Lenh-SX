import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileSpreadsheet } from "lucide-react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { createCatalogService } from "@/modules/catalog/catalogService";

const service = createCatalogService<{ id?: number; code?: string; name?: string; groupName?: string }>("/report-heads");

/**
 * Biểu đã dựng ở mục Báo cáo cũ (Đầu báo cáo): tìm theo MÃ (id khác nhau giữa các máy chủ) và mở đúng biểu đó —
 * không dựng lại, không đổi gì ở biểu cũ.
 */
export default function LegacyLinks({ codes }: { codes: string[] }) {
  const navigate = useNavigate();
  const heads = useQuery({
    queryKey: ["/report-heads", "workspace"],
    queryFn: () => service.getAll({ page: 0, size: 200, sort: "id,asc" }),
    staleTime: 60_000,
  });
  const list = heads.data?.content ?? [];
  return (
    <div className="bg-slate-50 p-4">
      <p className="mb-3 text-sm text-slate-600">Biểu này đã dựng sẵn ở mục <b>Báo cáo</b> (chọn kỳ, nhập chữ, chọn người ký, lưu phiên bản, xuất Excel ở đó):</p>
      {heads.isLoading && <div className="text-sm text-slate-500">Đang tải…</div>}
      {heads.isError && <div className="text-sm text-red-600">Không tải được danh sách báo cáo (có thể tài khoản chưa có quyền xem Báo cáo).</div>}
      <div className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
        {heads.isSuccess &&
          codes.map((code) => {
            const h = list.find((x) => (x.code ?? "").toUpperCase() === code.toUpperCase());
            return (
              <div key={code} className="flex items-center gap-3 rounded-lg border border-slate-200 bg-white px-3 py-2.5 shadow-sm">
                <FileSpreadsheet className="h-5 w-5 shrink-0 text-emerald-600" />
                <div className="min-w-0 flex-1">
                  <div className="truncate text-sm font-semibold text-slate-800">{h?.name ?? code}</div>
                  <div className="truncate text-xs text-slate-500">{h ? `${h.groupName ? `${h.groupName} · ` : ""}${code}` : `Chưa có biểu mã ${code} trên máy chủ này`}</div>
                </div>
                <Button size="sm" variant="outline" disabled={!h?.id} onClick={() => h?.id && navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`)}>
                  <ExternalLink className="h-4 w-4" /> Mở
                </Button>
              </div>
            );
          })}
      </div>
    </div>
  );
}
