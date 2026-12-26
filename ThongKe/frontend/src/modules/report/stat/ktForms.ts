/**
 * Biểu báo cáo của Phòng Kế toán (Tổ thống kê) Cao Sơn — ảnh biểu giấy chủ dự án gửi 2026-12-19 (B1…B20, Biểu 1A/1B/2A/3A/4A/4B).
 * Dựng trên CÙNG nguồn với các biểu khác: kết quả tính sản lượng (chuyến ĐÃ DUYỆT đối chiếu, QĐ-16), gom ở máy chủ Báo cáo động
 * (POST /report-documents/pivot/rows), xếp cột theo mẫu ở trình duyệt (crossForm.ts). File riêng: không đụng các biểu đã dựng.
 * Cột nào mẫu giấy có mà Thống kê chưa có số (kế hoạch, ca xe, nhiên liệu thực hiện, dầu nhờn, mỡ…) thì KHÔNG dựng cột giả — ghi ở "missing".
 */
import { blankLabel, foldVi, sortKey, vehicleColKey, vehicleColKeys, type CrossColumn, type CrossLine, type CrossSpec } from "./crossForm";
import { TTL_SPEC } from "./ttlForm";

export { foldVi };

const PRODUCT_LABEL: Record<string, string> = {
  Dat_SX: "Đất sản xuất",
  Dat_CN: "Đất công nghệ",
  Dat_TCN: "Đất vận chuyển nội bộ (TCN)",
  Than_SX: "Than NK sản xuất",
  Than_CN: "Than công nghệ",
};
const productLabel = (p: string) => PRODUCT_LABEL[p] ?? p;

/** Đất / Than của một dòng: theo trường class (splitClass) hoặc nhóm dòng (groupDim = class). */
export const isCoalLine = (l: CrossLine) => (l.cls || l.group) === "Than";
const isEarth = (l: CrossLine) => l.cls === "Đất";
const isCoal = (l: CrossLine) => l.cls === "Than";
/** Sản lượng theo đơn vị của mẫu: Đất m3, Than tấn. */
const qty = (m3: string, ton: string) => (l: CrossLine) => (isCoalLine(l) ? l.v[ton] : l.v[m3]) ?? null;

/** Nơi nhận tải là vỉa phương án (đuôi ".PA") — cùng quy tắc biểu Chỉ tiêu khối lượng. */
export const isPaLine = (l: CrossLine) => /\.\s*pa\s*$/i.test((l.x?.loadingPoint ?? "").trim());
/** Nơi dỡ tải là băng tải. */
export const isConveyorLine = (l: CrossLine) => /bang\s*tai/.test(foldVi(l.x?.unloadingPoint));
/** Chủng loại hàng đất đá lẫn than (ĐĐLT). */
export const isDdltLine = (l: CrossLine) => {
  const c = foldVi(l.x?.cargoType).trim();
  return c === "ddlt" || c.includes("dat da lan than");
};
/** Chủng loại hàng từ sản phẩm ngoài than (SPNT). */
export const isSpntLine = (l: CrossLine) => foldVi(l.x?.cargoType).includes("spnt");
const prod = (p: string) => (l: CrossLine) => l.col === p;

/*
 * ---- Phân loại chuyến theo chỉ tiêu của biểu giấy Kế toán (2026-12-21, "Tồn tại phần mềm KT": 4a/4b/5a/6a/B1–B4) ----
 * Ưu tiên Mã hàng TTL (production_results.cargo_ttl_code, theo TTL CLH của chủng loại hàng — như Excel); danh mục hiện CHƯA gán
 * TTL CLH cho chủng loại hàng nào nên dựa thêm vào sản phẩm nghiệm thu + tên chủng loại hàng + nhóm vỉa / nơi nhận tải.
 * Trường phụ cần có: product (hoặc colDim = product), cargoType, seamGroup, loadingPoint, cargoTtlCode.
 */
const cargoOf = (l: CrossLine) => foldVi(l.x?.cargoType).trim();
const ttlOf = (l: CrossLine) => foldVi(l.x?.cargoTtlCode).trim();
const seamOf = (l: CrossLine) => foldVi(`${l.x?.seamGroup ?? ""} ${l.x?.loadingPoint ?? ""}`);
/** Sản phẩm nghiệm thu: trường phụ product, hoặc cột khi colDim = product. */
export const prodOf = (l: CrossLine) => l.x?.product ?? l.col;
const isProd = (p: string) => (l: CrossLine) => prodOf(l) === p;
export const isEarthLine = (l: CrossLine) => (l.cls || l.group) === "Đất" || /^dat/i.test(prodOf(l));
/** Phục vụ phòng chống mưa bão: nhóm vỉa / nơi nhận tải / chủng loại hàng / mã TTL có chữ PCMB (Excel: nhóm vỉa PA.PCMB.S+90 → thai.PCMB). */
export const isPcmbLine = (l: CrossLine) => [seamOf(l), cargoOf(l), ttlOf(l)].some((s) => s.includes("pcmb"));
/** Xử lý bùn moong: nhóm vỉa / nơi nhận tải "PAXlyBunMoong…", ".PA.BUN". */
export const isBunMoongLine = (l: CrossLine) => {
  const s = seamOf(l).replace(/\s+/g, "");
  return s.includes("bunmoong") || s.includes(".pa.bun");
};
/** Đất PA xử lý sụt lún: vỉa đuôi .PA (như B20) hoặc nhóm vỉa "PASutLun…". */
export const isPaSutLunLine = (l: CrossLine) => isPaLine(l) || /sut\s*lun/.test(seamOf(l));
/** Xít / đá loại từ than nguyên khai (chủng loại hàng "XitLoai(Tu NK)…", mã TTL daloaiNK / xitCTNB); còn lại là từ SPNT, ĐĐLT. */
export const isFromNkLine = (l: CrossLine) => /tu\s*nk/.test(cargoOf(l)) || ["daloaink", "xitctnb", "xitnk"].includes(ttlOf(l));
/** Nơi nhận tải là nhà sàng (Excel BU5: Sàng 3.CS, Sàng 1.CS, Sàng 2B.CS → đá loại NK, còn lại xít CTNB). */
export const isAtScreenLine = (l: CrossLine) => ["daloaink"].includes(ttlOf(l)) || /^sang\s*(1|2b|3)\.cs$/.test(foldVi(l.x?.loadingPoint).trim());
/** Đá quá cỡ từ bunke / băng tải ra bãi thải (chủng loại hàng "Đá băng tải"). */
export const isBunkerLine = (l: CrossLine) => /bunke|bang\s*tai/.test(cargoOf(l)) || /bunke/.test(foldVi(l.x?.loadingPoint));
/**
 * Chủ dự án chốt 2026-12-21: chuyến "Đá băng tải" và đất xử lý bùn moong tuy ghi sản phẩm Dat_CN vẫn tính vào Đất SX / CBSX như mẫu giấy
 * (B1 "trong đó bùn moong nằm trong đất SX", B3 "V/c đất đá quá cỡ từ Bunke", "đổ bồi trộn bùn" dưới Tổng đất CBSX).
 */
export const isCnAsSxLine = (l: CrossLine) => prodOf(l) === "Dat_CN" && (isBunkerLine(l) || isBunMoongLine(l));
/** Đất sản xuất theo biểu KT: sản phẩm Dat_SX, cộng Dat_CN của đá băng tải và bùn moong. */
export const isSxLikeLine = (l: CrossLine) => prodOf(l) === "Dat_SX" || isCnAsSxLine(l);
/** Đất công nghệ theo biểu KT: Dat_CN trừ đá băng tải và bùn moong. */
export const isCnLine = (l: CrossLine) => prodOf(l) === "Dat_CN" && !isCnAsSxLine(l);

