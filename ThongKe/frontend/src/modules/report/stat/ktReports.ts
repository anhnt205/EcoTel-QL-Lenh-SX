/**
 * Biểu báo cáo gửi Phòng Kế toán (Tổ thống kê) Cao Sơn — theo ảnh biểu giấy chủ dự án gửi 2026-12-19 và Văn bản yêu cầu của Phòng Kế toán
 * TCTK ngày 20/11/2026 ("Hoàn thiện đầy đủ các hạng mục báo cáo thống kê trên phần mềm quản lý"), chia đúng hai phần của văn bản đó:
 *  - III: mẫu báo cáo của các công trường, phân xưởng gửi Phòng Kế toán (Biểu 1A … Biểu 9);
 *  - IV:  mẫu báo cáo tổng hợp của Phòng Kế toán (Biểu số 1 … số 20).
 * Danh sách riêng (không thêm vào 13 biểu Bảng 5). Biểu nào đã có ở mục Báo cáo cũ thì mở đúng biểu đó ("legacy"), không dựng lại.
 * Số liệu sản lượng = kết quả tính sản lượng của chuyến ĐÃ DUYỆT đối chiếu (QĐ-16): chuyến còn chờ duyệt chưa vào các biểu này.
 */
import type { StatReport } from "./statReports";
import { TEMPLATE_06B } from "./statTemplates";

export const GROUP_III = "III. Biểu báo cáo của công trường, phân xưởng gửi Phòng Kế toán (Biểu 1A – 9)";
export const GROUP_IV = "IV. Biểu tổng hợp của Phòng Kế toán – Tổ thống kê (Biểu số 1 – 20)";
const KT = "Phòng Kế toán Cao Sơn — biểu giấy";
const SL = "Kết quả tính sản lượng (chuyến đã duyệt đối chiếu)";
const NO_PLAN = "Kế hoạch (QĐ 8701 / KH tháng) chưa có trong Thống kê nên chưa có cột KH và so sánh %.";

type Def = Omit<StatReport, "code" | "group" | "slug" | "caption" | "cn">;
const mk = (group: string, prefix: string, cn: string) => (n: number, slug: string, x: Def): StatReport => ({
  code: `${prefix}.${n}`,
  group,
  slug: `KT-${slug}`,
  caption: KT,
  cn,
  ...x,
});
const r3 = mk(GROUP_III, "3", "Công trường, phân xưởng → Phòng Kế toán");
const r4 = mk(GROUP_IV, "4", "Phòng Kế toán (Tổ thống kê)");

