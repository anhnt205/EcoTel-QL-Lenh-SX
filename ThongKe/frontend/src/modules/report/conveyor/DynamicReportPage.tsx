import type { ReactNode } from "react";
import DynamicPaper from "./DynamicPaper";
import DynamicFilterBar from "./DynamicFilterBar";
import PivotForm, { usePivotFields } from "./PivotForm";
import { exportDynamic } from "./dynamicExcel";
import { buildPivot, cleanPivot, defaultDynamicDoc, fieldsCache, SOAT_CD_PIVOT, type PivotConfig, type PivotLine, type PivotTable } from "./dynamicLogic";
import { contractByKey } from "../contract/contractReports";
import { conveyorService } from "./conveyorService";
import TableReportPage, { type TableReportSpec } from "./TableReportPage";
import type { ReportCommand } from "./ConveyorReportPage";

/**
 * "Báo cáo động" (2026-12-13): bảng tổng hợp kiểu PivotTable trên kết quả tính sản lượng — chọn trường lọc, trường hàng và cột số
 * (cùng các trường của màn Báo cáo thống kê); thêm tiêu đề, thông tin đầu trang, người ký như các báo cáo khác. Máy chủ gom số.
 */
const SPEC: TableReportSpec<PivotLine, PivotTable> = {
  hideSource: true,
  extraFirst: true,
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
      Chọn <b>bộ lọc</b> ở thanh phía trên, <b>trường chia dòng</b> và <b>cột số</b> ở khung bên trái. Số liệu lấy từ kết quả tính sản lượng của tháng (cùng số với Báo cáo thống kê).
      {" "}
    </>
  ),
};

/** Biểu Soát CĐ: cùng trang Báo cáo động, khác bố cục mặc định (trường gom dòng + bộ lọc sẵn theo file so_t_cd.xlsx) và tiêu đề. */
const SOAT_SPEC: TableReportSpec<PivotLine, PivotTable> = {
  ...SPEC,
  defaultDoc: (year, month) => {
    const d = defaultDynamicDoc(year, month);
    return { ...d, texts: { ...d.texts, title: "SOÁT CUNG ĐỘ", subtitle: `THÁNG ${String(month).padStart(2, "0")} NĂM ${year}` }, layout: SOAT_CD_PIVOT };
  },
};

/** Biểu theo Bảng 5 HĐ 9197 (contractReports.ts): cùng trang Báo cáo động, bố cục + tiêu đề dựng sẵn theo mã. Một spec mỗi mã (ổn định giữa các lần vẽ). */
const presetSpecs = new Map<string, TableReportSpec<PivotLine, PivotTable>>();
function presetSpec(key: string, title: string, layout: PivotConfig): TableReportSpec<PivotLine, PivotTable> {
  let s = presetSpecs.get(key);
  if (!s) {
    s = {
      ...SPEC,
      defaultDoc: (year, month) => {
        const d = defaultDynamicDoc(year, month);
        return { ...d, texts: { ...d.texts, title, subtitle: `THÁNG ${String(month).padStart(2, "0")} NĂM ${year}` }, layout };
      },
    };
    presetSpecs.set(key, s);
  }
  return s;
}

export default function DynamicReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  const fields = usePivotFields();
  if (!fields) return <div className="p-4 text-sm text-gray-500">Đang tải…</div>;
  fieldsCache.value = fields; // nhãn trường / cột số có trước khi dựng bảng
  const contract = contractByKey(props.reportKey);
  const spec = props.reportKey === "soat-cd" ? SOAT_SPEC : contract?.layout ? presetSpec(contract.key, contract.title ?? props.name.toUpperCase(), contract.layout) : SPEC;
  return <TableReportPage {...props} spec={spec} />;
}
