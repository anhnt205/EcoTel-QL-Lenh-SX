import type { ProductionReportRow } from "./productionService";

/**
 * Định nghĩa cột của màn Báo cáo thống kê — xếp theo ĐÚNG danh sách và thứ tự do chủ dự án gửi
 * (file "Các cột trong bảng Thống kê sản lượng.docx", 2026-11-15), không chia nhóm.
 *
 * Cột đã có dữ liệu thì lấy từ kết quả tính sản lượng / danh mục Xe, Máy; cột CHƯA có dữ liệu (chủ dự án
 * sẽ bổ sung công thức/điều kiện) vẫn có mặt trong bảng nhưng để TRỐNG — khoá `__<tên>` không có trong dòng dữ liệu.
 * MỖI DÒNG của file là MỘT cột, giữ NGUYÊN nhãn/chính tả của file (kể cả các lỗi gõ như "Nơi dở tải",
 * "Nơi dỡ thải") và KHÔNG thêm cột nào ngoài danh sách. Ngoại lệ duy nhất do chủ dự án xác nhận: cột "Nb-h2"
 * thứ hai trong file đúng ra là "Na-h2".
 *
 * Dùng chung cho cả bảng trên màn hình và file Excel xuất ra, để hai bên không bao giờ lệch nhau
 * về thứ tự hay nhãn cột.
 */
export interface ReportColumn {
  /** Khoá cột: tên trường của dòng dữ liệu, hoặc `__...` cho cột tính ra / cột chưa có dữ liệu. */
  key: string;
  label: string;
  /** Chữ cái cột trong sheet `tinh toan` của Excel (nếu có). */
  excel?: string;
  /** Cột số: căn phải và định dạng theo `scale`. */
  numeric?: boolean;
  scale?: number;
  /** Số chữ số thập phân TỐI THIỂU (mặc định 0 = bỏ số 0 đuôi); đặt = `scale` để luôn bù đủ số 0 (vd 0,990). */
  minScale?: number;
  /** Số có dấu: dương hiện "+", âm hiện "-". */
  signed?: boolean;
  width: string;
  /** Giá trị tính ra từ dòng (thay vì đọc thẳng trường `key`). */
  value?: (row: ProductionReportRow) => unknown;
}

/** Giá trị thô của một ô. */
export function cellValue(row: ProductionReportRow, col: ReportColumn): unknown {
  return col.value ? col.value(row) : (row as unknown as Record<string, unknown>)[col.key];
}

/** Cung độ bình quân = tkm ÷ tấn; thiếu số hoặc tấn = 0 thì để trống. */
export const avgDistance = (tkm: number | null | undefined, ton: number | null | undefined): number | null =>
  tkm == null || ton == null || ton === 0 ? null : tkm / ton;

const wOf = (label: string) => `min-w-[${Math.max(90, label.length * 9 + 56)}px]`;

/** Cột chữ lấy thẳng từ trường dữ liệu. */
const t = (key: string, label: string, excel?: string): ReportColumn => ({ key, label, excel, width: wOf(label) });
/** Cột số lấy thẳng từ trường dữ liệu. */
const n = (key: string, label: string, scale: number, excel?: string): ReportColumn => ({
  key,
  label,
  excel,
  numeric: true,
  scale,
  width: wOf(label),
});
/** Cột CHƯA có dữ liệu — để trống, chờ chủ dự án bổ sung. */
const e = (id: string, label: string): ReportColumn => ({ key: `__${id}`, label, width: wOf(label) });
/**
 * Cột GHÉP — nối các cột thành phần theo đúng thứ tự trên tiêu đề (chủ dự án 2026-12-17: "mấy cột này thì bạn nối vào như tiêu đề thôi").
 * Cách nối "_" giống các khoá khác của hệ thống (vd Chủng loại xe + Nhóm hạng xe = HM400-2R_C); thành phần trống thì bỏ qua.
 */
const joinKey = (...parts: (string | number | null | undefined)[]): string =>
  parts.map((p) => (p === null || p === undefined ? "" : String(p).trim())).filter(Boolean).join("_");
const j = (id: string, label: string, value: (r: ProductionReportRow) => string): ReportColumn => ({ key: `__${id}`, label, width: wOf(label), value });

