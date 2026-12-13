import type { ReactNode } from "react";
import ListFilter from "./ListFilter";
import ChiTieuPaper from "./ChiTieuPaper";
import ChiTieuLayoutForm from "./ChiTieuLayoutForm";
import { exportChiTieu } from "./chiTieuExcel";
import { buildChiTieuSheet, defaultChiTieuDoc, mergeLayout, tripDims, type ChiTieuSheet, type TargetRow } from "./chiTieuLogic";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * Báo cáo "Các chỉ tiêu khối lượng thực hiện" (2026-12-12, file Biên bản nghiệm thu CTPX): khung chung TableReportPage; số liệu = kết quả tính sản lượng
 * của tháng, mỗi dòng có quy tắc lấy số riêng (sửa ở khung trái) và có thể lọc chung bằng các ô phía trên.
 */
const opts = (values: string[], empty: string) => values.map((v) => ({ value: v, label: v || empty }));

const makeSpec = (variant: "dynamic" | "simple"): TableReportSpec<TargetRow, ChiTieuSheet> => ({
  hideSource: true,
  defaultDoc: defaultChiTieuDoc,
  param: (doc) => doc.layout ?? doc.rules,
  rowsKey: (p) => tripDims(mergeLayout(p as never, p as never)).join(","),
  fetchRows: (year, month, _source, p) => conveyorService.targetRows(year, month, tripDims(mergeLayout(p as never, p as never))),
  build: (rows, hidden, p) => buildChiTieuSheet(rows, hidden, p, p),
  pendingOf: (s) => s.pending,
  hiddenCount: (s, h) =>
    h.areas.filter((a) => s.options.areas.includes(a)).length +
    (h.cargos ?? []).filter((a) => s.options.cargos.includes(a)).length +
    h.floors.filter((a) => s.options.loadings.includes(a)).length +
    h.excavators.filter((a) => s.options.unloadings.includes(a)).length,
  filters: (s, h, change) => (
    <>
      <ListFilter title="Khu vực xúc" options={opts(s.options.areas, "(chưa có khu vực)")} hidden={h.areas} onChange={(areas) => change({ areas })} />
      <ListFilter title="Chủng loại hàng" options={opts(s.options.cargos, "(chưa có chủng loại)")} hidden={h.cargos ?? []} onChange={(cargos) => change({ cargos })} />
      <ListFilter title="Nơi nhận tải" options={opts(s.options.loadings, "(chưa có nơi nhận tải)")} hidden={h.floors} onChange={(floors) => change({ floors })} />
      <ListFilter title="Nơi dỡ tải" options={opts(s.options.unloadings, "(chưa có nơi dỡ tải)")} hidden={h.excavators} onChange={(excavators) => change({ excavators })} />
    </>
  ),
  extraForm: (doc, edit, sheet) => <ChiTieuLayoutForm doc={doc} edit={edit} sheet={sheet} variant={variant} />,
  Paper: ChiTieuPaper,
  exportExcel: exportChiTieu,
  note:
    variant === "simple" ? (
      <>
        Số liệu: cộng từ <b>kết quả tính sản lượng</b> của tháng (cùng số với màn Báo cáo thống kê); bốc xúc chia theo <b>đơn vị của máy xúc</b>, vận chuyển chia theo <b>PXVT của xe</b>.
        Mẫu bảng cố định theo biểu mẫu; đơn vị gom vào từng cột chọn ở khung bên trái. Cung độ = Tkm ÷ tấn. Đơn vị ngoài các cột được gom vào cột "Khác".{" "}
      </>
    ) : (
      <>
        Báo cáo động: <b>Bước 1</b> dựng khung bảng bằng chữ (cột, dòng, đề mục), <b>Bước 2</b> chọn từng cột / dòng lấy dữ liệu từ danh mục hoặc trường lọc nào của bảng Báo chuyến. Số liệu cộng từ <b>kết quả tính sản lượng</b> của tháng; các ô lọc phía trên áp cho cả bảng.{" "}
      </>
    ),
});

const SPECS = { dynamic: makeSpec("dynamic"), simple: makeSpec("simple") };

export default function ChiTieuReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  return <TableReportPage {...props} spec={props.reportKey === "bao-cao-dong" ? SPECS.dynamic : SPECS.simple} />;
}
