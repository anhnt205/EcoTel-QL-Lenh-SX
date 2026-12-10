import { useQuery } from "@tanstack/react-query";
import { useParams } from "react-router-dom";
import { createCatalogService } from "../catalogService";
import { reportHeadConfig } from "../configs";

const service = createCatalogService<{ id?: number; code?: string; name?: string; note?: string }>(reportHeadConfig.basePath);

/** Trang của MỘT đầu báo cáo — mới có tên; nội dung (cột, công thức) làm theo yêu cầu từng báo cáo. */
export default function ReportHeadView() {
  const { id = "" } = useParams();
  const { data, isLoading, isError } = useQuery({
    queryKey: [reportHeadConfig.basePath, "view", id],
    queryFn: () => service.getById(id),
  });
  return (
    <div className="p-4">
      <div className="text-xs text-gray-500">Báo cáo</div>
      <h1 className="text-lg font-bold uppercase">{isLoading ? "Đang tải…" : isError ? "Không tìm thấy đầu báo cáo" : data?.name}</h1>
      {data?.note && <p className="mt-1 text-sm text-gray-600">{data.note}</p>}
      {data && <p className="mt-4 text-sm text-gray-500">Báo cáo này chưa có nội dung.</p>}
    </div>
  );
}