/** Năm / tháng / ngày của ngày sản xuất, dạng chữ (không định dạng nghìn như cột số). */
const datePart = (row: ProductionReportRow, i: 0 | 1 | 2): string => {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(row.productionDate ?? "");
  return m ? String(Number(m[i + 1])) : "";
};

/**
 * Phân loại Đất/Than của một dòng. Chép LẠI đúng quy tắc backend
 * (`ProductionKeys.classify` — cột AD của bảng tính gốc: chữ cái ĐẦU của
 * Sản phẩm nghiệm thu là S hoặc D thì ĐẤT, còn lại là THAN), không suy diễn
 * quy tắc mới — chỉ để hiển thị/lọc, không dùng để tính toán.
 */
export function classifyEarthCoal(acceptanceProduct: string | null): "Đất" | "Than" {
  const first = (acceptanceProduct ?? "").trim().charAt(0).toUpperCase();
  return first === "S" || first === "D" ? "Đất" : "Than";
}

/** Tổng KLVC TKE (tấn) quy ẩm = Tổng KLVC TKE (m3-ban đầu) × Tỷ trọng (ban đầu), làm tròn 5 số lẻ; thiếu một vế = trống. */
const tkeTonQa = (r: ProductionReportRow): number | null =>
  r.totalM3Original == null || r.densityOriginal == null ? null : Number((r.totalM3Original * r.densityOriginal).toFixed(5));

