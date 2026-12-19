/**
 * Thư mục III của "Báo cáo thống kê": biểu báo cáo của Phòng Kế toán (Tổ thống kê) Cao Sơn — theo ảnh biểu giấy chủ dự án gửi 2026-12-19
 * ("Biểu báo cáo của phòng Kế toán"; "dựng báo cáo này và nối dữ liệu vào. Không làm ảnh hưởng những báo cáo đã dựng").
 * Danh sách riêng (không thêm vào 13 biểu Bảng 5). Biểu nào đã có ở mục Báo cáo cũ thì mở đúng biểu đó ("legacy"), không dựng lại.
 * Số liệu sản lượng = kết quả tính sản lượng của chuyến ĐÃ DUYỆT đối chiếu (QĐ-16): chuyến còn chờ duyệt chưa vào các biểu này.
 */
import type { StatReport } from "./statReports";

export const GROUP_III = "III. Biểu báo cáo của Phòng Kế toán (Tổ thống kê)";
const KT = "Phòng Kế toán Cao Sơn — biểu giấy";
const SL = "Kết quả tính sản lượng (chuyến đã duyệt đối chiếu)";
const NO_PLAN = "Kế hoạch (QĐ 8701 / KH tháng) chưa có trong Thống kê nên chưa có cột KH và so sánh %.";

const r = (n: number, x: Omit<StatReport, "code" | "group" | "slug" | "caption" | "cn">): StatReport => ({
  code: `3.${n}`,
  group: GROUP_III,
  slug: `KT-3.${n}`,
  caption: KT,
  cn: "Phòng Kế toán",
  ...x,
});

