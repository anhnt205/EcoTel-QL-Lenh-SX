/**
 * Biểu báo cáo của Phòng Kế toán (Tổ thống kê) Cao Sơn — ảnh biểu giấy chủ dự án gửi 2026-12-19 (B1…B20, Biểu 1A/1B/2A/3A/4A/4B).
 * Dựng trên CÙNG nguồn với các biểu khác: kết quả tính sản lượng (chuyến ĐÃ DUYỆT đối chiếu, QĐ-16), gom ở máy chủ Báo cáo động
 * (POST /report-documents/pivot/rows), xếp cột theo mẫu ở trình duyệt (crossForm.ts). File riêng: không đụng các biểu đã dựng.
 * Cột nào mẫu giấy có mà Thống kê chưa có số (kế hoạch, ca xe, nhiên liệu thực hiện, dầu nhờn, mỡ…) thì KHÔNG dựng cột giả — ghi ở "missing".
 */
import { blankLabel, type CrossColumn, type CrossLine, type CrossSpec } from "./crossForm";

/** Bỏ dấu, chữ thường: "Đất đá lẫn than vỉa" → "dat da lan than via". */
export const foldVi = (s: string | undefined) =>
  (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase();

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

const col = (h1: string, h2: string, h3: string, pick: (l: CrossLine) => boolean, measure: CrossColumn["measure"], scale: number): CrossColumn => ({ h1, h2, h3, pick, measure, scale });
/** Bộ ba (khối lượng, Tkm, cung độ = Tkm ÷ tấn) dưới một tiêu đề. */
const triple = (h1: string, h2: string, pick: (l: CrossLine) => boolean, coal: boolean, cdFirst = false): CrossColumn[] => {
  const vol = col(h1, h2, coal ? "Tấn" : "m3", pick, coal ? "totalTon" : "totalM3", 1);
  const tkm = col(h1, h2, "Tkm", pick, "totalTkm", 0);
  const cd = col(h1, h2, "CĐ", pick, ["totalTkm", "totalTon"], 3);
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

/** B1 — Biên bản nghiệm thu khối lượng (CTKT, CKCĐ): dòng = máy xúc; cột = các loại sản lượng nghiệm thu. */
const SPEC_B1: CrossSpec = {
  id: "KT-B1",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG",
  rowLabel: "Máy xúc",
  rowDim: "excavator",
  splitClass: true,
  colDim: "product",
  extraDims: ["loadingPoint", "cargoType"],
  measures: ["tripCount", "totalM3", "totalTon"],
  unitDim: "excavatorUnitCode",
  unitLabel: "Đơn vị xúc",
  daily: true,
  columns: () => {
    const h = "Sản lượng nghiệm thu";
    const sx = (l: CrossLine) => l.col === "Dat_SX";
    return [
      col(h, "Đất đá (m3)", "Tổng đất xúc xe", (l) => isEarth(l) && l.col !== "Dat_TCN", "totalM3", 1),
      col(h, "Đất đá (m3)", "Đất SX", (l) => sx(l) && !isPaLine(l), "totalM3", 1),
      col(h, "Đất đá (m3)", "Đất P.A sụt lún", (l) => sx(l) && isPaLine(l), "totalM3", 1),
      col(h, "Đất đá (m3)", "Trong đó ĐĐLT", (l) => sx(l) && isDdltLine(l), "totalM3", 1),
      col(h, "Đất đá (m3)", "Đất công nghệ", prod("Dat_CN"), "totalM3", 1),
      col(h, "Than (tấn)", "Than SX", prod("Than_SX"), "totalTon", 1),
      col(h, "Than (tấn)", "Than CN", prod("Than_CN"), "totalTon", 1),
      col(h, "V/c công nghệ", "Đất TCN (m3)", prod("Dat_TCN"), "totalM3", 1),
      col("Số chuyến", "", "", () => true, "tripCount", 0),
    ];
  },
  footnote: "Đất SX bỏ các vỉa có đuôi .PA; Đất P.A = vỉa có đuôi .PA; ĐĐLT theo chủng loại hàng \"Đất đá lẫn than\".",
  signers: SIGN_CT,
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
  extraDims: ["loadingPoint", "loadFloor", "excavator", "unloadingPoint", "routeKm"],
  measures: ["tripCount", "totalM3", "totalTon", "totalTkm"],
  labelOf: (k, v) => (k === "group" ? `Ca ${v}` : v),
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
      if (k === undefined) memo.set(l, (k = [l.col, l.x?.loadingPoint, l.x?.loadFloor, l.x?.excavator, l.x?.unloadingPoint, l.x?.routeKm].join("\u0001")));
      return k;
    };
    const routes = new Map<string, CrossLine>();
    for (const l of lines) if (!routes.has(keyOf(l))) routes.set(keyOf(l), l);
    const sorted = [...routes.entries()].sort((a, b) => a[0].localeCompare(b[0], "vi", { numeric: true }));
    const routeCols = sorted.map(([k, l]) =>
      col(l.col || blankLabel("cargoType"), [`Vỉa ${l.x?.loadingPoint || "—"} · T${l.x?.loadFloor || "—"}`, `Máy ${l.x?.excavator || "—"}`, `→ ${l.x?.unloadingPoint || "—"}`, `${l.x?.routeKm || "—"} km`].join("\n"), "", (x) => keyOf(x) === k, "tripCount", 0),
    );
    return [
      ...routeCols,
      col("TỔNG ĐẤT", "", "Số chuyến", isEarth, "tripCount", 0),
      col("TỔNG ĐẤT", "", "M3", isEarth, "totalM3", 1),
      col("TỔNG ĐẤT", "", "Tkm", isEarth, "totalTkm", 0),
      col("TỔNG THAN", "", "Số chuyến", isCoal, "tripCount", 0),
      col("TỔNG THAN", "", "Tấn", isCoal, "totalTon", 1),
      col("TỔNG THAN", "", "Tkm", isCoal, "totalTkm", 0),
    ];
  },
  footnote: "Mỗi cột tuyến là số chuyến trong ca. Dòng ca = Cộng ca; dòng Tổng cộng = Cộng cả ngày. Báo cáo lập theo ngày, gửi phòng Kế toán (Tổ thống kê) trước 13h00 hàng ngày.",
  signers: ["Người lập biểu", "Quản đốc"],
};

