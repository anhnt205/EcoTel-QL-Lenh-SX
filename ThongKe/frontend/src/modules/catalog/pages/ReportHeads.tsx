import { NavLink } from "react-router-dom";
import { ROUTES } from "@/constants/routes";
import { CatalogPage } from "../CatalogPage";
import { reportHeadConfig } from "../configs";

export default function ReportHeads() {
  return (
    <>
      {/* Báo cáo đã có nội dung — mở từ đây khi chạy trong Điều phối (thanh menu ngoài chỉ có mục "Báo cáo") */}
      <div className="flex flex-wrap items-center gap-2 px-4 pt-3 text-sm">
        <span className="text-gray-500">Báo cáo có sẵn:</span>
        <NavLink to={ROUTES.BAO_CAO.BANG_TAI} className="rounded border border-blue-300 bg-blue-50 px-3 py-1 font-medium text-blue-700 hover:bg-blue-100">
          Băng tải – Bản kê
        </NavLink>
      </div>
      <CatalogPage config={reportHeadConfig} />
    </>
  );
}
