import type { ReactNode } from "react";
import ListFilter from "./ListFilter";
import MatrixPaper from "./MatrixPaper";
import { exportMatrix } from "./matrixExcel";
import { buildMatrixSheet, defaultMatrixDoc, type MatrixRow, type MatrixSheet } from "./matrixLogic";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * Báo cáo "Tổng hợp số liệu thống kê băng tải" (2026-12-12): khung chung TableReportPage; bảng máy xúc × chủng loại hàng × ngày (m3).
 * Không chọn chủng loại hàng = MỌI loại (mẫu có Nomin., D.UOT, B.chan, DBChan, B.TRON, DBTron, Dthai…); lọc thêm theo SPNT… ở ô Chủng loại hàng.
 */
const spec: TableReportSpec<MatrixRow, MatrixSheet> = {
  cargoAllByDefault: true,
  defaultDoc: defaultMatrixDoc,
  fetchRows: conveyorService.matrixRows,
  build: (rows, hidden) => buildMatrixSheet(rows, hidden),
  pendingOf: (s) => s.pending,
  hiddenCount: (s, h) =>
    h.excavators.filter((a) => s.options.excavators.includes(a)).length +
    (h.cargos ?? []).filter((a) => s.options.cargos.includes(a)).length +
    h.areas.filter((a) => s.options.seams.includes(a)).length +
    h.floors.filter((a) => s.options.floors.includes(a)).length,
  filters: (s, h, change) => (
    <>
      <ListFilter title="Máy xúc" options={s.options.excavators.map((v) => ({ value: v, label: v || "(chưa có máy xúc)" }))} hidden={h.excavators} onChange={(excavators) => change({ excavators })} />
      <ListFilter title="Chủng loại (trong bảng)" options={s.options.cargos.map((v) => ({ value: v, label: v || "(chưa có chủng loại)" }))} hidden={h.cargos ?? []} onChange={(cargos) => change({ cargos })} />
      <ListFilter title="Nhóm vỉa" options={s.options.seams.map((v) => ({ value: v, label: v || "(chưa có nhóm vỉa)" }))} hidden={h.areas} onChange={(areas) => change({ areas })} />
      <ListFilter title="Tầng xúc" options={s.options.floors.map((v) => ({ value: v, label: v === "" ? "(chưa có tầng)" : v }))} hidden={h.floors} onChange={(floors) => change({ floors })} />
    </>
  ),
  Paper: MatrixPaper,
  exportExcel: exportMatrix,
  note: (
    <>
      Số liệu: m³ theo máy xúc × chủng loại hàng × ngày, lấy từ chuyến Vận tải của tháng theo ô chọn ở trên (mặc định <b>mọi chủng loại hàng</b>, nơi nhận tải <b>Băng tải</b>); chỉ hiện những ngày có số liệu. Muốn lấy riêng SPNT… thì chọn ở ô Chủng loại hàng. Gõ ở khung trái, tờ bên phải đổi theo.{" "}
    </>
  ),
};

export default function MatrixReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  return <TableReportPage {...props} spec={spec} />;
}