/** Nhóm cột đất của mẫu 04A / 04B (cũng dùng để chia dòng 5a, B4). */
export type EarthKind = "sx" | "thai" | "pcmb" | "cn" | "bun" | "uot" | "dasang";
export const EARTH_KINDS: [EarthKind, string][] = [
  ["sx", "Đất sản xuất"], ["thai", "Đất thải"], ["pcmb", "Đất CN PCMB"], ["cn", "Đất công nghệ"], ["bun", "Bùn sản xuất"], ["uot", "Đất ướt"], ["dasang", "Đá sàng"],
];
export function earthKind(l: CrossLine): EarthKind | null {
  if (!isEarthLine(l)) return null;
  const p = prodOf(l);
  if (p === "Dat_TCN") return "dasang";
  if (isPcmbLine(l)) return "pcmb";
  if (isCnLine(l)) return "cn";
  const c = cargoOf(l);
  const t = ttlOf(l);
  // bùn trộn, bùn chặn (Bùn PA bùn chặn đuôi xe); "Đất trong PA bùn…" (mã DBTron / DBChan) là đất SX
  if (c.startsWith("bun") || ["buntron", "b.chan"].includes(t)) return "bun";
  if (c.startsWith("dat uot") || t === "dat uot") return "uot";
  if (c.startsWith("dat thai") || t === "dat thai" || t === "dat_thai") return "thai";
  return "sx";
}
const NONE = () => false;

// 2026-12-22 (chủ dự án: "tất cả các báo cáo lấy theo m3, tấn, tkm của trắc địa nhé, trừ báo cáo Vận chuyển nội bộ"; PA, BC khai thác, theo dõi
// xúc bùn moong lấy số TKE — các biểu sheet riêng, không ở file này): mọi biểu ở đây cộng surveyM3 / surveyTon / surveyTkm (TĐ.Tổng…), cả B18.
// Giữ CỐ Ý cả hai số ở 1A, 1B, 7B (cột TK + cột TĐ) và cặp 04A (số thống kê) / 04B (số trắc địa). Chuyến chưa có STD → không cộng (để trống).

const col = (h1: string, h2: string, h3: string, pick: (l: CrossLine) => boolean, measure: CrossColumn["measure"], scale: number): CrossColumn => ({ h1, h2, h3, pick, measure, scale });
/** Bộ ba (khối lượng, Tkm, cung độ = Tkm ÷ tấn) dưới một tiêu đề. */
const triple = (h1: string, h2: string, pick: (l: CrossLine) => boolean, coal: boolean, cdFirst = false): CrossColumn[] => {
  const vol = col(h1, h2, coal ? "Tấn" : "m3", pick, coal ? "surveyTon" : "surveyM3", 1);
  const tkm = col(h1, h2, "Tkm", pick, "surveyTkm", 0);
  const cd = col(h1, h2, "CĐ", pick, ["surveyTkm", "surveyTon"], 3);
  return cdFirst ? [vol, cd, tkm] : [vol, tkm, cd];
};

const SIGN_CT = ["Người lập biểu", "TK tổng hợp", "Phòng KTTCTK", "Quản đốc công trường"];
const SIGN_PX = ["Người lập biểu", "Phòng KT", "Phòng Vật tư", "Phòng CV", "Quản đốc"];

/** Biểu 1A — Tổng hợp khối lượng máy xúc (CTKT): nhóm = sản phẩm nghiệm thu, dòng = nhóm vỉa; cột = từng máy × (KL thống kê, KL trắc địa). */
const SPEC_1A: CrossSpec = {
  id: "KT-1A",
  formCode: "Biểu 1A",
  title: "TỔNG HỢP KHỐI LƯỢNG MÁY XÚC",
  rowLabel: "Nội dung công việc",
  groupDim: "product",
  rowDim: "seamGroup",
  splitClass: true,
  colDim: "excavator",
  measures: ["totalM3", "totalTon", "surveyM3", "surveyTon"],
  derive: { tk: qty("totalM3", "totalTon"), td: qty("surveyM3", "surveyTon") },
  labelOf: (k, v) => (k === "group" ? productLabel(v) : `Vỉa ${v}`),
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  columns: (cols) => {
    const machines = [...new Set(cols.map((c) => c.col))];
    const pair = (h1: string, pick: (l: CrossLine) => boolean) => [col(h1, "", "KL TK", pick, "tk", 0), col(h1, "", "KL TĐịa", pick, "td", 0)];
    return [...machines.flatMap((m) => pair(m ? `Máy ${m}` : blankLabel("excavator"), (l) => l.col === m)), ...pair("Tổng cộng", () => true)];
  },
  footnote: "Đất: m3; Than: tấn. KL TK = số thống kê, KL TĐịa = số trắc địa (kết quả tính sản lượng).",
  signers: SIGN_CT,
};

/** Biểu 1B — Báo cáo nghiệm thu sản lượng máy xúc: nhóm = Đất / Than, dòng = sản phẩm nghiệm thu; cột = từng máy × (Số TK, Số TĐ). */
const SPEC_1B: CrossSpec = {
  id: "KT-1B",
  formCode: "Biểu 1B",
  title: "BÁO CÁO NGHIỆM THU SẢN LƯỢNG MÁY XÚC",
  rowLabel: "Nội dung",
  groupDim: "class",
  rowDim: "product",
  colDim: "excavator",
  measures: ["totalM3", "totalTon", "surveyM3", "surveyTon"],
  derive: { tk: qty("totalM3", "totalTon"), td: qty("surveyM3", "surveyTon") },
  labelOf: (k, v) => (k === "group" ? (v === "Than" ? "Than (tấn)" : "Đất (m3)") : productLabel(v)),
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  columns: (cols) => {
    const machines = [...new Set(cols.map((c) => c.col))];
    const pair = (h1: string, pick: (l: CrossLine) => boolean) => [col(h1, "", "Số TK", pick, "tk", 0), col(h1, "", "Số TĐ", pick, "td", 0)];
    return [...machines.flatMap((m) => pair(m ? `Máy ${m}` : blankLabel("excavator"), (l) => l.col === m)), ...pair("Tổng cộng", () => true)];
  },
  footnote: "Số TK = số thống kê, Số TĐ = số trắc địa. Dòng nhóm Đất / Than là cộng các sản phẩm trong nhóm.",
  signers: ["Người lập biểu", "Đại diện tổ máy", "Quản đốc CT"],
};

/** Đoạn căn cứ và người ký của biên bản nghiệm thu (mẫu B1, B2, B3 — 2026-12-21). */
const NT_PREAMBLE = "Căn cứ tình hình thực hiện kế hoạch sản xuất trong kỳ của đơn vị, hội đồng nghiệm thu Công ty cùng đơn vị thống nhất nghiệm thu khối lượng công việc đơn vị đã thực hiện như sau:";
const SIGN_NT = ["Đại diện đơn vị — Quản đốc", "Phòng KTKT", "Phòng TĐ", "Phòng KCS", "Phòng KH", "Phòng KT", "Phòng TĐ — Phụ trách địa chất", "Hội đồng nghiệm thu Công ty — Phó Giám đốc"];
const PLAN = "Kế hoạch theo QĐ số 8701";
const NT = "Sản lượng nghiệm thu";
/** Các trường phụ để phân loại chuyến theo chỉ tiêu (xem earthKind). */
const KIND_DIMS = ["loadingPoint", "seamGroup", "cargoType", "cargoTtlCode"];

/**
 * B1 — Biên bản nghiệm thu khối lượng thực hiện (CTKT): đúng mẫu giấy 2026-12-21 — dòng Tổng rồi từng máy xúc; cột Kế hoạch QĐ 8701
 * (để trống: Thống kê chưa có kế hoạch) và Sản lượng nghiệm thu (đất SX, bùn moong, đất công nghệ / PCMB, PA sụt lún, đá loại, than SX, v/c CN).
 */