/** Mẫu 04A-PXVT-KT — Tổng hợp nghiệm thu sản lượng THEO SỐ THỐNG KÊ (cùng bố cục 04B, cột số thống kê). */
const SPEC_04A: CrossSpec = {
  id: "KT-04A",
  formCode: "Phụ lục 01: Mẫu 04A-PXVT-KT",
  title: "TỔNG HỢP NGHIỆM THU SẢN LƯỢNG (THEO SỐ THỐNG KÊ)",
  rowLabel: "Số xe",
  groupDim: "vehicleType",
  rowDim: "vehicle",
  splitClass: true,
  colDim: "product",
  measures: ["totalM3", "totalTon", "totalTkm"],
  labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const out: CrossColumn[] = [];
    for (const c of cols.filter((x) => x.cls === "Đất")) out.push(col(productLabel(c.col), "", "M3", (l) => isEarth(l) && l.col === c.col, "totalM3", 1), col(productLabel(c.col), "", "Tkm", (l) => isEarth(l) && l.col === c.col, "totalTkm", 0));
    out.push(col("Tổng đất", "", "M3", isEarth, "totalM3", 1), col("Tổng đất", "", "Tkm", isEarth, "totalTkm", 0));
    for (const c of cols.filter((x) => x.cls === "Than")) out.push(col(productLabel(c.col), "", "Tấn", (l) => isCoal(l) && l.col === c.col, "totalTon", 1), col(productLabel(c.col), "", "Tkm", (l) => isCoal(l) && l.col === c.col, "totalTkm", 0));
    out.push(col("Tổng Tkm", "", "", () => true, "totalTkm", 0), col("Cung độ BQ (km)", "", "", () => true, ["totalTkm", "totalTon"], 2));
    return out;
  },
  signers: ["Người lập biểu", "Quản đốc", "Đại diện các tổ xe"],
};