export const KT_REPORTS: StatReport[] = [
  r(1, {
    name: "Tổng hợp khối lượng máy xúc (Biểu 1A)", route: "Công trường khai thác → P.KTTCTK", freq: "Tháng",
    content: "Khối lượng từng máy xúc theo nội dung công việc và vỉa, số thống kê và số trắc địa",
    forms: [{ kind: "cross", label: "Biểu 1A", spec: "KT-1A" }],
    source: `${SL}: sản phẩm nghiệm thu × nhóm vỉa × máy xúc, cột KL TK (số thống kê) và KL TĐịa (số trắc địa).`,
    missing: "Các dòng chi tiết theo nội dung (Đất CRSX, xúc xe công ty, đất cơi cạp, đất ca làm đường…) chưa có trường riêng — biểu chia theo sản phẩm nghiệm thu.",
  }),
  r(2, {
    name: "Báo cáo nghiệm thu sản lượng máy xúc (Biểu 1B)", route: "Công trường khai thác → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng nghiệm thu từng máy xúc: đất, than; số thống kê và số trắc địa",
    forms: [{ kind: "cross", label: "Biểu 1B", spec: "KT-1B" }],
    source: `${SL}: sản phẩm nghiệm thu × máy xúc, Số TK / Số TĐ.`,
  }),
  r(3, {
    name: "Bảng tổng hợp thống kê than, đất (Mẫu 02A-CTKT-KT, Biểu 2A)", route: "CTKT → Phòng Kế toán (hôm sau)", freq: "Ngày",
    content: "Sản lượng thực hiện trong ngày theo máy xúc: đất đá (m3), than (tấn)",
    forms: [{ kind: "cross", label: "Mẫu 02A", spec: "02A" }],
    source: `${SL} theo máy xúc, đơn vị xúc, ngày / ca (cùng biểu 1.4).`,
  }),
  r(4, {
    name: "Biên bản nghiệm thu khối lượng công trường (B1)", route: "CTKT, CKCĐ → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng nghiệm thu theo máy xúc: tổng đất, đất SX, đất PA, ĐĐLT, đất công nghệ, than, v/c công nghệ",
    forms: [{ kind: "cross", label: "Nghiệm thu theo máy xúc", spec: "KT-B1" }],
    source: `${SL} theo máy xúc; đất PA theo vỉa đuôi .PA, ĐĐLT theo chủng loại hàng.`,
    missing: `${NO_PLAN} Đá NK loại từ nhà sàng, xử lý bùn moong chưa có trường riêng.`,
  }),
  r(5, {
    name: "Báo cáo sản lượng ngày PXVT (Mẫu 03A-PXVT-KT, Biểu 3A)", route: "PXVT → Phòng Kế toán trước 13h00", freq: "Ngày",
    content: "Số chuyến từng xe theo ca và tuyến (chủng loại hàng, vỉa, tầng, máy xúc, nơi đổ, cung độ); tổng đất, tổng than",
    forms: [{ kind: "cross", label: "Mẫu 03A", spec: "KT-03A" }],
    source: `${SL}: ca × số xe × tuyến. Nên chọn một ngày (cả tháng có thể rất nhiều cột tuyến).`,
    missing: "Chiều cao nâng tải theo tuyến chưa đưa lên tiêu đề cột (có ở kết quả tính, xem Báo cáo động).",
  }),
  r(6, {
    name: "Tổng hợp nghiệm thu sản lượng PXVT (Mẫu 04A / 04B, Biểu 4A, 4B)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng từng xe theo sản phẩm (m3 / tấn, Tkm), tổng đất, cung độ bình quân — theo số thống kê và số trắc địa",
    forms: [
      { kind: "cross", label: "4A — số thống kê", spec: "KT-04A" },
      { kind: "cross", label: "4B — số trắc địa", spec: "04B" },
    ],
    source: `${SL} theo chủng loại xe, số xe, sản phẩm nghiệm thu.`,
    missing: "Các cột chi tiết của mẫu (đất thải, đất CN PCMB, bùn, đất ướt, đá sàng) chia theo sản phẩm nghiệm thu; chi tiết theo chủng loại hàng xem biểu 3.8.",
  }),
  r(7, {
    name: "Biên bản nghiệm thu khối lượng vận chuyển PXVT (B3, B5)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Thực hiện theo chủng loại xe: m3, thể trọng, cung độ, TKM đất; tấn, cung độ, TKM than",
    forms: [{ kind: "cross", label: "Nghiệm thu theo chủng loại xe", spec: "KT-NT-PXVT" }],
    source: `${SL} theo PXVT, chủng loại xe.`,
    missing: NO_PLAN,
  }),
  r(8, {
    name: "Bản thanh toán sản lượng than - đất PXVT (B4)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng, cung độ BQ, TKm theo chủng loại hàng × chủng loại xe",
    forms: [{ kind: "cross", label: "Bản thanh toán", spec: "KT-B4" }],
    source: `${SL} theo PXVT: chủng loại hàng × chủng loại xe.`,
  }),
  r(9, {
    name: "Báo cáo sản lượng vận chuyển nội bộ theo PXVT (B18)", route: "Phòng ĐKSX → Phòng Kế toán", freq: "Ngày, tháng",
    content: "Theo ngày: đất SX + SPNT (đổ băng tải / bãi thải / SPNT), đất CN, tổng đất, than SX / CN — m3 / tấn, cung độ, Tkm",
    forms: [{ kind: "cross", label: "Theo ngày", spec: "KT-B18" }],
    source: `${SL} theo PXVT (chọn ở đầu trang), ngày.`,
  }),
  r(10, {
    name: "Tổng hợp đất theo ngày (B20)", route: "Phòng ĐKSX → Phòng Kế toán", freq: "Ngày, tháng",
    content: "Đất SX + ĐĐLT (đổ băng tải / bãi thải / ĐĐLT), đất CN, tổng đất theo ngày; bản có và không có đất PA",
    forms: [
      { kind: "cross", label: "Bao gồm cả đất PA", spec: "KT-B20" },
      { kind: "cross", label: "Không có đất PA", spec: "KT-B20-NOPA" },
    ],
    source: `${SL}, toàn công ty hoặc từng PXVT.`,
  }),
  r(11, {
    name: "Báo cáo các chỉ tiêu khối lượng thực hiện (B19)", route: "P.KTTCTK", freq: "Tháng",
    content: "Bốc xúc theo đơn vị xúc, vận chuyển theo PXVT: than NK, đất đá, Tkm, cung độ",
    forms: [{ kind: "legacy", label: "Biểu đã dựng", codes: ["BBNT-CTPX-CHI-TIEU"] }],
    source: "Biểu đã có ở mục Báo cáo › Biên bản nghiệm thu CTPX (dòng / cột / quy tắc sửa được, lưu phiên bản).",
    missing: "Sản phẩm Dat_TCN (vận chuyển nội bộ) chưa có dòng nhận trong mẫu mặc định — thêm dòng ở biểu nếu cần.",
  }),
  r(12, {
    name: "Biểu băng tải Tân Phú Xuân (B6, Biểu 7, đá xúc ra bunke)", route: "Tân Phú Xuân, Cao Sơn → Phòng Kế toán", freq: "Tháng",
    content: "Khối lượng đất đá băng tải theo vỉa / tầng / máy xúc, đổ bunke theo ngày, đá xúc ra khỏi bunke",
    forms: [{ kind: "legacy", label: "Biểu đã dựng", codes: ["BANG-TAI", "TK-BANG-TAI", "XUC-RA-BUNKE"] }],
    source: "Các biểu băng tải đã có ở mục Báo cáo (số từ kết quả tính sản lượng + nhập tay đá xúc ra bunke).",
  }),
  r(13, {
    name: "Biên bản nghiệm thu nhiên liệu PXVT theo xe (B17)", route: "PXVT → Phòng KT, Vật tư, CV", freq: "Tháng",
    content: "Từng xe: sản lượng đất / than (cung độ, m3 / tấn, Tkm), tổng Tkm, NLĐM theo QĐ 1828 và NLĐM hiện hành",
    forms: [{ kind: "cross", label: "Theo số xe", spec: "KT-B17" }],
    source: `${SL}: ĐMNL xe (QĐ 1828) và NLĐM hiện hành cộng theo chuyến.`,
    missing: "Ca xe, nhiên liệu thực tế sử dụng, NLĐM điều chỉnh của đơn vị và so sánh chưa có theo từng xe (thực hiện nhập ở màn Quyết toán nhiên liệu theo chủng loại xe).",
  }),
  r(14, {
    name: "Báo cáo quyết toán nhiên liệu, dầu nhờn, mỡ máy các PXVT (B16)", route: "Phòng Kế toán → Giám đốc, HĐQT", freq: "Tháng",
    content: "Theo PXVT, loại xe: cung độ, m3, Tkm đất / than, NLĐM hiện hành, thực hiện, so sánh",
    forms: [{ kind: "embed", label: "Quyết toán nhiên liệu", embed: "nhienLieu" }],
    source: "Màn Quyết toán nhiên liệu (cùng biểu 2.4).",
    missing: "Dầu nhờn, dầu lọc, mỡ máy và xe phục vụ PXVT6 (ca xe, km) chưa có số trong Thống kê.",
  }),
  r(15, {
    name: "Báo cáo quyết toán nhiên liệu các công trường (B8, số 8110)", route: "Phòng Kế toán", freq: "Tháng",
    content: "CTKT1-3, Khoan, CKCĐ, STTT, PX sửa chữa: sản lượng, giờ, NLĐM, thực hiện, dầu nhờn, mỡ",
    forms: [{ kind: "legacy", label: "Biểu đã dựng", codes: ["NTNL-TONG-HOP-DNMM"] }],
    source: "Biểu TONG HOP + DNMM ở mục Báo cáo (mẫu bảng tính).",
    missing: "Nhiên liệu thực hiện của máy xúc, máy khoan, máy gạt chưa nhập (bảng Nhiên liệu máy xúc trống); NLĐM máy xúc, dầu nhờn, mỡ chưa có.",
  }),
  r(16, {
    name: "Biên bản nghiệm thu nhiên liệu CT Khoan (B9)", route: "CT Khoan → Phòng Kế toán", freq: "Tháng",
    content: "Máy khoan: mét khoan theo độ cứng f, giờ nổ máy, NLĐM, NLTH, so sánh",
    forms: [
      { kind: "embed", label: "Sản lượng khoan", embed: "khoan" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CT-KHOAN"] },
    ],
    source: "Nhập liệu Công trường Khoan (mét khoan, giờ theo máy, ca) + biểu CT Khoan ở mục Báo cáo.",
    missing: "Nhiên liệu thực hiện, dầu, mỡ theo máy khoan chưa có số.",
  }),
  r(17, {
    name: "Biên bản nghiệm thu nhiên liệu công trường khai thác (B10, B13, B14)", route: "CTKT1, CTKT2, CTKT3 → Phòng Kế toán", freq: "Tháng",
    content: "Máy xúc: khối lượng theo loại đất / than, giờ, NLĐM, NLTH, so sánh, dầu, mỡ",
    forms: [
      { kind: "cross", label: "Sản lượng máy xúc", spec: "KT-B1" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CTR-KT1", "NTNL-CTR-KT2", "NTNL-CT-KT3"] },
    ],
    source: `${SL} theo máy xúc + các biểu CTr KT-1 / Ctr KT2 / CT KT3 ở mục Báo cáo.`,
    missing: "Khối lượng theo độ cứng (M3qđ 9<F<20, 4<F<8), giờ máy, NLĐM / NLTH máy xúc, dầu, mỡ chưa có số.",
  }),
  r(18, {
    name: "Biên bản nghiệm thu nhiên liệu STTT (B12)", route: "CT STTT → Phòng Kế toán", freq: "Tháng",
    content: "Máy xúc phục vụ, máy xúc CN, sàng, nghiền, băng tải, máng ga, máy phát: sản lượng, NLĐM, NLTH",
    forms: [
      { kind: "embed", label: "Sản lượng sàng tuyển tiêu thụ", embed: "sangTuyen" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CTR-STTT"] },
    ],
    source: "Nhập liệu Sàng tuyển tiêu thụ + biểu Ctr STTT ở mục Báo cáo.",
    missing: "Nhiên liệu theo thiết bị STTT chưa có số. Chuyến xúc bằng máy STTT đang chờ duyệt đối chiếu (không có báo cáo Khai thác ghép cặp) nên chưa vào sản lượng.",
  }),
  r(19, {
    name: "Biên bản nghiệm thu CKCĐ: giờ hoạt động, nhiên liệu (B2, B15)", route: "CT CKCĐ → Phòng Kế toán", freq: "Tháng",
    content: "Xe gạt, máy xúc CKCĐ: giờ theo công việc, chỉ tiêu, dầu định mức, tiêu thụ, chênh lệch",
    forms: [
      { kind: "embed", label: "Sản lượng Cơ khí cầu đường", embed: "coKhi" },
      { kind: "cross", label: "Nghiệm thu máy xúc", spec: "KT-B1" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CKCD"] },
    ],
    source: "Nhập liệu Cơ khí cầu đường (giờ theo công việc, dầu định mức) + kết quả tính sản lượng máy xúc (chọn đơn vị CKCĐ) + biểu CKCĐ ở mục Báo cáo.",
    missing: "Dầu nhờn, mỡ chưa có số.",
  }),
];
