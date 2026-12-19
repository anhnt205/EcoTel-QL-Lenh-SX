/**
 * Mục menu riêng "Báo cáo thống kê" (2026-12-19, chủ dự án qua phiên Lệnh: "Đưa thành một mục riêng báo cáo thống kê nhé. Nhóm mục báo cáo hiện
 * tại lại để không làm mất") — 13 biểu theo Bảng 5 "Danh mục biểu mẫu báo cáo", Phụ lục hợp đồng 9197/HĐ-TCS-KH (Cao Sơn - Vũ Nguyên), Hạng mục 1.
 * Danh sách nằm ở đây (KHÔNG dùng report_heads của mục Báo cáo cũ). Bố cục lấy theo ảnh mẫu biểu giấy của Cao Sơn ("Tham khảo form báo cáo nhé"):
 *  - "cross":    biểu dựng trên kết quả tính sản lượng theo mẫu giấy (crossForm.ts);
 *  - "embed":    bảng đã có sẵn của Thống kê (không làm trùng);
 *  - "template": số liệu không có trong Thống kê (phần Lệnh / Điều phối, hoặc nhập tay) — chỉ khung biểu mẫu, KHÔNG có số.
 */
export type StatEmbed = "khoan" | "sangTuyen" | "coKhi" | "doiChieu" | "nhienLieu";

export type StatForm =
  | { kind: "cross"; label: string; spec: string }
  | { kind: "embed"; label: string; embed: StatEmbed }
  | { kind: "template"; label: string; formCode?: string; title: string; columns: string[]; fixedRows?: string[]; signers: string[] };

export interface StatReport {
  /** STT theo Bảng 5, vd "1.4" */
  code: string;
  name: string;
  group: string;
  /** Đơn vị lập → nơi nhận | Tần suất | Nội dung chính | Chức năng, theo Bảng 5 */
  route: string;
  freq: string;
  content: string;
  cn: string;
  forms: StatForm[];
  /** nguồn số liệu đang dùng */
  source: string;
  /** phần biểu mẫu yêu cầu mà Thống kê CHƯA có số — ghi rõ, không bịa */
  missing?: string;
}

export const GROUP_I = "I. Biểu mẫu báo cáo của Phòng Điều khiển sản xuất (P.ĐKSX)";
export const GROUP_II = "II. Biểu mẫu báo cáo của công trường, phân xưởng";
const DIEU_PHOI = "Số liệu thuộc phần Lệnh sản xuất (Điều phối) — chưa nối sang Thống kê.";
const SIGN = ["Người lập biểu", "Quản đốc"];