/** B3 / B5 — Biên bản nghiệm thu khối lượng PXVT: dòng = chủng loại xe; Đất (m3, thể trọng, cung độ, Tkm), Than (tấn, cung độ, Tkm). */
const SPEC_NT_PXVT: CrossSpec = {
  id: "KT-NT-PXVT",
  formCode: "",
  title: "BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG VẬN CHUYỂN",
  rowLabel: "Chủng loại xe",
  rowDim: "vehicleType",
  splitClass: true,
  colDim: "product",
  measures: ["tripCount", "totalM3", "totalTon", "totalTkm"],
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => [
    col("Thực hiện", "Vận chuyển đất", "M3", isEarth, "totalM3", 1),
    col("Thực hiện", "Vận chuyển đất", "Thể trọng", isEarth, ["totalTon", "totalM3"], 3),
    col("Thực hiện", "Vận chuyển đất", "Cung độ", isEarth, ["totalTkm", "totalTon"], 3),
    col("Thực hiện", "Vận chuyển đất", "TKM", isEarth, "totalTkm", 0),
    col("Thực hiện", "Vận chuyển than", "Tấn", isCoal, "totalTon", 1),
    col("Thực hiện", "Vận chuyển than", "Cung độ", isCoal, ["totalTkm", "totalTon"], 3),
    col("Thực hiện", "Vận chuyển than", "TKM", isCoal, "totalTkm", 0),
    col("Tổng TKM", "", "", () => true, "totalTkm", 0),
    col("Số chuyến", "", "", () => true, "tripCount", 0),
  ],
  footnote: "Thể trọng = tấn ÷ m3; cung độ = Tkm ÷ tấn.",
  signers: SIGN_PX,
};

/** B4 — Bản thanh toán sản lượng than - đất PXVT: nhóm = Đất / Than, dòng = chủng loại hàng; cột = chủng loại xe × (C.độ BQ, sản lượng, Tkm). */
const SPEC_B4: CrossSpec = {
  id: "KT-B4",
  formCode: "",
  title: "BẢN THANH TOÁN SẢN LƯỢNG THAN - ĐẤT",
  rowLabel: "Nội dung (chủng loại hàng)",
  groupDim: "class",
  rowDim: "cargoType",
  colDim: "vehicleType",
  measures: ["totalM3", "totalTon", "totalTkm"],
  derive: { qty: qty("totalM3", "totalTon") },
  labelOf: (k, v) => (k === "group" ? (v === "Than" ? "Vận chuyển than (tấn)" : "Vận chuyển đất (m3)") : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const types = [...new Set(cols.map((c) => c.col))];
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "C.độ BQ", pick, ["totalTkm", "totalTon"], 3),
      col(h1, "", "Sản lượng (M3/tấn)", pick, "qty", 1),
      col(h1, "", "TKm", pick, "totalTkm", 0),
    ];
    return [...types.flatMap((t) => block(t || blankLabel("vehicleType"), (l) => l.col === t)), ...block("TỔNG CỘNG", () => true)];
  },
  footnote: "Sản lượng: đất tính m3, than tính tấn. Dòng nhóm cộng hai đơn vị khác nhau nên chỉ đọc theo từng nhóm.",
  signers: SIGN_PX,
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
  measures: ["totalM3", "totalTon", "totalTkm", "fuelTotalBeforeAdjustment", "fuelCurrentNorm"],
  labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => [
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "C.độ", isEarth, ["totalTkm", "totalTon"], 3),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "M3", isEarth, "totalM3", 1),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển đất", "Tkm", isEarth, "totalTkm", 0),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "C.độ", isCoal, ["totalTkm", "totalTon"], 3),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "Tấn than", isCoal, "totalTon", 1),
    col("Sản lượng thực hiện (số nghiệm thu)", "Vận chuyển than", "Tkm", isCoal, "totalTkm", 0),
    col("TỔNG Tkm", "", "", () => true, "totalTkm", 0),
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
  measures: ["totalM3", "totalTon", "totalTkm"],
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
    measures: ["totalM3", "totalTon", "totalTkm"],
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
        col("ĐẤT SX", "Trong đó: ĐĐLT", "m3", ddlt, "totalM3", 1),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "Tấn", ddlt, "totalTon", 1),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "Tkm", ddlt, "totalTkm", 0),
        col("ĐẤT SX", "Trong đó: ĐĐLT", "CĐ", ddlt, ["totalTkm", "totalTon"], 3),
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
  measures: ["totalM3", "totalTon", "totalTkm"],
  labelOf: (k, v) => (k === "group" ? `Xe ${v}` : v),
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const out: CrossColumn[] = [];
    for (const c of cols.filter((x) => x.cls === "Đất")) {
      const pick = (l: CrossLine) => isEarth(l) && l.col === c.col;
      out.push(col("ĐẤT ĐÁ", c.col || blankLabel("cargoType"), "M3", pick, "totalM3", 1), col("ĐẤT ĐÁ", c.col || blankLabel("cargoType"), "Tkm", pick, "totalTkm", 0));
    }
    out.push(col("ĐẤT ĐÁ", "Tổng đất", "M3", isEarth, "totalM3", 1), col("ĐẤT ĐÁ", "Tổng đất", "Tkm", isEarth, "totalTkm", 0));
    for (const c of cols.filter((x) => x.cls === "Than")) {
      const pick = (l: CrossLine) => isCoal(l) && l.col === c.col;
      out.push(col("THAN", c.col || blankLabel("cargoType"), "Tấn", pick, "totalTon", 1), col("THAN", c.col || blankLabel("cargoType"), "Tkm", pick, "totalTkm", 0));
    }
    out.push(col("Tổng Tkm", "", "", () => true, "totalTkm", 0), col("Cung độ BQ (km)", "", "", () => true, ["totalTkm", "totalTon"], 2));
    return out;
  },
  footnote: "Mỗi cột là một chủng loại hàng có chuyến đã duyệt trong kỳ. Cung độ BQ = Tkm ÷ tấn.",
  signers: ["Người lập biểu", "Quản đốc", "Đại diện các tổ xe"],
};