export const ALL_REPORT_COLUMNS: ReportColumn[] = [
  { key: "__year", label: "Năm", width: wOf("Năm"), value: (r) => datePart(r, 0) },
  { key: "__month", label: "Tháng", width: wOf("Tháng"), value: (r) => datePart(r, 1) },
  { key: "__day", label: "Ngày", width: wOf("Ngày"), value: (r) => datePart(r, 2) },
  t("shiftName", "Ca", "C"),
  t("excavationAreaName", "Khu vực xúc", "D"),
  t("excavatorCode", "Máy xúc", "E"),
  t("receivingFloor", "Tầng nhận tải"),
  t("loadingPointName", "Nơi nhận tải (vỉa/kho)", "G"),
  t("unloadingFloor", "Tầng dỡ tải"),
  t("unloadingPointName", "Nơi dỡ tải", "I"),
  t("cargoGroupName", "Nhóm chủng loại hàng", "J"),
  t("cargoTypeName", "Chủng loại hàng", "K"),
  n("routeDistanceKm", "Cung độ toàn tuyến (km)", 3, "L"),
  n("routeLiftM", "Nâng tải toàn tuyến (m)", 3),
  n("localSlopeDistanceKm", "Cung độ dốc cục bộ", 3),
  // Nhánh "dốc cục bộ < nâng tải" giữ nguyên số nâng tải (có thể lẻ), các nhánh khác làm tròn nguyên → không ép số 0 đuôi.
  { ...n("fuelPaymentLift", "Chênh cao thanh toán nhiên liệu", 3), minScale: 0 },
  t("vehicleCode", "Số xe", "Q"),
  n("tripCount", "Số chuyến", 0, "R"),
  // HSTĐ lấy từ báo cáo Áp Trắc địa của tháng (cùng con số ở màn Áp Trắc địa)
  // 2026-12-25 (chủ dự án: "hiển thị 3 chữ số thập phân"): luôn đủ 3 số lẻ (0,990 chứ không phải 0,99) — chỉ là cách HIỆN, phép nhân dùng số gốc
  { ...n("apHsM3", "HSTĐ (m3)", 3), minScale: 3 },
  { ...n("apHsTon", "HSTĐ (tấn)", 3), minScale: 3 },
  { ...n("apHsTkm", "HSTĐ Đất + Than (tkm)", 3), minScale: 3 },
  e("baoCao", "Báo cáo"),
  { key: "__ngayMua", label: "Ngày mưa", width: wOf("Ngày mưa"), value: (r) => (r.rainyDay ? "x" : "") },
  n("weighedWeightTon", "KL qua cân (tấn)", 3),
  t("loadLevel", "Tải trọng"),
  n("provisionalModel", "Mô hình (tạm tính)", 3),
  n("provisionalDensity", "Tỷ trọng (cập nhật)", 3),
  n("bulkDensityUsed", "Thể trọng TĐ", 3, "AC"),
  {
    key: "__phanLoai",
    label: "Phân loại",
    width: wOf("Phân loại"),
    value: (r) => (r.acceptanceProduct ? classifyEarthCoal(r.acceptanceProduct) : ""),
  },
  { key: "__laiXeBoTuc", label: "Lái xe bổ túc", width: wOf("Lái xe bổ túc"), value: (r) => (r.supplementaryVehicle ? "x" : "") },
  // Hệ số chênh lệch _CTNB (Báo chuyến) = 0/trống → 1; khác 0 → chính hệ số đó
  { ...n("ctnbFactor", "HS áp cho than CTNB", 4), minScale: 0 },
  t("cargoSpntCn", "SPNT/CN"),
  n("deductionAmount", "Trừ vơi (đất-m3/than-tấn)", 6), // không làm tròn 3 số lẻ (2026-12-24, chủ dự án: "Trừ vơi và Đá thải (m3) giữ nguyên, không làm tròn")
  n("densityUsed", "Tỷ trọng (tấn/m3)", 3, "AI"),
  n("modelUsed", "Mô hình (m3/chuyến)", 3, "AJ"),
  t("benchGroup", "Nhóm tầng", "CR"),
  n("totalM3", "Tổng m3", 3, "AL"),
  n("totalTon", "Tổng KLVC (tấn)", 3, "AM"),
  n("totalTkm", "Tổng Tkm", 4, "AN"),
  // CĐBQ = Tổng Tkm ÷ Tổng KLVC (tấn) — chủ dự án 2026-12-14. Dòng nhóm tính lại từ TỔNG (không cộng các CĐBQ con).
  {
    key: "avgDistanceKm",
    label: "CĐBQ",
    numeric: true,
    scale: 3,
    width: wOf("CĐBQ"),
    value: (r) => avgDistance(r.totalTkm, r.totalTon),
  },
  // Tổng km vận chuyển = Cung độ toàn tuyến × Số chuyến
  // 2026-12-25 (chủ dự án: "tương tự"): luôn đủ 3 số lẻ (10,800); tích tính từ cung độ nguyên bản × số chuyến
  { ...n("totalKmTransport", "Tổng km vận chuyển", 3, "AO"), minScale: 3 },
  // Nội suy định mức nhiên liệu: Hb/Ha = mốc cung độ kề dưới/kề trên cung độ toàn tuyến; h1/h2 = mốc dốc kề dưới/kề trên
  // chênh cao thanh toán; Nb/Na = nhiên liệu tương ứng Hb/Ha; Nt = NLĐM tiêu hao cần tìm.
  { ...n("fuelHb", "Hb-CĐ cận trên", 3), minScale: 0 },
  { ...n("fuelHa", "Ha-CĐ cận dưới", 3), minScale: 0 },
  { ...n("fuelH1", "h1-Dốc cận trước", 3), minScale: 0 },
  { ...n("fuelH2", "h2-Dốc cận sau", 3), minScale: 0 },
  n("fuelNbH1", "Nb-h1", 3),
  n("fuelNbH2", "Nb-h2", 3),
  n("fuelNb", "Nb-NL tương ứng Hb", 3),
  n("fuelNaH1", "Na-h1", 3),
  n("fuelNaH2", "Na-h2", 3),
  n("fuelNa", "Na-NL tương ứng Ha", 3),
  n("fuelNt", "Nt-NLĐM tiêu hao", 3),
  // Chuỗi ĐMNL: Nt × hệ số mùa (tháng 6–9: 1,03) → công ty (= theo mùa) → × hệ số hạng xe (A 0,97 · B 1 · C1 1,04 · khác 1,06)
  // → × 1,03 nếu xe cải tạo toa → × HS Than (CN-NK) = ĐMNL xe (Đ/C tháng)
  n("fuelNormSeasonal", "ĐMNL (mùa)", 2),
  { ...n("fuelNormSeasonal", "ĐMNL (công ty)", 2), key: "__dmnlCongTy", value: (r) => r.fuelNormSeasonal },
  n("fuelNormVehicleClass", "ĐMNL (hãng xe)", 2),
  n("fuelNormCarRenovation", "ĐMNL (cải tạo ben)", 2),
  { ...n("fuelCoalCnNkFactor", "HS Than (CN-NK)", 4), minScale: 0 },
  n("fuelNorm", "ĐMNL xe (Đ/C tháng)", 2, "BF"),
  n("fuelBaseConsumption", "NL tiêu hao theo ĐM (lít)", 2, "BG"),
  // BSNL (lít) = tỷ lệ của danh mục "Hệ số BSNL" × NL tiêu hao theo ĐM; chưa khai điều kiện nào = 0. "BSNL (SPNT/CN)" chưa có công thức.
  n("bsnlRoda", "BSNL (roda)", 2),
  n("bsnlRainyDay", "BSNL (ngày mưa)", 2),
  n("bsnlSupplementary", "BSNL (bổ túc)", 2),
  n("bsnlMaintenance", "BSNL (SC, BD)", 2),
  n("bsnlOther", "BSNL (khác)", 2),
  n("bsnlSpnt", "BSNL (SPNT)", 2),
  n("bsnlMud", "BSNL (bùn)", 2),
  n("bsnlDuot", "BSNL (D.uot)", 2),
  e("bsnlSpntCn", "BSNL (SPNT/CN)"),
  // ĐMNL xe (QĐ 1828) = NL tiêu hao theo ĐM + toàn bộ các khoản BSNL (SPNT/CN, bùn, SPNT, khác, SC-BD, bổ túc, ngày mưa, Roda)
  n("fuelTotalBeforeAdjustment", "ĐMNL xe (QĐ 1828_25/02/2025) (Số Tke)", 2, "BP"),
  // NLĐM hiện hành = ĐMNL xe (QĐ 1828) × HS điều chỉnh NLĐM (tra theo Chủng loại xe + Chất lượng + Phân loại)
  // 2026-12-28: hệ số đã nhân ra NLĐM hiện hành (tích các tháng của lưới HS điều chỉnh NLĐM) — không làm tròn
  { ...n("fuelAdjustFactor", "Hệ số điều chỉnh NLĐM tháng", 12, "EC"), minScale: 0 },
  n("fuelCurrentNorm", "NLĐM hiện hành (Số Tke)", 2, "BQ"),
  n("productivityNorm", "ĐM năng suất xe (ch/ca)", 2, "BR"),
  // Chênh cao NLxM3 = Chênh cao thanh toán nhiên liệu × Tổng m3
  {
    key: "__chenhCaoNlxM3",
    label: "Chênh cao NLxM3",
    numeric: true,
    scale: 3,
    minScale: 0,
    width: wOf("Chênh cao NLxM3"),
    value: (r) =>
      r.fuelPaymentLift == null || r.totalM3 == null ? null : Number((r.fuelPaymentLift * r.totalM3).toFixed(3)),
  },
  t("cargoCode", "Mã hàng hóa", "BT"),
  t("cargoTtlCode", "Mã hàng TTL", "BU"),
  // 2026-12-28 (chủ dự án: "vỉa KPMB bạn truy công thức của phần mềm rồi hiển thị"): theo đúng công thức cột BV của bảng tính
  // (máy chủ đã tính sẵn cho cột Mã vỉa — PA.BUN / CẠP LĐ+80 / PCMB / KPMB / PA / daxit); công thức cũ (đuôi Nhóm vỉa = KPMB) giữ làm dự phòng
  { ...t("seamKpmb", "Vỉa KPMB", "BV"), value: (r) => r.maVia || r.seamKpmb },
  t("mudMark", "Ký hiệu bùn", "CR"),
  // 2026-12-25 (chủ dự án: "Thêm cột CLH (4a) và CLH (5a) vào 2 bảng Sản lượng thống kê, sau cột Ký hiệu bùn"): lấy từ Chủng loại hàng
  t("clhMau4a", "CLH (4a)"),
  t("clhMau5a", "CLH (5a)"),
  t("maVia", "Mã vỉa"),
  t("clh4a", "4a"),
  t("clh5a", "5a"),
  n("densityNoMoisture", "Tỷ trọng (không QA)", 3, "CC"),
  n("totalTonNoMoisture", "Tổng KLVC TKE (tấn-không QA)", 5, "CD"),
  n("totalTkmNoMoisture", "Tổng TKE (tkm-không QA)", 3, "CE"),
  n("densityOriginal", "Tỷ trọng (ban đầu)", 3, "CF"),
  n("totalM3Original", "Tổng KLVC TKE (m3-ban đầu)", 3, "CG"),
  // Quy ẩm: Tổng KLVC TKE (tấn) = Tổng KLVC TKE (m3-ban đầu) × Tỷ trọng (ban đầu), làm tròn 5 số lẻ;
  // Tổng TKE (tkm) = Tổng KLVC TKE (tấn) quy ẩm × Cung độ toàn tuyến, làm tròn 3 số lẻ.
  {
    key: "__tkeTonQa",
    label: "Tổng KLVC TKE (tấn-QA)",
    numeric: true,
    scale: 5,
    width: wOf("Tổng KLVC TKE (tấn-QA)"),
    value: (r) => tkeTonQa(r),
  },
  {
    key: "__tkeTkmQa",
    label: "Tổng TKE (tkm-QA)",
    numeric: true,
    scale: 3,
    width: wOf("Tổng TKE (tkm-QA)"),
    value: (r) => {
      const ton = tkeTonQa(r);
      return ton == null || r.routeDistanceKm == null ? null : Number((ton * r.routeDistanceKm).toFixed(3));
    },
  },
  n("totalTonOriginalBeforeWaste", "Tổng KLVC TE (tấn- ban đầu, chưa trừ đá)", 5, "CK"),
  // Cột Trắc địa (2026-12-23, tính ở máy chủ): TĐ.Tổng m3 = Tổng m3 × (TCN ? HS CTNB : HSTĐ m3); tanL1 = TCN ? Tổng tấn × HS CTNB
  // : TĐ.Tổng m3 × Thể trọng TĐ; tkmL1 = tanL1 × Cung độ; HS.Tdia = TCN ? 1 : STD ÷ Σ tanL1 (tkmL1) của khoá;
  // TĐ.Tổng KLVC (tấn) = tanL1 × HS.Tdia.Tan; TĐ.Tổng Tkm = tkmL1 × HS.Tdia.Tkm. TCN = nhóm hàng bắt đầu bằng TCN.
  n("surveyM3", "TĐ.Tổng m3", 3, "DS"),
  n("surveyTon", "TĐ.Tổng KLVC (tấn)", 3, "DT"),
  n("surveyTkm", "TĐ.Tổng Tkm", 3, "DU"),
  n("tdTanL1", "TĐ.tanL1", 3, "DW"),
  n("tdTkmL1", "TĐ.tkmL1", 3, "DX"),
  // 2026-12-25 (chủ dự án: "hiển thị 5 chữ số thập phân, còn nhân nguyên bản"): luôn đủ 5 số lẻ (1,00000); phép nhân dùng số gốc
  { ...n("hsTdiaTan", "HS.Tdia.Tan", 5, "DY"), minScale: 5 },
  { ...n("hsTdiaTkm", "HS.Tdia.Tkm", 5, "DZ"), minScale: 5 },
  // 2026-12-28 (chủ dự án: "thêm các cột này, cho sau mấy cột TĐ.") — tính ở máy chủ, đúng cột EB, ED, EE, EF, EG, EH, EI
  n("nldmQd1298", "TỔNG NLDM (QĐ 1298, ngày 27/2/2025)-SoNgthu", 2, "EB"),
  { ...n("tkmSurveyRatio", "TyLe_Tkm(tk/td)", 5, "ED"), minScale: 0 },
  n("nldmAdjusted", "NLĐM đã ĐCHS theo tháng", 2, "EE"),
  { ...n("hsdmlFactor", "HSDML", 4, "EF"), minScale: 0 },
  n("nldmAccepted", "Tổng NLĐM hiện hành_Ngthu", 2, "EG"),
  { ...n("nldmAdjustDelta", "(+/-)NL SauDC", 2, "EH"), signed: true },
  n("fuelNormReduced", "Nhiên liệu ĐM (Áp 2%)", 2, "EI"),
  t("acceptanceProduct", "Tên nghiệm thu", "AG"),
  e("bbntMaHangHoa", "BBNT-Mã hàng hóa"),
  j("nhomTangMayXuc", "Nhóm tầng + Máy xúc", (r) => joinKey(r.benchGroup, r.excavatorCode)),
  t("seamGroupName", "Nhóm vỉa", "CR"),
  t("seamGroupExcavatorKey", "Nhóm vỉa + Máy xúc", "CR"),
  j("nhomViaNhomTang", "Nhóm vỉa + Nhóm tầng", (r) => joinKey(r.seamGroupName, r.benchGroup)),
  j("nhomViaNhomTangNoiDo", "Nhóm vỉa + Nhóm tầng + Nơi dở tải", (r) => joinKey(r.seamGroupName, r.benchGroup, r.unloadingPointName)),
  j("noiNhanNoiDo", "Nơi nhận tải + Nơi dỡ tải", (r) => joinKey(r.loadingPointName, r.unloadingPointName)),
  j("noiNhanNhomTang", "Nơi nhận tải + Nhóm tầng", (r) => joinKey(r.loadingPointName, r.benchGroup)),
  j("noiNhanNhomTangNoiDo", "Nơi nhận tải + Nhóm tầng + Nơi dỡ thải", (r) => joinKey(r.loadingPointName, r.benchGroup, r.unloadingPointName)),
  t("vehicleCarRenovation", "Cải tạo toa"),
  t("vehicleNumber", "Số hiệu xe"),
  t("vehicleTypeName", "Chủng loại xe"),
  t("vehicleCategoryClassName", "Chủng loại xe + Phân loại"),
  t("vehicleRankName", "Hạng xe"),
  // Chủng loại xe _ Nhóm hạng xe (vd HM400-2R_C)
  t("vehicleTypeRankGroupKey", "Chủng loại xe + Nhóm hạng xe"),
  t("vehicleTypeRankGroupRodaKey", "Chủng loại xe + Nhóm hạng xe (Roda)"),
  t("vehicleDepartmentName", "Đơn vị quản lý (xe)"),
  // Chủng loại xe + hậu tố ĐMNL (.Bun / .Dat / .BK / .DAT|.Than) — suy từ chủng loại hàng, nơi dỡ tải, SPNT, phân loại
  t("vehicleFuelNormKey", "Chủng loại xe ĐMNL"),
  t("excavatorNumber", "Số máy"),
  t("excavatorTypeName", "Chủng loại máy"),
  t("excavatorRankName", "Hạng máy"),
  j("chungLoaiMayHangMay", "Chủng loại máy + Hạng máy", (r) => joinKey(r.excavatorTypeName, r.excavatorRankName)),
  t("excavatorBucketName", "Gầu xúc"),
  t("excavatorDepartmentName", "Đơn vị quản lý (máy)"),
  // Đá thải (tấn) = giá trị tự nhập (Báo chuyến) × Tổng KLVC TKE ban đầu chưa trừ đá, chỉ nhóm THANV; dòng NKSXLĐ có DaXit.NK đi kèm = tấn của
  // dòng DaXit.NK — Tổng KLVC (tấn) đã trừ số này; (m3) = tấn ÷ hệ số đá thải của khu vực xúc. 2026-12-22 (chủ dự án): hai cột xuống CUỐI bảng,
  // Đá thải (m3) trước, Đá thải (tấn) sau.
  n("wasteRockM3", "Đá thải (m3)", 6, "FJ"), // không làm tròn 3 số lẻ (2026-12-24)
  n("wasteRockTon", "Đá thải (tấn)", 3, "FK"),
  // 2026-12-27 (chủ dự án): hai cột sau Đá thải — M3 than quy đổi = Tổng KLVC (tấn) ÷ Hệ số than quy đổi (danh mục), chỉ dòng Than; M3 tính vượt = M3 than quy đổi nếu khác 0, không thì Tổng m3.
  n("m3CoalConverted", "M3 than quy đổi", 3),
  n("m3Excess", "M3 tính vượt", 3),
];