export const STAT_REPORTS: StatReport[] = [
  {
    code: "1.1", name: "Báo cáo thiết bị hoạt động đầu ca", group: GROUP_I,
    route: "P.ĐKSX → BLĐ", freq: "Ca", content: "Danh sách thiết bị huy động, thiết bị nghỉ/bảo dưỡng đầu ca theo đơn vị", cn: "CN 6.1",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "BÁO CÁO THIẾT BỊ HOẠT ĐỘNG ĐẦU CA", columns: ["TT", "Đơn vị", "Mã thiết bị", "Chủng loại", "Trạng thái đầu ca (Huy động / Nghỉ / Bảo dưỡng)", "Lý do", "Ghi chú"], signers: ["Trực ca P.ĐKSX"] }],
    source: DIEU_PHOI, missing: "Danh sách thiết bị huy động, nghỉ, bảo dưỡng đầu ca theo đơn vị (từ lệnh / giao ca bên Điều phối).",
  },
  {
    code: "1.2", name: "Lệnh sản xuất và điều phối thiết bị theo ca", group: GROUP_I,
    route: "P.ĐKSX → công trường, phân xưởng, lái xe", freq: "Ca", content: "Số lệnh, đơn vị, thiết bị, tuyến, bãi nhận tải, nhiệm vụ, khối lượng giao", cn: "CN 3.1, 3.2",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "LỆNH SẢN XUẤT VÀ ĐIỀU PHỐI THIẾT BỊ THEO CA", columns: ["TT", "Số lệnh", "Đơn vị", "Thiết bị", "Tuyến", "Bãi nhận tải", "Nhiệm vụ", "Khối lượng giao", "Ghi chú"], signers: ["Trực ca P.ĐKSX"] }],
    source: DIEU_PHOI, missing: "Lệnh sản xuất và phân bổ thiết bị theo ca (từ Điều phối).",
  },
  {
    code: "1.3", name: "Báo cáo đối soát số liệu 03 nguồn và xử lý sai lệch", group: GROUP_I,
    route: "P.KTTK, P.ĐKSX → BLĐ", freq: "Ca, ngày", content: "Chênh lệch % theo chuyến, mức sai lệch (xanh/vàng/đỏ), nguồn chuẩn, nhật ký chỉnh sửa, số liệu đã khóa", cn: "CN 4.1-4.7",
    forms: [{ kind: "embed", label: "Đối chiếu", embed: "doiChieu" }],
    source: "Màn Đối chiếu của Thống kê: chuyến Vận tải ↔ Khai thác, ô lệch tô màu, trạng thái duyệt / khóa.",
    missing: "Nguồn thứ 3 (Lệnh / Điều phối) chưa đưa vào đối chiếu; nhật ký chỉnh sửa xem ở từng chuyến.",
  },
  {
    code: "1.4", name: "Báo cáo sản lượng xúc theo máy xúc, ca, so sánh KH-TH", group: GROUP_I,
    route: "P.KTTK → P.ĐKSX, BLĐ", freq: "Ngày, tháng", content: "Sản lượng xúc theo từng máy xúc, ca; so sánh KH-TH; biểu đồ", cn: "CN 6.2",
    forms: [
      { kind: "cross", label: "Mẫu 02A-CTKT (công trường khai thác)", spec: "02A" },
      { kind: "embed", label: "Mẫu 07B-CKCĐ (Cơ khí cầu đường)", embed: "coKhi" },
    ],
    source: "02A: kết quả tính sản lượng (chuyến đã báo) theo máy xúc, đơn vị xúc, ngày / ca. 07B: bảng Sản lượng Cơ khí cầu đường.",
    missing: "Kế hoạch (KH) theo máy xúc chưa có trong Thống kê nên chưa có so sánh KH-TH, chưa có biểu đồ. Mẫu 1A / 1B (nghiệm thu máy xúc tháng của CTKT) xem ở mục Báo cáo › CTr KT-1 / Ctr KT2 / CT KT3.",
  },
  {
    code: "1.5", name: "Báo cáo sản lượng khoan", group: GROUP_I,
    route: "P.KTTK → P.ĐKSX", freq: "Ngày, tháng", content: "Mét khoan, thời gian khoan, hiệu suất theo máy khoan, ca", cn: "CN 6.3",
    forms: [{ kind: "embed", label: "Sản lượng khoan", embed: "khoan" }],
    source: "Bảng Sản lượng của Công trường Khoan (số liệu nhập liệu khoan theo máy, ca).",
  },
  {
    code: "1.6", name: "Báo cáo sản lượng than sàng tuyển và tiêu thụ", group: GROUP_I,
    route: "P.KTTK → P.ĐKSX, BLĐ", freq: "Ngày, tháng", content: "Sản lượng than qua sàng tuyển, sản lượng tiêu thụ theo kỳ", cn: "CN 6.4",
    forms: [{ kind: "embed", label: "Sản lượng sàng tuyển tiêu thụ", embed: "sangTuyen" }],
    source: "Bảng Sản lượng Sàng tuyển tiêu thụ (số liệu nhập liệu sàng tuyển).",
  },
  {
    code: "1.7", name: "Báo cáo thống kê sản xuất tổng hợp", group: GROUP_I,
    route: "P.KTTK → BLĐ", freq: "Ngày, ca, tháng, quý, năm", content: "Tổng hợp sản lượng, giờ hoạt động, hiệu suất thiết bị theo mẫu biểu; xuất Excel/PDF", cn: "CN 6.6, 6.7",
    forms: [{ kind: "cross", label: "Mẫu 04B-PXVT (nghiệm thu theo số trắc địa)", spec: "04B" }],
    source: "Kết quả tính sản lượng, cột theo số trắc địa (TĐ.m3, TĐ.tấn, TĐ.Tkm) theo từng xe, sản phẩm nghiệm thu; xuất Excel.",
    missing: "Giờ hoạt động, hiệu suất thiết bị lấy từ Điều phối — chưa nối.",
  },
  {
    code: "1.8", name: "Báo cáo sự cố, dừng máy", group: GROUP_I,
    route: "P.ĐKSX → BLĐ, P.CĐ-VT", freq: "Ngày, tháng", content: "Số lần sự cố, tổng thời gian dừng máy, tần suất lỗi theo thiết bị", cn: "CN 5.1-5.3",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "BÁO CÁO SỰ CỐ, DỪNG MÁY", columns: ["TT", "Thiết bị", "Đơn vị", "Số lần sự cố", "Tổng thời gian dừng máy (giờ)", "Loại lỗi thường gặp", "Tần suất lỗi"], signers: ["Người lập biểu", "Trưởng phòng ĐKSX"] }],
    source: DIEU_PHOI, missing: "Nhật ký sự cố / dừng máy (từ Điều phối).",
  },
  {
    code: "2.1", name: "Phiếu giao ca, nhận lệnh", group: GROUP_II,
    route: "Quản đốc, lái xe → P.ĐKSX", freq: "Ca", content: "Lệnh nhận, người nhận, thời điểm nhận, tình trạng thiết bị nhận ca, ghi chú", cn: "CN 3.4",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "PHIẾU GIAO CA, NHẬN LỆNH", columns: ["TT", "Lệnh nhận", "Người nhận", "Thời điểm nhận", "Thiết bị", "Tình trạng thiết bị nhận ca", "Ghi chú"], signers: ["Người giao ca", "Người nhận ca"] }],
    source: DIEU_PHOI, missing: "Phiếu giao ca, nhận lệnh (từ Điều phối).",
  },
  {
    code: "2.2", name: "Báo cáo chuyến, sản lượng của đơn vị", group: GROUP_II,
    route: "Quản đốc → P.ĐKSX, P.KTTK", freq: "Ca, ngày", content: "Số chuyến, khối lượng/dung tích, mét khoan, nhiên liệu đã cấp theo thiết bị", cn: "CN 3.5, 3.6, 6.5",
    forms: [
      { kind: "cross", label: "Mẫu 5a — sản lượng đất", spec: "5A" },
      { kind: "cross", label: "Mẫu 6a — sản lượng than", spec: "6A" },
      {
        kind: "template", label: "Mẫu 06B-PXVT (xe phục vụ)", formCode: "Mẫu 06B-PXVT-KT", title: "BÁO CÁO SẢN LƯỢNG THÁNG",
        columns: ["TT", "Loại xe hoạt động", "Ca xe thực hiện", "Km phục vụ", "Km khác", "Km nước (tưới đường, cấp nước khoan, cấp nước ăn…)", "Giờ bơm", "Km cứu thương", "Km kéo", "Giờ cẩu", "Giờ xe Merlo", "Ghi chú"],
        fixedRows: ["Xe phục vụ", "Xe Hyundai nước ăn (mới)", "Xe Kamaz nước khoan", "Xe Hyundai tưới đường", "Xe CAT + HD (cũ)", "Xe CAT 03 (mới)", "Xe cẩu", "Xe Merlo", "Xe kéo"],
        signers: ["Phòng ĐKSX", "Phòng Kế toán", "Phòng CV", "Quản đốc", "Người lập biểu"],
      },
    ],
    source: "5a / 6a: kết quả tính sản lượng (số thống kê) theo PXVT, sản phẩm nghiệm thu, máy xúc, chủng loại xe.",
    missing: "Mẫu 06B (ca xe, km, giờ bơm / cẩu / Merlo của xe phục vụ PXVT6) chưa có số trong Thống kê. Mét khoan xem ở biểu 1.5, nhiên liệu đã cấp xem ở biểu 2.4.",
  },
  {
    code: "2.3", name: "Báo cáo giờ hoạt động của thiết bị", group: GROUP_II,
    route: "Quản đốc → P.ĐKSX", freq: "Ca, ngày, tháng", content: "Giờ đầu-cuối ca, giờ hoạt động, giờ lũy kế", cn: "CN 3.8",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "BÁO CÁO GIỜ HOẠT ĐỘNG CỦA THIẾT BỊ", columns: ["TT", "Thiết bị", "Đơn vị", "Ca", "Giờ đầu ca", "Giờ cuối ca", "Giờ hoạt động", "Giờ lũy kế"], signers: SIGN }],
    source: DIEU_PHOI, missing: "Giờ đầu - cuối ca, giờ hoạt động theo ca (từ báo cáo ca bên Điều phối).",
  },
  {
    code: "2.4", name: "Báo cáo tiêu hao nhiên liệu so với định mức", group: GROUP_II,
    route: "Quản đốc → P.ĐKSX", freq: "Ngày, tháng", content: "Nhiên liệu thực tế, định mức, chênh lệch, cảnh báo vượt định mức", cn: "CN 2.2, 2.4",
    forms: [{ kind: "embed", label: "Quyết toán nhiên liệu", embed: "nhienLieu" }],
    source: "Báo cáo Quyết toán nhiên liệu: nhiên liệu thực hiện, NLĐM, so sánh (+/-), % so với định mức theo đơn vị, chủng loại xe.",
    missing: "Cột Thực hiện nhập tay ở màn Quyết toán.",
  },
  {
    code: "2.5", name: "Báo cáo sự cố, hỏng hóc", group: GROUP_II,
    route: "Lái xe, quản đốc → P.ĐKSX", freq: "Khi phát sinh", content: "Thiết bị, thời điểm, loại sự cố, nguyên nhân, biện pháp khắc phục", cn: "CN 5.1, 5.2",
    forms: [{ kind: "template", label: "Biểu mẫu", title: "BÁO CÁO SỰ CỐ, HỎNG HÓC", columns: ["TT", "Thiết bị", "Thời điểm", "Loại sự cố", "Nguyên nhân", "Biện pháp khắc phục", "Người báo"], signers: ["Người báo", "Quản đốc"] }],
    source: DIEU_PHOI, missing: "Báo sự cố, hỏng hóc (từ Điều phối).",
  },
];

/** Khoá trong URL: /bao-cao/bao-cao-thong-ke/HD9197-1.4 */
export const slugOf = (r: StatReport) => `HD9197-${r.code}`;
export const statBySlug = (slug: string | undefined): StatReport | undefined =>
  STAT_REPORTS.find((r) => slugOf(r).toUpperCase() === (slug ?? "").trim().toUpperCase());
/** Có ít nhất một biểu có số liệu thật */
export const hasData = (r: StatReport) => r.forms.some((f) => f.kind !== "template");