/** Biểu 5A / 6A theo CHỦNG LOẠI HÀNG: nhóm = chủng loại hàng, dòng = máy xúc; cột = chủng loại xe × (Chuyến, m3 | Tấn, Tkm) + Tổng. */
function pxvtCargoSpec(coal: boolean): CrossSpec {
  const vol = coal ? "totalTon" : "totalM3";
  const volLabel = coal ? "Tấn" : "m3";
  return {
    id: coal ? "KT-6A-CT" : "KT-5A-CT",
    formCode: coal ? "Biểu 6A (Mẫu 6a)" : "Biểu 5A (Mẫu 5a)",
    title: coal ? "BÁO CÁO SẢN LƯỢNG THAN - SỐ THỐNG KÊ" : "BÁO CÁO SẢN LƯỢNG ĐẤT - SỐ THỐNG KÊ",
    rowLabel: "Máy xúc",
    groupDim: "cargoType",
    rowDim: "excavator",
    colDim: "vehicleType",
    measures: ["tripCount", vol, "totalTkm"],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    columns: (cols) => {
      const types = [...new Set(cols.map((c) => c.col))];
      const block = (h1: string, pick: (l: CrossLine) => boolean) => [
        col(h1, "", "Chuyến", pick, "tripCount", 0),
        col(h1, "", volLabel, pick, vol, 1),
        col(h1, "", "Tkm", pick, "totalTkm", 0),
      ];
      return [...types.flatMap((t) => block(t || blankLabel("vehicleType"), (l) => l.col === t)), ...block("TỔNG", () => true)];
    },
    footnote: "Nhóm dòng theo chủng loại hàng (bản theo sản phẩm nghiệm thu là biểu bên cạnh).",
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
  measures: ["totalM3", "totalTon", "totalTkm"],
  fixedFilters: { class: ["Đất"] },
  keep: isRoadLine,
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: (cols) => {
    const types = [...new Set(cols.map((c) => c.col))];
    const block = (h1: string, pick: (l: CrossLine) => boolean) => [
      col(h1, "", "CĐBQ", pick, ["totalTkm", "totalTon"], 1),
      col(h1, "", "M3", pick, "totalM3", 1),
      col(h1, "", "Tkm", pick, "totalTkm", 0),
    ];
    return [...types.flatMap((t) => block(t || blankLabel("vehicleType"), (l) => l.col === t)), ...block("TỔNG", () => true)];
  },
  footnote: "Đất làm đường = chủng loại hàng có chữ \"làm đường\". CĐBQ = Tkm ÷ tấn.",
  signers: ["Phòng KTTCTK", "TK.TH", "Quản đốc"],
};

export const KT_SPECS: Record<string, CrossSpec> = Object.fromEntries(
  [
    SPEC_1A, SPEC_1B, SPEC_B1, SPEC_03A, SPEC_04A, SPEC_04A_CT, pxvtCargoSpec(false), pxvtCargoSpec(true), SPEC_7B, SPEC_9,
    SPEC_NT_PXVT, SPEC_B4, SPEC_B17, SPEC_B18, b20Spec(true), b20Spec(false),
  ].map((s) => [s.id, s]),
);