/**
 * Cột CỘNG DỒN được — khi nhóm dòng (kéo tiêu đề cột lên thanh nhóm, 2026-12-05) dòng nhóm hiện TỔNG của các cột này.
 * Cột tỷ lệ / hệ số / định mức / cung độ (Tỷ trọng, Mô hình, HSTĐ, ĐMNL, Cung độ…) cộng lại vô nghĩa nên để trống.
 */
/** Dòng tổng (dòng nhóm) hiện 1 chữ số thập phân cho 2 cột này; từng dòng giữ nguyên số lẻ (2026-12-24, chủ dự án: "Chỉ dòng tổng").
 *  Tổng Tkm tách riêng: hiện 2 chữ số ở mọi dòng (2026-12-28, chủ dự án: "hiển thị 2 số thập phân"). */
export const TOTAL_ROUND1_KEYS: ReadonlySet<string> = new Set(["totalM3", "totalTon"]);

export const SUM_COLUMN_KEYS: ReadonlySet<string> = new Set([
  "tripCount",
  "weighedWeightTon",
  "deductionAmount",
  "totalM3",
  "totalTon",
  "totalTkm",
  "surveyM3",
  "surveyTon",
  "surveyTkm",
  "tdTanL1",
  "tdTkmL1",
  "wasteRockTon",
  "wasteRockM3",
  "m3CoalConverted",
  "m3Excess",
  "totalKmTransport",
  "fuelBaseConsumption",
  "bsnlRoda",
  "bsnlRainyDay",
  "bsnlSupplementary",
  "bsnlMaintenance",
  "bsnlOther",
  "bsnlSpnt",
  "bsnlMud",
  "bsnlDuot",
  "fuelTotalBeforeAdjustment",
  "fuelCurrentNorm",
  "nldmQd1298",
  "nldmAdjusted",
  "nldmAccepted",
  "nldmAdjustDelta",
  "fuelNormReduced",
  "__chenhCaoNlxM3",
  "totalTonNoMoisture",
  "totalTkmNoMoisture",
  "totalM3Original",
  "__tkeTonQa",
  "__tkeTkmQa",
  "totalTonOriginalBeforeWaste",
]);