const SPEC_B1: CrossSpec = {
  id: "KT-B1",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN",
  rowLabel: "Chỉ tiêu",
  rowDim: "excavator",
  splitClass: true,
  colDim: "product",
  extraDims: KIND_DIMS,
  measures: ["surveyM3", "surveyTon"],
  labelOf: (_k, v) => `Máy xúc ${v}`,
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  daily: true,
  totalFirst: true,
  totalLabel: "Tổng",
  preamble: NT_PREAMBLE,
  columns: () => {
    const cn = isCnLine;
    return [
      col(PLAN, "", "Đất bốc xúc (m3)", NONE, "surveyM3", 1),
      col(PLAN, "", "Than sản xuất (tấn)", NONE, "surveyTon", 1),
      col(NT, "Đất sản xuất (m3)", "", (l) => isSxLikeLine(l) && !isPaSutLunLine(l) && !isPcmbLine(l), "surveyM3", 1),
      col(NT, "Trong đó KL xử lý bùn moong nằm trong đất SX", "", (l) => isEarthLine(l) && prodOf(l) !== "Dat_TCN" && isBunMoongLine(l), "surveyM3", 1),
      col(NT, "Tổng đất công nghệ xúc xe (m3)", "", (l) => cn(l) || (isProd("Dat_SX")(l) && isPcmbLine(l)), "surveyM3", 1),
      col(NT, "Trong đó", "Đất CN PCMB (m3)", (l) => prodOf(l) !== "Dat_TCN" && isEarthLine(l) && isPcmbLine(l), "surveyM3", 1),
      col(NT, "Trong đó", "Đất công nghệ (m3)", (l) => cn(l) && !isPcmbLine(l), "surveyM3", 1),
      col(NT, "Đất P.A xử lý sụt lún (m3)", "", (l) => isProd("Dat_SX")(l) && isPaSutLunLine(l) && !isPcmbLine(l), "surveyM3", 1),
      col(NT, "Đá NK loại từ nhà sàng (m3)", "", (l) => isProd("Dat_TCN")(l) && isFromNkLine(l), "surveyM3", 1),
      col(NT, "Đá loại từ ĐĐLT (m3)", "", (l) => isProd("Dat_TCN")(l) && !isFromNkLine(l), "surveyM3", 1),
      col(NT, "Than sản xuất (tấn)", "", isProd("Than_SX"), "surveyTon", 1),
      col(NT, "V/chuyển công nghệ (tấn)", "", isProd("Than_CN"), "surveyTon", 1),
      col("Ghi chú", "", "", NONE, "surveyM3", 0),
    ];
  },
  footnote:
    "Kế hoạch QĐ 8701 chưa có trong Thống kê (để trống, ghi tay). Đất P.A = vỉa đuôi .PA hoặc nhóm vỉa PA sụt lún; bùn moong theo nhóm vỉa / nơi nhận tải " +
    "\"xử lý bùn moong\" (tính cả chuyến khai sản phẩm Đất công nghệ); đá băng tải và bùn moong tính vào đất SX, không vào đất công nghệ; PCMB theo nhóm vỉa / chủng loại hàng có chữ PCMB; đá loại = sản phẩm Dat_TCN (xít loại từ NK / từ SPNT).",
  signers: SIGN_NT,
};

/** B2 (CT CKCĐ) mục 2 — Các chỉ tiêu thực hiện: Đất đá (đất SX, trong đó đổ bunke, PA xử lý trụ sạt, đất công nghệ), Than sản xuất. */
const SPEC_B2_CT: CrossSpec = {
  id: "KT-B2-CT",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN — CÁC CHỈ TIÊU THỰC HIỆN",
  rowLabel: "Nội dung",
  rowDim: "unloadingPoint",
  splitClass: true,
  colDim: "product",
  extraDims: KIND_DIMS,
  measures: ["surveyM3", "surveyTon"],
  derive: { qty: qty("surveyM3", "surveyTon") },
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  sectionOf: (l) =>
    prodOf(l) === "Dat_SX" || prodOf(l) === "Dat_CN" ? sortKey(1, "1", "Đất đá (m3)") : prodOf(l) === "Than_SX" ? sortKey(2, "2", "Than sản xuất (tấn)") : null,
  sectionsOnly: true,
  notes: {
    [`section:${sortKey(1, "1", "Đất đá (m3)")}`]: [
      { no: "1.1", label: "Đất sản xuất", pick: (l) => isSxLikeLine(l) && !isPaSutLunLine(l) },
      { label: "- Công ty bốc xúc", pick: NONE },
      { label: "- Thuê ngoài bốc xúc", pick: NONE },
      { label: "Trong đó khối lượng đất đá đổ bunke", pick: (l) => isSxLikeLine(l) && !isPaSutLunLine(l) && /bunke/.test(foldVi(l.row)) },
      { no: "1.2", label: "Đất PA xử lý trụ sạt", pick: (l) => prodOf(l) === "Dat_SX" && isPaSutLunLine(l) },
      { no: "1.3", label: "Đất công nghệ", pick: isCnLine },
    ],
  },
  totalLabel: "Tổng cộng",
  columns: () => [
    col("Sản lượng", "", "Ngày thường", NONE, "qty", 1),
    col("Sản lượng", "", "Ngày lễ", NONE, "qty", 1),
    col("Sản lượng", "", "Tổng cộng", () => true, "qty", 1),
    col("Ghi chú", "", "", NONE, "qty", 0),
  ],
  footnote:
    "Ngày thường / ngày lễ và Công ty / thuê ngoài bốc xúc chưa có trường riêng trong Thống kê (để trống). Đổ bunke theo nơi dỡ tải có chữ \"bunke\". Đất SX gồm cả chuyến đá băng tải và xử lý bùn moong (khai sản phẩm Đất công nghệ — chủ dự án chốt 2026-12-21).",
  signers: SIGN_NT,
};

/** B2 (CT CKCĐ) mục 3 — Sản lượng nghiệm thu theo máy xúc. */
const SPEC_B2_MX: CrossSpec = {
  ...SPEC_B1,
  id: "KT-B2-MX",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN — SẢN LƯỢNG NGHIỆM THU",
  preamble: undefined,
  daily: false,
  columns: () => [
    col(NT, "Đất sản xuất (m3)", "", (l) => isSxLikeLine(l) && !isPaSutLunLine(l) && !isBunMoongLine(l), "surveyM3", 1),
    col(NT, "PA Bùn moong (m3)", "", (l) => isEarthLine(l) && prodOf(l) !== "Dat_TCN" && isBunMoongLine(l), "surveyM3", 1),
    col(NT, "Đất P.A (m3)", "", (l) => isProd("Dat_SX")(l) && isPaSutLunLine(l), "surveyM3", 1),
    col(NT, "Đất công nghệ PCMB (m3)", "", isCnLine, "surveyM3", 1),
    col(NT, "Đá NK loại từ nhà sàng (m3)", "", (l) => isProd("Dat_TCN")(l) && isFromNkLine(l), "surveyM3", 1),
    col(NT, "Đá loại từ ĐĐLT (m3)", "", (l) => isProd("Dat_TCN")(l) && !isFromNkLine(l), "surveyM3", 1),
    col(NT, "V/c công nghệ (tấn)", "", isProd("Than_CN"), "surveyTon", 1),
  ],
  footnote: "Chọn đơn vị xúc CKCĐ ở đầu trang. PA bùn moong theo nhóm vỉa / nơi nhận tải \"xử lý bùn moong\"; Đất P.A = vỉa đuôi .PA hoặc nhóm vỉa PA sụt lún.",
};