export const KT_REPORTS: StatReport[] = [
  // ---------- III. Công trường, phân xưởng (Biểu 1A – 9) ----------
  r3(1, "1A", {
    name: "Biểu 1A — Tổng hợp khối lượng máy xúc", route: "Công trường khai thác → P.KTTCTK", freq: "Tháng",
    content: "Khối lượng từng máy xúc theo nội dung công việc và vỉa, số thống kê và số trắc địa",
    forms: [{ kind: "cross", label: "Biểu 1A", spec: "KT-1A" }],
    source: `${SL}: sản phẩm nghiệm thu × nhóm vỉa × máy xúc, cột KL TK (số thống kê) và KL TĐịa (số trắc địa).`,
    missing: "Các dòng chi tiết theo nội dung (Đất CRSX, xúc xe công ty, đất cơi cạp, đất ca làm đường…) chưa có trường riêng — biểu chia theo sản phẩm nghiệm thu.",
  }),
  r3(2, "1B", {
    name: "Biểu 1B — Báo cáo nghiệm thu sản lượng máy xúc", route: "Công trường khai thác → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng nghiệm thu từng máy xúc: đất, than; số thống kê và số trắc địa",
    forms: [{ kind: "cross", label: "Biểu 1B", spec: "KT-1B" }],
    source: `${SL}: sản phẩm nghiệm thu × máy xúc, Số TK / Số TĐ.`,
  }),
  r3(3, "2A", {
    name: "Biểu 2A — Bảng tổng hợp thống kê than, đất (Mẫu 02A-CTKT-KT)", route: "CTKT → Phòng Kế toán (hôm sau)", freq: "Ngày",
    content: "Sản lượng thực hiện trong ngày theo máy xúc: đất đá (m3), than (tấn)",
    forms: [{ kind: "cross", label: "Mẫu 02A", spec: "02A" }],
    source: `${SL} theo máy xúc, đơn vị xúc, ngày / ca (cùng biểu 1.4).`,
  }),
  r3(4, "3A", {
    name: "Biểu 3A — Báo cáo sản lượng ngày PXVT (Mẫu 03A-PXVT-KT)", route: "PXVT → Phòng Kế toán trước 13h00", freq: "Ngày",
    content: "Số chuyến từng xe theo ca và tuyến (chủng loại hàng, vỉa, tầng, máy xúc, nơi đổ, cung độ); tổng đất, tổng than",
    forms: [{ kind: "cross", label: "Mẫu 03A", spec: "KT-03A" }],
    source: `${SL}: ca × số xe × tuyến (chủng loại hàng, vỉa, tầng, chiều cao nâng tải, máy xúc, nơi đổ, cung độ). Xem từng ngày (mặc định ngày gần nhất có số liệu) — cả tháng ra hàng nghìn cột tuyến. Cuối biểu: Cộng cả ngày — chuyến, M3 đất / tấn than, Tkm từng tuyến.`,
  }),
  r3(5, "4A", {
    name: "Biểu 4A, 4B — Tổng hợp nghiệm thu sản lượng PXVT (Mẫu 04A / 04B)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng từng xe theo sản phẩm và theo chủng loại hàng (m3 / tấn, Tkm), tổng đất, tổng Tkm, cung độ BQ — số thống kê và số trắc địa",
    forms: [
      { kind: "cross", label: "Mẫu 04A — số thống kê", spec: "KT-04A" },
      { kind: "cross", label: "Mẫu 04B — số trắc địa", spec: "04B" },
      { kind: "cross", label: "Chi tiết theo từng chủng loại hàng", spec: "KT-04A-CT" },
    ],
    source: `${SL} theo chủng loại xe, số xe; cột ĐẤT ĐÁ theo nhóm chủng loại hàng của mẫu (Đất sản xuất, Đất thải, Đất CN PCMB, Đất công nghệ, Bùn sản xuất, Đất ướt, Đá sàng, Tổng đất), Than công nghệ, Than NK sản xuất.`,
    missing: "Danh mục Chủng loại hàng chưa gán TTL CLH nên nhóm cột suy theo sản phẩm nghiệm thu + tên chủng loại hàng + nhóm vỉa (xem chú thích dưới biểu). Trang ký của các tổ xe in kèm ở dòng người ký.",
  }),
  r3(6, "5A", {
    name: "Biểu 5A — Báo cáo sản lượng đất, số thống kê (Mẫu 5a)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Theo máy xúc: số chuyến, m3, Tkm từng chủng loại xe và tổng PXVT; nhóm theo chủng loại hàng / sản phẩm",
    forms: [
      { kind: "cross", label: "Mẫu 5a", spec: "5A" },
      { kind: "cross", label: "Theo từng chủng loại hàng", spec: "KT-5A-CT" },
    ],
    source: `${SL}, chỉ Đất, theo PXVT (chọn ở đầu trang): A. Vận chuyển đất (SPNT từ vỉa, Đất CBSX, Đất CN, Đất PCMB), B. Vận chuyển đá xít × máy xúc; cột = loại xe theo hạng, xe Roda riêng (cùng mẫu 5a ở biểu 2.2).`,
  }),
  r3(7, "6A", {
    name: "Biểu 6A, 6B — Báo cáo sản lượng than (Mẫu 6a) và xe phục vụ (Mẫu 06B)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "6A: theo máy xúc, số chuyến, tấn, Tkm từng chủng loại xe. 6B: ca xe, km, giờ bơm / cẩu / Merlo của xe phục vụ PXVT6",
    forms: [
      { kind: "cross", label: "Mẫu 6a", spec: "6A" },
      { kind: "cross", label: "6A — theo từng chủng loại hàng", spec: "KT-6A-CT" },
      TEMPLATE_06B,
    ],
    source: `${SL}, chỉ Than, theo PXVT: I. Than nguyên khai sản xuất, II. Than công nghệ × máy xúc; cột = loại xe theo hạng, xe Roda riêng.`,
    missing: "Mẫu 06B (ca xe, km phục vụ, km nước, giờ bơm, km cứu thương, km kéo, giờ cẩu, giờ Merlo của xe phục vụ PXVT6) chưa có nơi nhập trong Thống kê — chỉ có khung biểu.",
  }),
  r3(8, "7B", {
    name: "Biểu 7B — Tổng hợp khối lượng xúc đất CKCĐ (Mẫu 07B-CKCĐ-KT)", route: "CT Cơ khí cầu đường → Phòng Kế toán", freq: "Tháng",
    content: "Theo ngày: từng máy xúc số chuyến, m3 đất, tấn than; tổng; số trắc địa",
    forms: [
      { kind: "cross", label: "Mẫu 07B", spec: "KT-7B" },
      { kind: "embed", label: "Sản lượng Cơ khí cầu đường (nhập liệu)", embed: "coKhi" },
    ],
    source: `${SL} theo ngày × máy xúc (chọn đơn vị xúc CKCĐ ở đầu trang) + bảng nhập liệu Cơ khí cầu đường.`,
    missing: "Số giờ xúc tương (cột ghi chú) chưa có trường riêng.",
  }),
  r3(9, "8", {
    name: "Biểu 8 — Thẻ kho than (Mẫu 25A-STTT-KT)", route: "CT STTT, thủ kho → Phòng Kế toán", freq: "Khi phát sinh, tháng",
    content: "Từng chủng loại than theo kho: ngày nhập / xuất, số hiệu chứng từ, diễn giải, số lượng nhập, xuất, tồn",
    forms: [{ kind: "embed", label: "Thẻ kho than", embed: "theKho" }],
    source: "Nhập liệu Thẻ kho than của Thống kê (cùng màn Nhập liệu › Thẻ kho, có tải Excel theo mẫu).",
  }),
  r3(10, "9", {
    name: "Biểu 9 — Báo cáo sản lượng đất làm đường, số thống kê", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Đất làm đường theo chủng loại hàng, máy xúc: cung độ BQ, m3, Tkm từng chủng loại xe, tổng",
    forms: [{ kind: "cross", label: "Biểu 9", spec: "KT-9" }],
    source: `${SL}: các chủng loại hàng có chữ "làm đường" (đất nổ mìn / đất thải / đất đá trôi công nghệ (làm đường)…).`,
    missing: "Mẫu giấy chia Cạp công nghệ / Cạp đường và khu vực xúc — Thống kê chưa có trường riêng, biểu chia theo chủng loại hàng làm đường.",
  }),

  // ---------- IV. Tổng hợp của Phòng Kế toán (Biểu số 1 – 20) ----------
  // 2026-12-25 (chủ dự án: "B1 với B3 gộp vào là BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN CTPX"): B1 (công trường) và B3 (các đơn vị vận tải) một báo cáo, hai tab
  r4(1, "B1", {
    name: "Biên bản nghiệm thu khối lượng thực hiện CTPX (B1, B3)", route: "CTKT, CKCĐ, PXVT → P.KTTCTK", freq: "Tháng",
    content: "B1 (công trường): theo máy xúc — kế hoạch QĐ 8701; sản lượng nghiệm thu đất SX (trong đó bùn moong), đất công nghệ (PCMB / CN), đất PA sụt lún, đá NK loại từ nhà sàng, đá loại từ ĐĐLT, than SX, v/c công nghệ. B3 (các đơn vị vận tải): chỉ tiêu sản lượng và khối lượng vận chuyển theo chủng loại thiết bị",
    forms: [
      { kind: "ntDoc", label: "3 đơn vị CTKT (B1)", specA: "KT-B1", fileCode: "KT-B1" },
      { kind: "ntDoc", label: "Các đơn vị vận tải (B3)", specA: "KT-B3A", specB: "KT-B3B", headA: "A. Chỉ tiêu sản lượng:", headB: "B. Khối lượng vận chuyển theo chủng loại thiết bị", fileCode: "KT-B3" },
      { kind: "ntManual", label: "STTT", template: "sttt" },
      { kind: "ntManual", label: "CKCĐ", template: "ckcd" },
    ],
    source: `${SL} theo máy xúc; đất PA theo vỉa đuôi .PA / nhóm vỉa PA sụt lún, bùn moong theo nhóm vỉa xử lý bùn moong, PCMB theo nhóm vỉa / chủng loại hàng, đá loại theo sản phẩm Dat_TCN.` + " B3: theo PXVT — A. vận chuyển đất đá (đất CBSX, đất công nghệ, CN PCMB, PA sụt lún, đá NK loại từ nhà sàng), than + chuyển tải CN, đá loại + xúc dọn; B. theo chủng loại xe (loại A/B/C).",
    missing: `${NO_PLAN} Cột kế hoạch để trống đúng mẫu.`,
  }),
  r4(2, "B2", {
    name: "Biên bản nghiệm thu CKCĐ: giờ hoạt động, nhiên liệu (B2, B15)", route: "CT CKCĐ → Phòng Kế toán", freq: "Tháng",
    content: "Xe gạt, máy xúc CKCĐ: giờ theo công việc, chỉ tiêu, dầu định mức, tiêu thụ, chênh lệch",
    forms: [
      { kind: "embed", label: "1. Giờ hoạt động xe gạt, máy xúc", embed: "coKhi" },
      { kind: "cross", label: "2. Các chỉ tiêu thực hiện", spec: "KT-B2-CT", unit: "CKCĐ" },
      { kind: "cross", label: "3. Sản lượng nghiệm thu theo máy xúc", spec: "KT-B2-MX", unit: "CKCĐ" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CKCD"] },
    ],
    source: "Nhập liệu Cơ khí cầu đường (giờ theo công việc, dầu định mức) + kết quả tính sản lượng máy xúc (chọn đơn vị CKCĐ) + biểu Cơ khí cầu đường ở mục Báo cáo › Biên bản nghiệm thu nhiên liệu Khai thác.",
    missing: "Dầu nhờn, mỡ chưa có số.",
  }),
  r4(4, "B4", {
    name: "Bản thanh toán sản lượng than - đất PXVT (B4)", route: "PXVT → P.KTTCTK", freq: "Tháng",
    content: "Sản lượng, cung độ BQ, TKm theo chủng loại hàng × chủng loại xe",
    forms: [{ kind: "cross", label: "Bản thanh toán", spec: "KT-B4" }],
    source: `${SL} theo PXVT: chủng loại hàng × chủng loại xe.`,
  }),
  r4(6, "B8", {
    name: "Báo cáo quyết toán nhiên liệu các công trường (B8, số 8110)", route: "Phòng Kế toán", freq: "Tháng",
    content: "CTKT1-3, Khoan, CKCĐ, STTT, PX sửa chữa: sản lượng, giờ, NLĐM, thực hiện, dầu nhờn, mỡ",
    forms: [{ kind: "legacy", label: "Biểu đã dựng", codes: ["NTNL-TONG-HOP-DNMM"] }],
    source: "Biểu Báo cáo quyết toán nhiên liệu Khai thác ở mục Báo cáo › Biên bản nghiệm thu nhiên liệu Khai thác (mẫu bảng tính).",
    missing: "Nhiên liệu thực hiện của máy xúc, máy khoan, máy gạt chưa nhập (bảng Nhiên liệu máy xúc trống); NLĐM máy xúc, dầu nhờn, mỡ chưa có.",
  }),
  r4(7, "B9", {
    name: "Biên bản nghiệm thu nhiên liệu CT Khoan (B9)", route: "CT Khoan → Phòng Kế toán", freq: "Tháng",
    content: "Máy khoan: mét khoan theo độ cứng f, giờ nổ máy, NLĐM, NLTH, so sánh",
    forms: [
      { kind: "embed", label: "Sản lượng khoan", embed: "khoan" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CT-KHOAN"] },
    ],
    source: "Nhập liệu Công trường Khoan (mét khoan, giờ theo máy, ca) + biểu Công trường Khoan ở mục Báo cáo › Biên bản nghiệm thu nhiên liệu Khai thác.",
    missing: "Nhiên liệu thực hiện, dầu, mỡ theo máy khoan chưa có số.",
  }),
  r4(8, "B10", {
    name: "Biên bản nghiệm thu nhiên liệu công trường khai thác (B10, B13, B14)", route: "CTKT1, CTKT2, CTKT3 → Phòng Kế toán", freq: "Tháng",
    content: "Máy xúc: khối lượng theo loại đất / than, giờ, NLĐM, NLTH, so sánh, dầu, mỡ",
    forms: [
      { kind: "cross", label: "Sản lượng máy xúc", spec: "KT-B1" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CTR-KT1", "NTNL-CTR-KT2", "NTNL-CT-KT3"] },
    ],
    source: `${SL} theo máy xúc + các biểu Công trường khai thác 1 / 2 / 3 ở mục Báo cáo › Biên bản nghiệm thu nhiên liệu Khai thác.`,
    missing: "Khối lượng theo độ cứng (M3qđ 9<F<20, 4<F<8), giờ máy, NLĐM / NLTH máy xúc, dầu, mỡ chưa có số.",
  }),
  r4(9, "B12", {
    name: "Biên bản nghiệm thu nhiên liệu STTT (B12)", route: "CT STTT → Phòng Kế toán", freq: "Tháng",
    content: "Máy xúc phục vụ, máy xúc CN, sàng, nghiền, băng tải, máng ga, máy phát: sản lượng, NLĐM, NLTH",
    forms: [
      { kind: "embed", label: "Sản lượng sàng tuyển tiêu thụ", embed: "sangTuyen" },
      { kind: "legacy", label: "Biểu nghiệm thu nhiên liệu", codes: ["NTNL-CTR-STTT"] },
    ],
    source: "Nhập liệu Sàng tuyển tiêu thụ + biểu Công trường STTT ở mục Báo cáo › Biên bản nghiệm thu nhiên liệu Khai thác.",
    missing: "Nhiên liệu theo thiết bị STTT chưa có số. Chuyến xúc bằng máy STTT đang chờ duyệt đối chiếu (không có báo cáo Khai thác ghép cặp) nên chưa vào sản lượng.",
  }),
  r4(10, "B16", {
    name: "Báo cáo quyết toán nhiên liệu, dầu nhờn, mỡ máy các PXVT (B16)", route: "Phòng Kế toán → Giám đốc, HĐQT", freq: "Tháng",
    content: "Theo PXVT, loại xe: cung độ, m3, Tkm đất / than, NLĐM hiện hành, thực hiện, so sánh",
    forms: [{ kind: "embed", label: "Quyết toán nhiên liệu", embed: "nhienLieu" }],
    source: "Màn Quyết toán nhiên liệu (cùng biểu 2.4).",
    missing: "Dầu nhờn, dầu lọc, mỡ máy và xe phục vụ PXVT6 (ca xe, km) chưa có số trong Thống kê.",
  }),
  r4(11, "B17", {
    name: "Biên bản nghiệm thu nhiên liệu PXVT theo xe (B17)", route: "PXVT → Phòng KT, Vật tư, CV", freq: "Tháng",
    content: "Từng xe: sản lượng đất / than (cung độ, m3 / tấn, Tkm), tổng Tkm, NLĐM theo QĐ 1828 và NLĐM hiện hành",
    forms: [{ kind: "cross", label: "Theo số xe", spec: "KT-B17" }],
    source: `${SL}: ĐMNL xe (QĐ 1828) và NLĐM hiện hành cộng theo chuyến.`,
    missing: "Ca xe, nhiên liệu thực tế sử dụng, NLĐM điều chỉnh của đơn vị và so sánh chưa có theo từng xe (thực hiện nhập ở màn Quyết toán nhiên liệu theo chủng loại xe).",
  }),
  r4(12, "B18", {
    name: "Báo cáo sản lượng vận chuyển nội bộ theo PXVT (B18)", route: "Phòng ĐKSX → Phòng Kế toán", freq: "Ngày, tháng",
    content: "Theo ngày: đất SX + SPNT (đổ băng tải / bãi thải / SPNT), đất CN, tổng đất, than SX / CN — m3 / tấn, cung độ, Tkm",
    forms: [{ kind: "cross", label: "Theo ngày", spec: "KT-B18" }],
    source: `${SL} theo PXVT (chọn ở đầu trang), ngày.`,
  }),
  r4(13, "B19", {
    name: "Báo cáo các chỉ tiêu khối lượng thực hiện (B19; tháng, 9 tháng, năm)", route: "P.KTTCTK", freq: "Tháng, lũy kế",
    content: "Bốc xúc theo đơn vị xúc (KT1-3, CKCĐ), vận chuyển theo PXVT (VT1-9, STTT): than NK, đất đá, Tkm, cung độ, thể trọng",
    forms: [{ kind: "legacy", label: "Biểu đã dựng", codes: ["BBNT-CTPX-CHI-TIEU"] }],
    source: "Biểu đã có ở mục Báo cáo › Biên bản nghiệm thu CTPX (dòng / cột / quy tắc sửa được, lưu phiên bản). Bản 9 tháng: chọn kỳ từ 01/01 đến 30/09.",
    missing: "Sản phẩm Dat_TCN (vận chuyển nội bộ) chưa có dòng nhận trong mẫu mặc định — thêm dòng ở biểu nếu cần. Than sạch, chế biến pha trộn, mét khoan sâu, than tiêu thụ lấy từ nhập liệu STTT / Khoan.",
  }),
  r4(14, "B20", {
    name: "Tổng hợp đất theo ngày (B20)", route: "Phòng ĐKSX → Phòng Kế toán", freq: "Ngày, tháng",
    content: "Đất SX + ĐĐLT (đổ băng tải / bãi thải / ĐĐLT), đất CN, tổng đất theo ngày; bản có và không có đất PA",
    forms: [
      { kind: "cross", label: "Bao gồm cả đất PA", spec: "KT-B20" },
      { kind: "cross", label: "Không có đất PA", spec: "KT-B20-NOPA" },
    ],
    source: `${SL}, toàn công ty hoặc từng PXVT.`,
  }),
];

/** Đường dẫn cũ (bản đầu, 19 biểu đánh số 3.1…3.19) → đường dẫn mới, để link đã gửi vẫn mở đúng biểu. */
export const KT_OLD_SLUGS: Record<string, string> = {
  "KT-3.1": "KT-1A", "KT-3.2": "KT-1B", "KT-3.3": "KT-2A", "KT-3.4": "KT-B1", "KT-3.5": "KT-3A", "KT-3.6": "KT-4A", "KT-3.7": "KT-B1", "KT-B3": "KT-B1",
  "KT-3.8": "KT-B4", "KT-3.9": "KT-B18", "KT-3.10": "KT-B20", "KT-3.11": "KT-B19", "KT-3.12": "KT-B6", "KT-3.13": "KT-B17", "KT-3.14": "KT-B16",
  "KT-3.15": "KT-B8", "KT-3.16": "KT-B9", "KT-3.17": "KT-B10", "KT-3.18": "KT-B12", "KT-3.19": "KT-B2",
};
