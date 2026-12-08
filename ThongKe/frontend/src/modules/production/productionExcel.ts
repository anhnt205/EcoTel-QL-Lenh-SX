import { loadXlsx } from "@/lib/xlsx";
import { ALL_REPORT_COLUMNS, cellValue, formatCell } from "./productionReportColumns";
import type { ProductionReportRow, ProductionReportSummary } from "./productionService";

/**
 * Xuất màn Báo cáo thống kê ra Excel: một dòng tiêu đề, cột theo ĐÚNG thứ tự
 * cột của sheet `tinh toan` (không chia nhóm).
 *
 * Dùng chung định nghĩa cột với bảng hiển thị, nên file và màn hình không
 * bao giờ lệch nhau về thứ tự hay nhãn.
 */
export async function downloadProductionReport(
  summary: ProductionReportSummary,
  rows: ProductionReportRow[],
): Promise<void> {
  const XLSX = await loadXlsx();
  const headerRow = ALL_REPORT_COLUMNS.map((c) => c.label);

  // Ô số xuất ra dạng SỐ THẬT, không phải chuỗi đã định dạng — người nhận
  // file còn phải cộng/lọc trên đó.
  const body = rows.map((r) =>
    ALL_REPORT_COLUMNS.map((c) => {
      const v = cellValue(r, c);
      if (v === null || v === undefined) return "";
      return c.numeric ? Number(v) : String(v);
    }),
  );

  const sheet = XLSX.utils.aoa_to_sheet([headerRow, ...body]);
  sheet["!cols"] = ALL_REPORT_COLUMNS.map((c) => ({
    wch: Math.max(c.label.length + 2, 12),
  }));
  // Đóng băng dòng tiêu đề và hai cột đầu (Ngày, Ca), giống hành vi trên màn hình.
  sheet["!freeze"] = { xSplit: 2, ySplit: 1 };

  const info = XLSX.utils.aoa_to_sheet([
    ["BÁO CÁO THỐNG KÊ SẢN LƯỢNG"],
    [],
    ["Kỳ", summary.periodName],
    ["Từ ngày", summary.fromDate],
    ["Đến ngày", summary.toDate],
    ["Số ngày của kỳ", summary.dayCount],
    ["Số chuyến", summary.rowCount],
    ["Tính lúc", summary.calculatedAt ?? ""],
    [],
    ["Tổng m3", summary.totalM3],
    ["Tổng KLVC (tấn)", summary.totalTon],
    ["Tổng Tkm", summary.totalTkm],
    ["m3 trắc địa", summary.surveyM3],
    ["tấn trắc địa", summary.surveyTon],
    ["tkm trắc địa", summary.surveyTkm],
    [],
    ["Lưu ý:"],
    ["- Số ngày của kỳ được ghi kèm vì kỳ cuối tháng ngắn hơn các kỳ khác;"],
    ["  so sản lượng tuyệt đối giữa các kỳ mà bỏ qua số ngày sẽ gây hiểu nhầm."],
  ]);
  info["!cols"] = [{ wch: 24 }, { wch: 46 }];

  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, info, "ThongTin");
  XLSX.utils.book_append_sheet(wb, sheet, "BaoCaoThongKe");
  XLSX.writeFile(wb, `bao-cao-thong-ke_${summary.fromDate}_${summary.toDate}.xlsx`);
}

/** Xuất các dòng đang xem (đã lọc) của bảng thống kê theo khoảng ngày — không kèm sheet thông tin kỳ. */
export async function downloadProductionRows(rows: ProductionReportRow[], from: string, to: string): Promise<void> {
  const XLSX = await loadXlsx();
  const headerRow = ALL_REPORT_COLUMNS.map((c) => c.label);
  const body = rows.map((r) => [
    ...ALL_REPORT_COLUMNS.map((c) => {
      const v = cellValue(r, c);
      if (v === null || v === undefined) return "";
      return c.numeric ? Number(v) : String(v);
    }),
  ]);
  const sheet = XLSX.utils.aoa_to_sheet([headerRow, ...body]);
  sheet["!cols"] = ALL_REPORT_COLUMNS.map((c) => ({ wch: Math.max(c.label.length + 2, 12) }));
  const wb = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb, sheet, "ThongKeSanLuong");
  // khoảng mặc định "tất cả" (2000..2099) thì đặt tên file gọn
  const allTime = from <= "2000-01-01" && to >= "2099-12-31";
  XLSX.writeFile(wb, allTime ? "thong-ke-san-luong_tat-ca.xlsx" : `thong-ke-san-luong_${from}_${to}.xlsx`);
}

/** Chuỗi hiển thị của một ô — dùng lại logic định dạng của bảng. */
export const cellText = formatCell;