/** Mẫu 03A-PXVT-KT — Báo cáo sản lượng ngày: nhóm = ca, dòng = số xe; cột = từng tuyến (chủng loại hàng, vỉa, tầng, máy xúc, nơi đổ, cung độ) × số chuyến, rồi Tổng đất / Tổng than. */
const SPEC_03A: CrossSpec = {
  id: "KT-03A",
  formCode: "MẪU 03A-PXVT-KT",
  title: "BÁO CÁO SẢN LƯỢNG NGÀY",
  rowLabel: "Số xe",
  groupDim: "shift",
  rowDim: "vehicle",
  splitClass: true,
  colDim: "cargoType",
  extraDims: ["loadingPoint", "loadFloor", "routeLiftM", "excavator", "unloadingPoint", "routeKm"],
  measures: ["tripCount", "surveyM3", "surveyTon", "surveyTkm"],
  derive: { qty: qty("surveyM3", "surveyTon") },
  labelOf: (k, v) => (k === "group" ? `Ca ${v}` : v),
  // mẫu giấy 03A (2026-12-21): xe của ca rồi "Cộng ca"; cuối biểu "Cộng cả ngày" 3 dòng Chuyến / M3 đất, tấn than / Tkm cho từng cột tuyến
  groupTotalAfter: true,
  totalLabel: "Cộng cả ngày — Chuyến",
  footer: [
    { label: "Cộng cả ngày — M3 đất, tấn than", measure: (c) => (c.tag === "route" ? "qty" : null) },
    { label: "Cộng cả ngày — Tkm", measure: (c) => (c.tag === "route" ? "surveyTkm" : null) },
  ],
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  daily: true,
  // 2026-12-20: cả tháng = hàng nghìn cột tuyến × hàng trăm dòng xe → trình duyệt treo; mẫu giấy là báo cáo NGÀY
  dayOnly: true,
  excavatorSummary: true,
  columns: (_cols, lines) => {
    // khoá tuyến tính một lần mỗi dòng: mỗi cột so khoá với mọi dòng, ghép chuỗi lại mỗi lần là quá chậm
    const memo = new WeakMap<CrossLine, string>();
    const keyOf = (l: CrossLine) => {
      let k = memo.get(l);
      if (k === undefined) memo.set(l, (k = [l.col, l.x?.loadingPoint, l.x?.loadFloor, l.x?.routeLiftM, l.x?.excavator, l.x?.unloadingPoint, l.x?.routeKm].join("\u0001")));
      return k;
    };
    const routes = new Map<string, CrossLine>();
    for (const l of lines) if (!routes.has(keyOf(l))) routes.set(keyOf(l), l);
    const sorted = [...routes.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi", { numeric: true }));
    // tiêu đề cột theo thứ tự dòng của mẫu: vỉa xúc, tầng xúc, chiều cao nâng tải, máy xúc, nơi đổ tải, cung độ
    const routeCols = sorted.map(([k, l]) => ({
      ...col(
        l.col || blankLabel("cargoType"),
        [`Vỉa ${l.x?.loadingPoint || "—"}`, `Tầng ${l.x?.loadFloor || "—"}`, `Nâng tải ${l.x?.routeLiftM || "—"} m`, `Máy ${l.x?.excavator || "—"}`, `→ ${l.x?.unloadingPoint || "—"}`, `${l.x?.routeKm || "—"} km`].join("\n"),
        "",
        (x) => keyOf(x) === k,
        "tripCount",
        0,
      ),
      tag: "route",
    }));
    return [
      ...routeCols,
      col("TỔNG ĐẤT", "", "Số chuyến", isEarth, "tripCount", 0),
      col("TỔNG ĐẤT", "", "M3", isEarth, "surveyM3", 1),
      col("TỔNG ĐẤT", "", "Tkm", isEarth, "surveyTkm", 0),
      col("TỔNG THAN", "", "Số chuyến", isCoal, "tripCount", 0),
      col("TỔNG THAN", "", "Tấn", isCoal, "surveyTon", 1),
      col("TỔNG THAN", "", "Tkm", isCoal, "surveyTkm", 0),
    ];
  },
  footnote: "Mỗi cột tuyến là số chuyến trong ca của từng xe. Cộng cả ngày: số chuyến, M3 đất (tấn than) và Tkm của từng tuyến. Báo cáo lập theo ngày, gửi phòng Kế toán (Tổ thống kê) trước 13h00 hàng ngày.",
  signers: ["Người lập biểu", "Quản đốc"],
};

/**
 * Cột 4a của mẫu 04A / 04B (chủ dự án gửi Excel VT1-STK / VT1-STĐ 2026-12-27): cột Đất đá và Than xếp THEO GIÁ TRỊ CỘT 4a của chuyến
 * (trường phụ clh4a — máy chủ suy ra từ CLH mẫu 4a của chủng loại hàng và Mã vỉa của nhóm vỉa).
 */
const PXVT04_EARTH: [string, string][] = [
  ["Dat HSB", "Đất HSB"], ["Bun SX", "Bùn sản xuất"], ["Dat.CN", "Đất công nghệ"], ["Bun CN", "Bùn công nghệ"], ["Dat.thai", "Đất thải"],
  ["D.uot", "Đất ướt"], ["D.uot CN", "Đất ướt CN"], ["PA", "Đất PA 513"], ["D.troi", "Đất đá trôi"], ["D.troiCn", "Đất đá trôi CN"],
  ["PCMB", "Đất CN PCMB"], ["KPMB", "Đất KPMB"], ["daxit", "Đá loại từ nhà sàng"],
];
const PXVT04_COAL: [string, string][] = [["ThanSX", "Than nguyên khai sản xuất"], ["ThanCN", "Than công nghệ (CB, CT,… kho than)"]];
/** Chuyến có 4a bằng giá trị này (không phân biệt hoa thường / dấu). */
export const is4aLine = (v: string) => {
  const want = foldVi(v).trim();
  return (l: CrossLine) => foldVi(l.x?.clh4a).trim() === want;
};

/**
 * Mẫu 04A-PXVT-KT (số thống kê) / 04B-PXVT (số trắc địa) — Tổng hợp nghiệm thu sản lượng, dựng lại theo Excel chủ dự án 2026-12-27:
 * dòng = số xe (nhóm theo chủng loại xe), lọc theo từng PXVT; cột Đất đá theo giá trị 4a (m3, tấn, Tkm), Tổng đất, Than SX / Than CN
 * (tấn, Tkm), Tổng tấn, Tổng Tkm, Cung độ BQ.
 */
function pxvt04Spec(survey: boolean): CrossSpec {
  const [m3, ton, tkm] = survey ? ["surveyM3", "surveyTon", "surveyTkm"] : ["totalM3", "totalTon", "totalTkm"];
  return {
    id: survey ? "04B" : "KT-04A",
    formCode: survey ? "Mẫu 04B" : "Mẫu 04A",
    title: survey ? "BÁO CÁO KHỐI LƯỢNG NGHIỆM THU VẬN CHUYỂN - SỐ TRẮC ĐỊA" : "BÁO CÁO KHỐI LƯỢNG VẬN CHUYỂN - SỐ THỐNG KÊ",
    rowLabel: "Số xe",
    groupDim: "vehicleType",
    rowDim: "vehicle",
    splitClass: true,
    colDim: "product",
    extraDims: ["clh4a"],
    measures: [m3, ton, tkm],
    labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    totalLabel: "TỔNG CỘNG",
    columns: () => {
      const triple3 = (h1: string, h2: string, pick: (l: CrossLine) => boolean) => [
        col(h1, h2, "m3", pick, m3, 1),
        col(h1, h2, "tấn", pick, ton, 1),
        col(h1, h2, "Tkm", pick, tkm, 0),
      ];
      const pair = (h1: string, h2: string, pick: (l: CrossLine) => boolean) => [col(h1, h2, "Tấn", pick, ton, 1), col(h1, h2, "Tkm", pick, tkm, 0)];
      return [
        ...PXVT04_EARTH.flatMap(([v, name]) => triple3("Đất đá", name, is4aLine(v))),
        ...triple3("Đất đá", "Tổng đất", isEarth),
        ...PXVT04_COAL.flatMap(([v, name]) => pair(name, "", is4aLine(v))),
        col("Tổng tấn", "", "", () => true, ton, 1),
        col("Tổng Tkm", "", "", () => true, tkm, 0),
        col("Cung độ BQ (km)", "", "", () => true, [tkm, ton], 2),
      ];
    },
    footnote:
      "Cột theo giá trị cột 4a của chuyến (4a = CLH mẫu 4a của chủng loại hàng, đổi theo Mã vỉa của nhóm vỉa: PCMB, KPMB, PA, daxit, Dat.dbtb). " +
      "Chuyến có 4a ngoài các cột trên vẫn nằm trong Tổng đất / Tổng tấn / Tổng Tkm. Cung độ BQ = Tkm ÷ tấn. Chưa có cột Ca xe (Thống kê chưa tách ca xe theo xe).",
    signers: ["Người lập biểu", "Quản đốc", "Đại diện các tổ xe"],
  };
}

/** B3 / B5 — Biên bản nghiệm thu khối lượng PXVT: dòng = chủng loại xe; Đất (m3, thể trọng, cung độ, Tkm), Than (tấn, cung độ, Tkm). */
const SPEC_NT_PXVT: CrossSpec = {
  id: "KT-NT-PXVT",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG VẬN CHUYỂN",
  rowLabel: "Chủng loại xe",
  rowDim: "vehicleType",
  splitClass: true,
  colDim: "product",
  measures: ["tripCount", "surveyM3", "surveyTon", "surveyTkm"],
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => [
    col("Thực hiện", "Vận chuyển đất", "M3", isEarth, "surveyM3", 1),
    col("Thực hiện", "Vận chuyển đất", "Thể trọng", isEarth, ["surveyTon", "surveyM3"], 3),
    col("Thực hiện", "Vận chuyển đất", "Cung độ", isEarth, ["surveyTkm", "surveyTon"], 3),
    col("Thực hiện", "Vận chuyển đất", "TKM", isEarth, "surveyTkm", 0),
    col("Thực hiện", "Vận chuyển than", "Tấn", isCoal, "surveyTon", 1),
    col("Thực hiện", "Vận chuyển than", "Cung độ", isCoal, ["surveyTkm", "surveyTon"], 3),
    col("Thực hiện", "Vận chuyển than", "TKM", isCoal, "surveyTkm", 0),
    col("Tổng TKM", "", "", () => true, "surveyTkm", 0),
    col("Số chuyến", "", "", () => true, "tripCount", 0),
  ],
  footnote: "Thể trọng = tấn ÷ m3; cung độ = Tkm ÷ tấn.",
  signers: SIGN_PX,
};

/** Cột Kế hoạch (để trống) / Thực hiện / So sánh (để trống) của biên bản nghiệm thu PXVT (mẫu B3, 2026-12-21). */
const ntPxvtColumns = (): CrossColumn[] => [
  col(PLAN, "", "M3 đất, tấn than", NONE, "qty", 1),
  col(PLAN, "", "Cung độ", NONE, ["surveyTkm", "surveyTon"], 3),
  col(PLAN, "", "TKM", NONE, "surveyTkm", 0),
  col("Thực hiện", "", "M3 đất, tấn than", () => true, "qty", 1),
  col("Thực hiện", "", "Thể trọng", isEarthLine, ["surveyTon", "surveyM3"], 3),
  col("Thực hiện", "", "Cung độ", () => true, ["surveyTkm", "surveyTon"], 3),
  col("Thực hiện", "", "TKM", () => true, "surveyTkm", 0),
  col("So sánh (%)", "", "Sản lượng", NONE, "qty", 1),
  col("So sánh (%)", "", "Tkm", NONE, "surveyTkm", 1),
];
const isMangGaLine = (l: CrossLine) => /mang\s*ga|tuyen\s*4/.test(foldVi(`${l.x?.unloadingPoint ?? ""} ${l.x?.loadingPoint ?? ""} ${l.x?.cargoType ?? ""}`));
const B3_ROW = {
  cbsx: sortKey(1, "1", "Tổng đất CBSX"),
  cn: sortKey(2, "2", "Đất công nghệ"),
  pcmb: sortKey(3, "3", "Đất CN PCMB"),
  pa: sortKey(4, "4", "PA xử lý sụt lún"),
  sang: sortKey(5, "5", "Đá NK loại từ nhà sàng"),
  nk: sortKey(1, "1", "Than nguyên khai vỉa"),
  cam: sortKey(2, "2", "Than cám các loại (công nghệ…)"),
  mang: sortKey(3, "3", "Vận chuyển máng ga + tuyến 4"),
  ddlt: sortKey(1, "1", "Đá loại từ ĐĐLT"),
  nkcn: sortKey(2, "2", "Đá loại từ NK v/c công nghệ"),
};
const B3_SEC = { dat: sortKey(1, "I", "Vận chuyển đất đá"), than: sortKey(2, "II", "Vận chuyển than + chuyển tải CN"), da: sortKey(3, "III", "Vận chuyển đá loại + xúc dọn") };
function b3Row(l: CrossLine): { sec: string; row: string } | null {
  const p = prodOf(l);
  if (p === "Than_SX") return { sec: B3_SEC.than, row: B3_ROW.nk };
  if (p === "Than_CN") return { sec: B3_SEC.than, row: isMangGaLine(l) ? B3_ROW.mang : B3_ROW.cam };
  if (p === "Dat_TCN") {
    if (isFromNkLine(l) && isAtScreenLine(l)) return { sec: B3_SEC.dat, row: B3_ROW.sang };
    return { sec: B3_SEC.da, row: isFromNkLine(l) ? B3_ROW.nkcn : B3_ROW.ddlt };
  }
  if (!isEarthLine(l)) return null;
  if (isPcmbLine(l)) return { sec: B3_SEC.dat, row: B3_ROW.pcmb };
  if (isCnLine(l)) return { sec: B3_SEC.dat, row: B3_ROW.cn };
  if (isPaSutLunLine(l)) return { sec: B3_SEC.dat, row: B3_ROW.pa };
  return { sec: B3_SEC.dat, row: B3_ROW.cbsx };
}

/** B3 phần A — Biên bản nghiệm thu khối lượng PXVT: chỉ tiêu sản lượng (vận chuyển đất đá / than + chuyển tải CN / đá loại + xúc dọn). */
const SPEC_B3A: CrossSpec = {
  id: "KT-B3A",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN — A. CHỈ TIÊU SẢN LƯỢNG",
  rowLabel: "Chỉ tiêu",
  rowDim: "cargoType",
  splitClass: true,
  colDim: "product",
  extraDims: ["loadingPoint", "seamGroup", "unloadingPoint", "cargoTtlCode"],
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  derive: { qty: qty("surveyM3", "surveyTon") },
  // chủng loại hàng là dòng gốc (rowDim) và bị rowOf thay bằng chỉ tiêu → chép sang trường phụ trước (sectionOf chạy trước rowOf)
  sectionOf: (l) => {
    l.x = { ...l.x, cargoType: l.row };
    return b3Row(l)?.sec ?? null;
  },
  rowOf: (l) => b3Row(l)?.row ?? null,
  notes: {
    [`row:${B3_ROW.cbsx}`]: [
      { label: "- Đất bóc hệ số", pick: (l) => !isBunkerLine(l) && earthKind(l) !== "bun" && !isBunMoongLine(l) },
      { label: "   Trong đó (Đất đá lẫn trong than N.khai)", pick: isDdltLine },
      { label: "- V/c đất đá quá cỡ từ Bunke ra bãi thải", pick: isBunkerLine },
      { label: "- V/c đất đá đổ bồi trộn bùn (xử lý bùn moong)", pick: (l) => earthKind(l) === "bun" || isBunMoongLine(l) },
    ],
  },
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  totalFirst: true,
  preamble: NT_PREAMBLE,
  columns: ntPxvtColumns,
  footnote:
    "Kế hoạch QĐ 8701 và So sánh chưa có trong Thống kê (để trống). Đá NK loại từ nhà sàng = xít loại từ NK nhận tải ở Sàng 1, 2B, 3.CS; ở nơi khác là đá loại từ NK v/c công nghệ. " +
    "Máng ga + tuyến 4 theo tên nơi nhận / dỡ tải. Thể trọng = tấn ÷ m3, cung độ = Tkm ÷ tấn.",
  signers: SIGN_NT,
};

/** B3 phần B — Khối lượng vận chuyển theo chủng loại thiết bị: I. Vận chuyển đất đá, II. Vận chuyển than + chuyển tải CN; dòng = chủng loại xe (loại A/B/C). */
const SPEC_B3B: CrossSpec = {
  id: "KT-B3B",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN — B. KHỐI LƯỢNG VẬN CHUYỂN THEO CHỦNG LOẠI THIẾT BỊ",
  rowLabel: "Chỉ tiêu",
  rowDim: "vehicleType",
  splitClass: true,
  colDim: "product",
  extraDims: ["vehicleRank"],
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  derive: { qty: qty("surveyM3", "surveyTon") },
  sectionOf: (l) => (isEarth(l) ? sortKey(1, "I", "Vận chuyển đất đá") : sortKey(2, "II", "Vận chuyển than + chuyển tải CN")),
  rowOf: (l) => {
    const r = (l.x?.vehicleRank ?? "").trim().charAt(0).toUpperCase();
    return l.row ? `${l.row}${r ? ` (loại ${r})` : ""}` : "";
  },
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  totalFirst: true,
  totalLabel: "Tổng cộng KLVC",
  // mẫu giấy B3 phần B không có cột Thể trọng (chỉ M3/tấn, cung độ, TKM)
  columns: () => ntPxvtColumns().filter((c) => c.h3 !== "Thể trọng"),
  footnote: "Loại xe = chữ đầu của hạng xe (C1, C2 → C). Kế hoạch QĐ 8701 và So sánh chưa có trong Thống kê (để trống).",
  signers: SIGN_NT,
};

/** Mục của Bản thanh toán B4 (mẫu giấy PXVT4 T10/2026). */
function b4Section(l: CrossLine): string | null {
  const p = prodOf(l);
  if (p.startsWith("Than") || l.cls === "Than") return sortKey(2, "II", "V/c than");
  const k = earthKind(l);
  if (!k) return null;
  if (k === "dasang") return isFromNkLine(l) && isAtScreenLine(l) ? sortKey(5, "V", "Đá loại nhà sàng (xít loại từ NK)") : sortKey(6, "VI", "Đá xít");
  if (k === "uot") return sortKey(3, "III", "Đất ướt");
  if (k === "bun") return sortKey(4, "IV", "Bùn + đất xử lý bùn");
  if (k === "thai") return sortKey(8, "VIII", "Đất thải");
  if (k === "sx" && isDdltLine(l)) return sortKey(7, "VII", "Tổng ĐĐLT từ vỉa");
  return sortKey(1, "I", "V/c đất nguyên khối");
}

/**
 * B4 — Bản thanh toán sản lượng than - đất PXVT: đúng mẫu giấy 2026-12-21 — cột Tổng trước, rồi từng loại xe theo hạng, xe Roda riêng
 * ("HD785-7_C - Roda") × (C.độ BQ, Sản lượng M3 / tấn, TKm); dòng theo mục I–VIII của mẫu, dưới mỗi mục là từng chủng loại hàng.
 */
const SPEC_B4: CrossSpec = {
  id: "KT-B4",
  formCode: "",
  title: "BẢN THANH TOÁN SẢN LƯỢNG THAN - ĐẤT",
  rowLabel: "Các chỉ tiêu",
  rowDim: "cargoType",
  splitClass: true,
  colDim: "vehicleType",
  extraDims: ["vehicleRank", "loadLevel", "product", "loadingPoint", "seamGroup", "cargoTtlCode"],
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  derive: { qty: qty("surveyM3", "surveyTon") },
  sectionOf: (l) => b4Section({ ...l, x: { ...l.x, cargoType: l.row } }),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  totalLabel: "Cộng",
  columns: (_cols, lines) => {
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "C.độ BQ (Km)", pick, ["surveyTkm", "surveyTon"], 3),
      col(h1, "", "Sản lượng (M3, Tấn)", pick, "qty", 1),
      col(h1, "", "TKm", pick, "surveyTkm", 0),
    ];
    return [...block("Tổng", () => true), ...vehicleColKeys(lines).flatMap((k) => block(k || blankLabel("vehicleType"), (l) => vehicleColKey(l) === k))];
  },
  footnote: "Sản lượng: đất m3, than tấn (dòng mục / Cộng cộng cả hai). Cột xe = chủng loại + hạng, chuyến chở Roda tách cột riêng. C.độ BQ = Tkm ÷ tấn.",
  signers: ["Người lập biểu", "P. Trắc địa địa chất", "Quản đốc", "P.P KTTCTK"],
};

