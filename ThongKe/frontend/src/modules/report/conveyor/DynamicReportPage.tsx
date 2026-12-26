import type { ReactNode } from "react";
import DynamicPaper from "./DynamicPaper";
import DynamicFilterBar from "./DynamicFilterBar";
import PivotForm, { usePivotFields } from "./PivotForm";
import UnitForm from "./UnitForm";
import { buildUnitView, CA_XE_PIVOT, DIFF_PIVOT, OVER_PIVOT, RAIN_PIVOT, requestPivot } from "./unitViews";
import { exportDynamic } from "./dynamicExcel";
import { cleanPivot, defaultDynamicDoc, fieldsCache, SOAT_CD_PIVOT, type PivotLine, type PivotTable } from "./dynamicLogic";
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
  rowsKey: (p) => JSON.stringify(requestPivot(cleanPivot(p))),
  fetchRows: (year, month, _source, p) => conveyorService.dynamicRows(year, month, requestPivot(cleanPivot(p))),
  build: (rows, _hidden, p) => buildUnitView(rows, cleanPivot(p)),
  pendingOf: () => 0,
  hiddenCount: () => 0,
  filters: () => null,
  filterBar: (doc, edit, p) => <DynamicFilterBar doc={doc} edit={edit} year={p.year} month={p.month} />,
  extraForm: (doc, edit, _sheet, period) => (cleanPivot(doc.layout).view && cleanPivot(doc.layout).view !== "table" ? <UnitForm doc={doc} edit={edit} year={period.year} month={period.month} /> : <PivotForm doc={doc} edit={edit} year={period.year} month={period.month} />),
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

/**
 * Các biểu của nhóm "Biên bản nghiệm thu nhiên liệu Vận tải" dựng trên khung Báo cáo động (2026-12-27): trường chọn sẵn theo biểu (xem unitViews.ts),
 * người dùng vẫn đổi được Đơn vị / Ngày mưa / Số liệu. Đầu trang + người ký theo mẫu giấy của Phòng Kế toán.
 */
const SIGNERS = [
  { org: "K/T KẾ TOÁN TRƯỞNG", title: "PHÓ PHÒNG KT", name: "Phạm Đăng Linh" },
  { org: "KT.GIÁM ĐỐC", title: "PHÓ GIÁM ĐỐC", name: "Nguyễn Ngọc Toàn" },
];
const unitSpec = (layout: typeof RAIN_PIVOT, texts: (year: number, month: number) => Record<string, string>, signers = SIGNERS): TableReportSpec<PivotLine, PivotTable> => ({
  ...SPEC,
  defaultDoc: (year, month) => {
    const d = defaultDynamicDoc(year, month);
    return { ...d, texts: { ...d.texts, leftTop: "TẬP ĐOÀN CÔNG NGHIỆP\nTHAN-KHOÁNG SẢN VIỆT NAM", leftOrg: "CÔNG TY CỔ PHẦN THAN CAO SƠN-TKV", motto: "Độc lập - Tự do - Hạnh phúc", ...texts(year, month) }, signers: signers.map((s) => ({ ...s })), layout };
  },
});
const RAIN_SPEC = unitSpec(RAIN_PIVOT, (year, month) => ({
  title: "BÁO CÁO XÁC NHẬN HỆ SỐ NGÀY MƯA",
  subtitle: `Tháng ${month} năm ${year}`,
  attach: "( Trong tháng có …… ca mưa và ảnh hưởng mưa )",
}));
const DIFF_SPEC = unitSpec(DIFF_PIVOT, (year, month) => ({
  title: "BÁO CÁO CHÊNH LỆCH SẢN LƯỢNG THAN ĐẤT GIỮA SỐ THỐNG KÊ VỚI SỐ NGHIỆM THU",
  subtitle: `CÁC PHÂN XƯỞNG VẬN TẢI - THÁNG ${month} NĂM ${year}`,
}));
const CA_XE_SPEC = unitSpec(CA_XE_PIVOT, (year, month) => ({ title: "BÁO CÁO CA XE SẢN XUẤT", subtitle: `Tháng ${month} năm ${year}` }));

const OVER_SPEC = unitSpec(OVER_PIVOT, (year, month) => ({ title: "BÁO CÁO VƯỢT MÁY XÚC THEO QĐ 966", subtitle: `Tháng ${month} năm ${year}` }));

const SPECS: Record<string, TableReportSpec<PivotLine, PivotTable>> = { "soat-cd": SOAT_SPEC, "hs-ngay-mua": RAIN_SPEC, "chenh-lech-tdia": DIFF_SPEC, "ca-xe-sx": CA_XE_SPEC, "vuot-may-xuc": OVER_SPEC };

export default function DynamicReportPage(props: { name: string; reportKey: string; leading?: ReactNode; command?: ReportCommand | null; onSaved?: () => void; onActiveVersion?: (id: number | null) => void }) {
  const fields = usePivotFields();
  if (!fields) return <div className="p-4 text-sm text-gray-500">Đang tải…</div>;
  fieldsCache.value = fields; // nhãn trường / cột số có trước khi dựng bảng
  return <TableReportPage {...props} spec={SPECS[props.reportKey] ?? SPEC} />;
}
