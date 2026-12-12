import type { ReactNode } from "react";
import ListFilter from "./ListFilter";
import PivotPaper from "./PivotPaper";
import { exportPivot } from "./pivotExcel";
import { buildPivotSheet, defaultPivotDoc, type PivotRow, type PivotSheet } from "./pivotLogic";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * Báo cáo "Sản lượng" (2026-12-12): khung chung TableReportPage; bảng PXVT × chỉ tiêu sản lượng + nhiên liệu lấy từ KẾT QUẢ TÍNH SẢN LƯỢNG
 * (cùng số với màn Báo cáo thống kê), không phải số tính nhanh của Vận tải — nên không có ô chọn nguồn Vận tải.
 */
const options = (values: string[], empty: string) => values.map((v) => ({ value: v, label: v || empty }));

const spec: TableReportSpec<PivotRow, PivotSheet> = {
  hideSource: true,
  defaultDoc: defaultPivotDoc,
  fetchRows: (year, month) => conveyorService.pivotRows(year, month),
  build: (rows, hidden) => buildPivotSheet(rows, hidden),
  pendingOf: (s) => s.pending,
  hiddenCount: (s, h) =>
    h.areas.filter((a) => s.options.loadings.includes(a)).length +
    h.floors.filter((a) => s.options.classes.includes(a)).length +
    h.excavators.filter((a) => s.options.excavators.includes(a)).length +
    (h.cargos ?? []).filter((a) => s.options.vehicles.includes(a)).length,
  filters: (s, h, change) => (
    <>
      <ListFilter title="Nơi nhận tải" options={options(s.options.loadings, "(chưa có nơi nhận tải)")} hidden={h.areas} onChange={(areas) => change({ areas })} />
      <ListFilter title="Phân loại (Đất/Than)" options={options(s.options.classes, "(chưa phân loại)")} hidden={h.floors} onChange={(floors) => change({ floors })} />
      <ListFilter title="Máy xúc" options={options(s.options.excavators, "(chưa có máy xúc)")} hidden={h.excavators} onChange={(excavators) => change({ excavators })} />
      <ListFilter title="Chủng loại xe + Hạng xe" options={options(s.options.vehicles, "(chưa có)")} hidden={h.cargos ?? []} onChange={(cargos) => change({ cargos })} />
    </>
  ),
  Paper: PivotPaper,
  exportExcel: exportPivot,
  note: (
    <>
      Số liệu: cộng theo PXVT các chỉ tiêu của <b>kết quả tính sản lượng</b> trong tháng (cùng số với màn Báo cáo thống kê; mỗi chuyến lấy kết quả tính mới nhất, bỏ chuyến nháp). Lọc theo
      nơi nhận tải, đất/than, máy xúc, chủng loại xe ở các ô trên; chưa lọc = lấy tất cả (file mẫu mặc định lọc nơi nhận tải 10.ĐCS.PA). CĐBQ = Tổng Tkm ÷ Tổng KLVC.{" "}
    </>
  ),
};

export default function PivotReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  return <TableReportPage {...props} spec={spec} />;
}