/** B17 — Biên bản nghiệm thu nhiên liệu PXVT theo số xe: sản lượng (đất, than), tổng Tkm, NLĐM theo QĐ 1828 và NLĐM hiện hành. */
const SPEC_B17: CrossSpec = {
  id: "KT-B17",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU NHIÊN LIỆU",
  rowLabel: "Số xe",
  groupDim: "vehicleType",
  rowDim: "vehicle",
  splitClass: true,
  colDim: "product",
  measures: ["surveyM3", "surveyTon", "surveyTkm", "fuelTotalBeforeAdjustment", "fuelCurrentNorm"],
  labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => [
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "C.độ", isEarth, ["surveyTkm", "surveyTon"], 3),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "M3", isEarth, "surveyM3", 1),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "Tkm", isEarth, "surveyTkm", 0),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "C.độ", isCoal, ["surveyTkm", "surveyTon"], 3),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "Tấn than", isCoal, "surveyTon", 1),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "Tkm", isCoal, "surveyTkm", 0),
    col("TỔNG Tkm", "", "", () => true, "surveyTkm", 0),
    col("Dầu ga đoan (lít)", "", "Tổng NLĐM (QĐ 1828, 27/02/2025)", () => true, "fuelTotalBeforeAdjustment", 0),
    col("Dầu ga đoan (lít)", "", "Tổng NLĐM hiện hành", () => true, "fuelCurrentNorm", 0),
  ],
  signers: ["Người lập biểu", "Phòng KT", "Phòng Vật tư", "Phòng CV", "Quản đốc"],
};

