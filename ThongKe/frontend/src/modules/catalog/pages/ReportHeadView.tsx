import { useQuery } from "@tanstack/react-query";
import { lazy, Suspense } from "react";
import { Link, useParams } from "react-router-dom";
import { ROUTES } from "@/constants/routes";
import { createCatalogService } from "../catalogService";
import { reportHeadConfig } from "../configs";

const service = createCatalogService<{ id?: number; code?: string; name?: string; note?: string }>(reportHeadConfig.basePath);

/** Mọi báo cáo mở cùng một kiểu: nhập bên trái, xem trước bên phải. Dòng mã BANG-TAI (tạo sẵn ở V28) có thêm bảng số liệu. */
const ReportPage = lazy(() => import("@/modules/report/conveyor/ConveyorReportPage"));

export default function ReportHeadView() {
  const { id = "" } = useParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: [reportHeadConfig.basePath, "view", id],
    queryFn: () => service.getById(id),
  });
  if (data) {
    const reportKey = (data.code ?? "").trim().toUpperCase() === "BANG-TAI" ? "bang-tai" : `head-${id}`;
    return (
      <Suspense fallback={<div className="p-4 text-sm text-gray-500">Đang tải…</div>}>
        <ReportPage key={reportKey} name={data.name ?? ""} reportKey={reportKey} />
      </Suspense>
    );
  }
  return (
    <div className="p-4">
      <Link to={ROUTES.BAO_CAO.DAU_BAO_CAO} className="text-xs text-blue-700 hover:underline">← Danh sách báo cáo</Link>
      <h1 className="text-lg font-bold uppercase">{isLoading ? "Đang tải…" : isError ? "Không tìm thấy báo cáo" : ""}</h1>
    </div>
  );
}
