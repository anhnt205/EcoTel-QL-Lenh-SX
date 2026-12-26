import { useQuery } from "@tanstack/react-query";
import { ExternalLink, FileSpreadsheet } from "lucide-react";
import { lazy, Suspense, useState } from "react";
import { useNavigate } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { ROUTES } from "@/constants/routes";
import { createCatalogService } from "@/modules/catalog/catalogService";
import { reportKeyOf } from "../reportKey";
import { hasSheetModel } from "../sheet/sheetModels";

const service = createCatalogService<{ id?: number; code?: string; name?: string; groupName?: string }>("/report-heads");

const SheetPage = lazy(() => import("../sheet/SheetReportPage"));
const ConveyorPage = lazy(() => import("../conveyor/ConveyorReportPage"));
const OutBunkerPage = lazy(() => import("../conveyor/OutBunkerReportPage"));
const MatrixPage = lazy(() => import("../conveyor/MatrixReportPage"));
const PivotPage = lazy(() => import("../conveyor/PivotReportPage"));
const TargetPage = lazy(() => import("./NtChiTieuPage"));
const DynamicPage = lazy(() => import("../conveyor/DynamicReportPage"));

type Head = { id?: number; code?: string; name?: string; groupName?: string };

/** Đúng tờ báo cáo của màn Đầu báo cáo (cùng khoá lưu → cùng số liệu, bản đã lưu, người ký). */
function HeadReport({ h }: { h: Head }) {
  const reportKey = reportKeyOf(h);
  if (hasSheetModel(h.code)) return <SheetPage key={reportKey} name={h.name ?? ""} code={h.code ?? ""} reportKey={reportKey} />;
  const Page =
    reportKey === "xuc-ra-bunke" ? OutBunkerPage
    : reportKey === "tk-bang-tai" ? MatrixPage
    : reportKey === "san-luong" ? PivotPage
    : reportKey === "chi-tieu" ? TargetPage
    : reportKey === "bao-cao-dong" || reportKey === "soat-cd" || reportKey === "hs-ngay-mua" || reportKey === "chenh-lech-tdia" || reportKey === "ca-xe-sx" || reportKey === "vuot-may-xuc" ? DynamicPage
    : ConveyorPage;
  return <Page key={reportKey} name={h.name ?? ""} reportKey={reportKey} />;
}

/**
 * Biểu đã dựng ở mục Báo cáo cũ (Đầu báo cáo): tìm theo MÃ (id khác nhau giữa các máy chủ).
 * 2026-12-20 (chủ dự án: "Báo cáo kế toán … nối dữ liệu cho chuẩn"): hiện THẲNG tờ báo cáo đó ở đây (chọn kỳ, số tự động, nhập tay,
 * người ký, lưu, tải Excel — y như ở Đầu báo cáo, cùng số đã lưu), không còn chỉ là thẻ đường dẫn. Nhiều biểu thì chọn ở hàng thẻ.
 */
export default function LegacyLinks({ codes }: { codes: string[] }) {
  const navigate = useNavigate();
  const [pick, setPick] = useState(0);
  const heads = useQuery({
    queryKey: ["/report-heads", "workspace"],
    queryFn: () => service.getAll({ page: 0, size: 200, sort: "id,asc" }),
    staleTime: 60_000,
  });
  const list = heads.data?.content ?? [];
  const found = codes.map((code) => ({ code, h: list.find((x) => (x.code ?? "").toUpperCase() === code.toUpperCase()) }));
  const cur = found[Math.min(pick, found.length - 1)];
  return (
    <div className="bg-slate-50">
      <div className="p-3">
        {heads.isLoading && <div className="text-sm text-slate-500">Đang tải…</div>}
        {heads.isError && <div className="text-sm text-red-600">Không tải được danh sách báo cáo (có thể tài khoản chưa có quyền xem Báo cáo).</div>}
        {heads.isSuccess && (
          <div className="flex flex-wrap gap-2">
            {found.map(({ code, h }, i) => (
              <div
                key={code}
                className={`flex min-w-0 items-center gap-2 rounded-lg border px-3 py-1.5 shadow-sm ${i === pick ? "border-blue-400 bg-blue-50 ring-1 ring-blue-300" : "border-slate-200 bg-white"}`}
              >
                <button type="button" className="flex min-w-0 items-center gap-2 text-left" onClick={() => setPick(i)} disabled={!h?.id}>
                  <FileSpreadsheet className="h-4 w-4 shrink-0 text-emerald-600" />
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-semibold text-slate-800">{h?.name ?? code}</span>
                    <span className="block truncate text-[11px] text-slate-500">{h ? `${h.groupName ? `${h.groupName} · ` : ""}${code}` : `Chưa có biểu mã ${code} trên máy chủ này`}</span>
                  </span>
                </button>
                <Button size="sm" variant="ghost" className="h-7 px-2" title="Mở ở mục Đầu báo cáo (xem cây phiên bản đã lưu)" disabled={!h?.id} onClick={() => h?.id && navigate(`${ROUTES.BAO_CAO.DAU_BAO_CAO}/${h.id}`)}>
                  <ExternalLink className="h-4 w-4" />
                </Button>
              </div>
            ))}
          </div>
        )}
      </div>
      {cur?.h?.id && (
        <Suspense fallback={<div className="p-6 text-sm text-slate-500">Đang tải…</div>}>
          <HeadReport key={cur.code} h={cur.h} />
        </Suspense>
      )}
    </div>
  );
}