/** B18 — Báo cáo sản lượng vận chuyển nội bộ theo PXVT theo ngày. */
const SPEC_B18: CrossSpec = {
  id: "KT-B18",
  formCode: "",
  title: "BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN NỘI BỘ THEO PHÂN XƯỞNG VẬN TẢI",
  rowLabel: "Ngày",
  rowDim: "day",
  splitClass: true,
  colDim: "product",
  extraDims: ["unloadingPoint", "cargoType"],
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => {
    const sx = prod("Dat_SX");
    const spnt = (l: CrossLine) => sx(l) && isSpntLine(l);
    const bt = (l: CrossLine) => sx(l) && !isSpntLine(l) && isConveyorLine(l);
    const bai = (l: CrossLine) => sx(l) && !isSpntLine(l) && !isConveyorLine(l);
    const dat = (l: CrossLine) => l.col === "Dat_SX" || l.col === "Dat_CN";
    return [
      ...triple("ĐẤT SX", "Đất SX + SPNT", sx, false, true),
      ...triple("ĐẤT SX", "Tr.đó đổ băng tải", bt, false, true),
      ...triple("ĐẤT SX", "Tr.đó đổ bãi thải", bai, false, true),
      ...triple("ĐẤT SX", "Tr.đó SPNT", spnt, false, true),
      ...triple("ĐẤT CN", "", prod("Dat_CN"), false, true),
      ...triple("TỔNG ĐẤT (SX+CN)", "", dat, false),
      ...triple("THAN", "Tổng than SX + CN", isCoal, true),
      ...triple("THAN", "Than SX Cao Sơn", prod("Than_SX"), true),
      ...triple("THAN", "Than CN", prod("Than_CN"), true),
    ];
  },
  footnote: "CĐ = Tkm ÷ tấn. SPNT theo chủng loại hàng có chữ \"SPNT\"; băng tải theo nơi dỡ tải. Đất vận chuyển nội bộ (TCN) không cộng vào biểu này.",
  signers: ["Người lập biểu", "Phòng ĐKSX", "Quản đốc"],
};