/**
 * Cột số liệu cộng dồn hiển thị TỐI ĐA 2 chữ số thập phân (2026-12-26, chủ dự án: "làm tròn 2 chữ số thập phân … hiển thị là làm tròn
 * còn vẫn lấy số gốc tính"). Chỉ đổi cách HIỂN THỊ: giá trị gốc, tổng và file Excel vẫn dùng số đầy đủ.
 * Giữ nguyên các cột chủ dự án đã chốt riêng ngày 2026-12-24: Trừ vơi, Đá thải (m3) (không làm tròn), Tổng m3/KLVC (từng dòng giữ nguyên) và Tổng km vận chuyển (luôn đủ 3 số lẻ, có test).
 */
const KEEP_PRECISION_KEYS: ReadonlySet<string> = new Set(["deductionAmount", "wasteRockM3", "totalM3", "totalTon", "totalKmTransport"]);
for (const c of ALL_REPORT_COLUMNS) {
  if (SUM_COLUMN_KEYS.has(c.key) && !KEEP_PRECISION_KEYS.has(c.key) && (c.scale ?? 0) > 2) {
    c.scale = 2;
    c.minScale = Math.min(c.minScale ?? 0, 2);
  }
}

/** Các cột của nút "Chỉ cột chính" — thông tin chuyến lấy thẳng từ phiếu (như trước khi bỏ nhóm). */
export const MAIN_COLUMN_KEYS: string[] = [
  "shiftName",
  "vehicleCode",
  "excavatorCode",
  "excavationAreaName",
  "loadingPointName",
  "unloadingPointName",
  "cargoTypeName",
  "cargoGroupName",
  "tripCount",
  "routeDistanceKm",
];

