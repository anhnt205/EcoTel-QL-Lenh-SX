import type { ReactNode } from "react";
import DynamicPaper from "./DynamicPaper";
import DynamicFilterBar from "./DynamicFilterBar";
import PivotForm, { usePivotFields } from "./PivotForm";
import { exportDynamic } from "./dynamicExcel";
import { buildPivot, cleanPivot, defaultDynamicDoc, fieldsCache, type PivotLine, type PivotTable } from "./dynamicLogic";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * "Báo cáo động" (2026-12-13): bảng tổng hợp kiểu PivotTable trên kết quả tính sản lượng — chọn trường lọc, trường hàng và cột số
 * (cùng các trường của màn Báo cáo thống kê); thêm tiêu đề, thông tin đầu trang, người ký như các báo cáo khác. Máy chủ gom số.
 */
const SPEC: TableReportSpec<PivotLine, PivotTable> = {
  hideSource: true,
  defaultDoc: defaultDynamicDoc,
  param: (doc) => doc.layout,
  rowsKey: (p) => JSON.stringify(cleanPivot(p)),
  fetchRows: (year, month, _source, p) => conveyorService.dynamicRows(year, month, cleanPivot(p)),
  build: (rows, _hidden, p) => buildPivot(rows, cleanPivot(p)),
  pendingOf: () => 0,
  hiddenCount: () => 0,
  filters: () => null,
  filterBar: (doc, edit, p) => <DynamicFilterBar doc={doc} edit={edit} year={p.year} month={p.month} />,
  extraForm: (doc, edit, _sheet, period) => <PivotForm doc={doc} edit={edit} year={period.year} month={period.month} />,
  Paper: DynamicPaper,
  exportExcel: exportDynamic,
  note: (
    <>
      Báo cáo động: <b>lọc</b> theo trường nào, <b>hàng</b> gom theo trường nào, <b>cột số</b> lấy từ bảng Thống kê sản lượng. Số liệu cộng từ <b>kết quả tính sản lượng</b> của tháng
      (cùng số với màn Báo cáo thống kê).{" "}
    </>
  ),
};

export default function DynamicReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  const fields = usePivotFields();
  if (!fields) return <div className="p-4 text-sm text-gray-500">Đang tải…</div>;
  fieldsCache.value = fields; // nhãn trường / cột số có trước khi dựng bảng
  return <TableReportPage {...props} spec={SPEC} />;
}