/** B20 — Tổng hợp đất theo ngày (bao gồm / không có đất PA). */
function b20Spec(withPa: boolean): CrossSpec {
  const keep = (l: CrossLine) => withPa || !isPaLine(l);
  return {
    id: withPa ? "KT-B20" : "KT-B20-NOPA",
    formCode: "",
    title: "TỔNG HỢP ĐẤT THEO NGÀY",
    rowLabel: "Ngày",
    rowDim: "day",
    colDim: "product",
    extraDims: ["unloadingPoint", "cargoType", "loadingPoint"],
    measures: ["surveyM3", "surveyTon", "surveyTkm"],
    fixedFilters: { class: ["Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    columns: () => {
      const sx = (l: CrossLine) => keep(l) && l.col === "Dat_SX";
      const ddlt = (l: CrossLine) => sx(l) && isDdltLine(l);
      const bt = (l: CrossLine) => sx(l) && !isDdltLine(l) && isConveyorLine(l);
      const bai = (l: CrossLine) => sx(l) && !isDdltLine(l) && !isConveyorLine(l);
      const cn = (l: CrossLine) => keep(l) && l.col === "Dat_CN";
      return [
        ...triple("ĐẤT SX", "Đất SX + ĐĐLT", sx, false),
        ...triple("ĐẤT SX", "Trong đó: đổ băng tải", bt, false),
        ...triple("ĐẤT SX", "Trong đó: đổ bãi thải", bai, false),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "m3", ddlt, "surveyM3", 1),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "Tấn", ddlt, "surveyTon", 1),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "Tkm", ddlt, "surveyTkm", 0),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "CĐ", ddlt, ["surveyTkm", "surveyTon"], 3),
        ...triple("ĐẤT CN", "", cn, false),
        ...triple("TỔNG ĐẤT (SX+CN)", "", (l) => sx(l) || cn(l), false),
      ];
    },
    footnote: `${withPa ? "Bao gồm cả đất PA." : "Không có đất PA (bỏ các vỉa có đuôi .PA)."} CĐ = Tkm ÷ tấn; ĐĐLT theo chủng loại hàng "Đất đá lẫn than".`,
    signers: ["Người lập biểu", "Phòng ĐKSX"],
  };
}

/** Biểu 4A (trang chi tiết) — từng xe theo CHỦNG LOẠI HÀNG (đất nổ mìn, đất thải, bùn, đất ướt, đá sàng…): M3 / Tấn, Tkm; tổng đất, tổng Tkm, CĐBQ. */
const SPEC_04A_CT: CrossSpec = {
  id: "KT-04A-CT",
  formCode: "Phụ lục 01: Mẫu 04A-PXVT-KT",
  title: "TỔNG HỢP NGHIỆM THU SẢN LƯỢNG THEO CHỦNG LOẠI HÀNG (SỐ THỐNG KÊ)",
  rowLabel: "Số xe",
  groupDim: "vehicleType",
  rowDim: "vehicle",
  splitClass: true,
  colDim: "cargoType",
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const out: CrossColumn[] = [];
    for (const c of cols.filter((x) => x.cls === "Đất")) {
      const pick = (l: CrossLine) => isEarth(l) && l.col === c.col;
      out.push(col("ĐẤT ĐÁ", c.col || blankLabel("cargoType"), "M3", pick, "surveyM3", 1), col("ĐẤT ĐÁ", c.col || blankLabel("cargoType"), "Tkm", pick, "surveyTkm", 0));
    }
    out.push(col("ĐẤT ĐÁ", "Tổng đất", "M3", isEarth, "surveyM3", 1), col("ĐẤT ĐÁ", "Tổng đất", "Tkm", isEarth, "surveyTkm", 0));
    for (const c of cols.filter((x) => x.cls === "Than")) {
      const pick = (l: CrossLine) => isCoal(l) && l.col === c.col;
      out.push(col("THAN", c.col || blankLabel("cargoType"), "Tấn", pick, "surveyTon", 1), col("THAN", c.col || blankLabel("cargoType"), "Tkm", pick, "surveyTkm", 0));
    }
    out.push(col("Tổng Tkm", "", "", () => true, "surveyTkm", 0), col("Cung độ BQ (km)", "", "", () => true, ["surveyTkm", "surveyTon"], 2));
    return out;
  },
  footnote: "Mỗi cột là một chủng loại hàng có chuyến đã duyệt trong kỳ. Cung độ BQ = Tkm ÷ tấn.",
  signers: ["Người lập biểu", "Quản đốc", "Đại diện các tổ xe"],
};

/** Biểu 5A / 6A theo CHỦNG LOẠI HÀNG: nhóm = chủng loại hàng, dòng = máy xúc; cột = chủng loại xe × (Chuyến, m3 | Tấn, Tkm) + Tổng. */
function pxvtCargoSpec(coal: boolean): CrossSpec {
  const vol = coal ? "surveyTon" : "surveyM3";
  const volLabel = coal ? "Tấn" : "m3";
  return {
    id: coal ? "KT-6A-CT" : "KT-5A-CT",
    formCode: coal ? "Biểu 6A (Mẫu 6a)" : "Biểu 5A (Mẫu 5a)",
    title: coal ? "BÁO CÁO SẢN LƯỢNG THAN - SỐ THỐNG KÊ" : "BÁO CÁO SẢN LƯỢNG ĐẤT - SỐ THỐNG KÊ",
    rowLabel: "Máy xúc",
    groupDim: "cargoType",
    rowDim: "excavator",
    colDim: "vehicleType",
    extraDims: ["vehicleRank", "loadLevel"],
    measures: ["tripCount", vol, "surveyTkm"],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    columns: vehicleBlocks(volLabel, vol),
    footnote: "Nhóm dòng theo từng chủng loại hàng (bản đúng mẫu giấy là biểu bên cạnh). Cột xe = chủng loại + hạng, chuyến chở Roda tách cột riêng.",
    signers: ["Phòng KTTCTK", "TK.TH", "Quản đốc"],
  };
}

/** Cột mẫu 5a / 6a: từng loại xe theo hạng, xe Roda riêng ("CAT777E_C - Roda") × (Chuyến, m3 | Tấn, Tkm), rồi TỔNG. */
function vehicleBlocks(volLabel: string, vol: string): CrossSpec["columns"] {
  return (_cols, lines) => {
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "Chuyến", pick, "tripCount", 0),
      col(h1, "", volLabel, pick, vol, 1),
      col(h1, "", "Tkm", pick, "surveyTkm", 0),
    ];
    return [...vehicleColKeys(lines).flatMap((k) => block(k || blankLabel("vehicleType"), (l) => vehicleColKey(l) === k)), ...block("TỔNG", () => true)];
  };
}