/**
 * Số cột đầu được ĐÓNG BĂNG khi cuộn ngang (ngoài cột "Mã dòng").
 *
 * Bảng rộng hơn 100 cột; không giữ lại năm/tháng thì cuộn một đoạn là mất dấu đang đọc dòng nào.
 */
export const FROZEN_COLUMN_COUNT = 3;

/** Hiển thị một ô: số thì căn phải và cố định số chữ số thập phân. */
export function formatCell(value: unknown, col: ReportColumn): string {
  if (value === null || value === undefined || value === "") return "";
  if (!col.numeric) return String(value);
  const num = Number(value);
  if (Number.isNaN(num)) return String(value);
  // 2026-12-08 (chủ dự án: "bỏ bớt số 0 ở bảng sản lượng thống kê"): không còn bù số 0 cuối — 5,200 → 5,2; 315,000 → 315;
  // 0,000000 → 0. Vẫn làm tròn tối đa `scale` chữ số lẻ như cũ.
  return num.toLocaleString("vi-VN", {
    ...(col.signed ? { signDisplay: "exceptZero" as const } : {}),
    minimumFractionDigits: Math.min(col.minScale ?? 0, col.scale ?? 0), // minScale > 0 = luôn đủ số lẻ (HSTĐ, Tổng km)
    maximumFractionDigits: col.scale ?? 0,
  });
}