const G5 = {
  spnt: sortKey(1, "1", "SPNT từ vỉa"),
  cbsx: sortKey(2, "2", "Đất CBSX"),
  cn: sortKey(3, "3", "Đất CN"),
  pcmb: sortKey(4, "4", "Đất PCMB"),
  xitNk: sortKey(1, "1", "Xít loại từ NK"),
  xitSpnt: sortKey(2, "2", "Xít loại từ SPNT, ĐĐLT"),
};
/**
 * Mẫu 5a / 6a PXVT — Báo cáo sản lượng đất / than, số thống kê: đúng mẫu giấy 2026-12-21. 5a: Tổng cộng; A. Vận chuyển đất (1 SPNT từ vỉa,
 * 2 Đất CBSX — trong đó bùn trộn, bùn chặn —, 3 Đất CN, 4 Đất PCMB); B. Vận chuyển đá xít (xít loại từ NK…); dưới mỗi nhóm là từng máy xúc.
 * 6a: Tổng than; I. Than nguyên khai sản xuất, II. Than công nghệ. Cột = loại xe theo hạng, xe Roda riêng, TỔNG.
 */
function pxvt5Spec(coal: boolean): CrossSpec {
  const vol = coal ? "surveyTon" : "surveyM3";
  return {
    id: coal ? "6A" : "5A",
    formCode: coal ? "Mẫu 6a" : "Mẫu 5a",
    title: coal ? "BÁO CÁO SẢN LƯỢNG THAN - SỐ THỐNG KÊ" : "BÁO CÁO SẢN LƯỢNG ĐẤT - SỐ THỐNG KÊ",
    rowLabel: "Máy xúc",
    rowDim: "excavator",
    colDim: "vehicleType",
    extraDims: ["vehicleRank", "loadLevel", "product", ...KIND_DIMS],
    measures: ["tripCount", vol, "surveyTkm"],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    totalLabel: coal ? "Tổng than" : "Tổng cộng",
    sectionOf: coal ? undefined : (l) => (earthKind(l) === "dasang" ? sortKey(2, "B", "Vận chuyển đá xít") : sortKey(1, "A", "Vận chuyển đất")),
    groupOf: (l) => {
      if (coal) return prodOf(l) === "Than_SX" ? sortKey(1, "I", "Than nguyên khai sản xuất") : sortKey(2, "II", "Than công nghệ");
      const k = earthKind(l);
      if (k === "dasang") return isFromNkLine(l) ? G5.xitNk : G5.xitSpnt;
      if (k === "pcmb") return G5.pcmb;
      if (k === "cn") return G5.cn;
      if (k === "sx" && (isDdltLine(l) || isSpntLine(l))) return G5.spnt;
      return G5.cbsx;
    },
    notes: coal
      ? undefined
      : {
          [`group:${G5.cbsx}`]: [
            { label: "* Trong đó: Bùn trộn", pick: (l) => cargoOf(l).startsWith("bun") && cargoOf(l).includes("tron") },
            { label: "* Trong đó: Bùn chặn", pick: (l) => cargoOf(l).startsWith("bun") && cargoOf(l).includes("chan") },
          ],
        },
    columns: vehicleBlocks(coal ? "Tấn" : "m3", vol),
    footnote: coal
      ? "Cột xe = chủng loại + hạng (C1, C2 → C), chuyến chở Roda tách cột riêng."
      : "SPNT từ vỉa = đất đá lẫn than vỉa; Đất CBSX = đất sản xuất, đất thải, bùn, đất ướt, cả đá băng tải và xử lý bùn moong; Đất CN / PCMB theo sản phẩm Dat_CN và nhóm vỉa PCMB; " +
        "đá xít = sản phẩm Dat_TCN. Cột xe = chủng loại + hạng, chuyến chở Roda tách cột riêng.",
    signers: ["Phòng KTTCTK", "TK.TH", "Quản đốc"],
  };
}

/** Biểu 7B (Mẫu 07B-CKCĐ-KT) — tổng hợp khối lượng xúc đất tháng: dòng = ngày; cột = từng máy xúc × (Chuyến, m3 đất, tấn than), Tổng, số trắc địa. */
const SPEC_7B: CrossSpec = {
  id: "KT-7B",
  formCode: "MẪU 07B-CKCĐ-KT",
  title: "BIỂU TỔNG HỢP KHỐI LƯỢNG XÚC ĐẤT",
  rowLabel: "Ngày",
  rowDim: "day",
  splitClass: true,
  colDim: "excavator",
  measures: ["tripCount", "totalM3", "totalTon", "surveyM3", "surveyTon"],
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  columns: (cols) => {
    const machines = [...new Set(cols.map((c) => c.col))];
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "Chuyến", pick, "tripCount", 0),
      col(h1, "", "m3 (đất)", (l) => pick(l) && isEarth(l), "totalM3", 1),
      col(h1, "", "tấn (than)", (l) => pick(l) && isCoal(l), "totalTon", 1),
    ];
    return [
      ...machines.flatMap((m) => block(m ? `Máy xúc ${m}` : blankLabel("excavator"), (l) => l.col === m)),
      ...block("Tổng", () => true),
      col("Số TĐ", "", "m3 (đất)", isEarth, "surveyM3", 1),
      col("Số TĐ", "", "tấn (than)", isCoal, "surveyTon", 1),
    ];
  },
  footnote: "Chọn đơn vị xúc CKCĐ ở đầu trang. Số TĐ = số trắc địa của kết quả tính sản lượng (mẫu giấy ghi ở dòng cuối, ở đây là cột cuối).",
  signers: ["Người lập biểu", "Quản đốc"],
};

/** Chủng loại hàng làm đường: tên có chữ "làm đường" (Đất nổ mìn / Đất thải / Đất đá trôi công nghệ (làm đường)…). */
export const isRoadLine = (l: CrossLine) => foldVi(l.group).includes("lam duong");

/** Biểu 9 — Báo cáo sản lượng đất làm đường (số thống kê): nhóm = chủng loại hàng làm đường, dòng = máy xúc; cột = chủng loại xe × (CĐBQ, M3, Tkm), tổng. */
const SPEC_9: CrossSpec = {
  id: "KT-9",
  formCode: "Biểu 9",
  title: "BÁO CÁO SẢN LƯỢNG ĐẤT LÀM ĐƯỜNG - SỐ THỐNG KÊ",
  rowLabel: "Máy xúc",
  groupDim: "cargoType",
  rowDim: "excavator",
  colDim: "vehicleType",
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  fixedFilters: { class: ["Đất"] },
  keep: isRoadLine,
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const types = [...new Set(cols.map((c) => c.col))];
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "CĐBQ", pick, ["surveyTkm", "surveyTon"], 1),
      col(h1, "", "M3", pick, "surveyM3", 1),
      col(h1, "", "Tkm", pick, "surveyTkm", 0),
    ];
    return [...types.flatMap((t) => block(t || blankLabel("vehicleType"), (l) => l.col === t)), ...block("TỔNG", () => true)];
  },
  footnote: "Đất làm đường = chủng loại hàng có chữ \"làm đường\". CĐBQ = Tkm ÷ tấn.",
  signers: ["Phòng KTTCTK", "TK.TH", "Quản đốc"],
};

export const KT_SPECS: Record<string, CrossSpec> = Object.fromEntries(
  [
    SPEC_1A, SPEC_1B, SPEC_B1, SPEC_B2_CT, SPEC_B2_MX, SPEC_03A, pxvt04Spec(false), pxvt04Spec(true), SPEC_04A_CT,
    pxvt5Spec(false), pxvt5Spec(true), pxvtCargoSpec(false), pxvtCargoSpec(true), SPEC_7B, SPEC_9,
    SPEC_NT_PXVT, SPEC_B3A, SPEC_B3B, SPEC_B4, TTL_SPEC, SPEC_B17, SPEC_B18, b20Spec(true), b20Spec(false),
  ].map((s) => [s.id, s]),
);
