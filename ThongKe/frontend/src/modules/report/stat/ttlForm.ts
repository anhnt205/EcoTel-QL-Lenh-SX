/**
 * BẢN THANH TOÁN SẢN LƯỢNG THAN - ĐẤT theo Mã hàng TTL — dựng lại theo Excel chủ dự án gửi 2026-12-27 (file TTL.xlsx, mỗi PXVT một bảng).
 * Dòng = chỉ tiêu theo "mã hàng TTL" (= TTL CLH của chủng loại hàng, production_results.cargo_ttl_code), đúng thứ tự / nhãn của mẫu;
 * dòng nhóm (I, II, III, IV…) là TỔNG các mã con như công thức Excel. Cột = Tổng, rồi từng chủng loại xe theo hạng (xe Roda riêng) ×
 * (C.độ BQ, tấn đất, Sản lượng, TKm). Số = SỐ TRẮC ĐỊA (surveyM3 / surveyTon / surveyTkm), như các biểu Kế toán khác.
 * Hàm thuần — có test (tests/ttlForm.test.ts). File riêng để không đụng ktForms.ts.
 */
import { blankLabel, foldVi, natural, type CrossLine, type CrossSpec } from "./crossForm";

/** Khoá so khớp mã TTL: bỏ dấu, chữ thường, bỏ khoảng trắng / "_" / "." / "-" ("Dat uot" = "Dat_uot", "Cám 7_8" = "cam7_8"). */
export const ttlNorm = (s: string | undefined) => foldVi(s).replace(/[\s_.-]+/g, "");

/**
 * Tên mã TTL trong danh mục TTL CLH khác tên ở Excel mẫu thì khai ở đây (khoá chuẩn hoá → khoá chuẩn hoá của mẫu).
 * Dữ liệu gdata 2026-12-27: "xitSPNT" (mẫu: xitloai_SPNT), "ĐĐLT.Baichua" (mẫu: SPNT.BaiChua).
 */
const ALIAS: Record<string, string> = { xitspnt: "xitloaispnt", ddltbaichua: "spntbaichua" };

interface TtlDef {
  id: string;
  label: string;
  /** mã hàng TTL ở cột B của mẫu; không có = dòng không lấy số trực tiếp (nhóm hoặc dòng CN của mẫu không có mã) */
  code?: string;
  /** dòng nhóm: cộng các dòng có id này (đệ quy) */
  sum?: string[];
  kind: "head" | "sub" | "leaf";
}

const d = (kind: TtlDef["kind"], id: string, label: string, code?: string, sum?: string[]): TtlDef => ({ kind, id, label, code, sum });

/** Dòng của mẫu, đúng thứ tự và nhãn Excel (giữ cả số La Mã lặp "V/", "VI/"). Dòng đệm trống (16, 21, 25, 27) của Excel không dựng. */
export const TTL_DEFS: TtlDef[] = [
  d("head", "nk", "I/ V/c đất nguyên khối :", "DAT_NK"),
  d("head", "than", "II/ V/c Than", undefined, ["thanSX", "thanCN", "sach", "cbdd", "basang", "bun3b", "don", "nkst", "cucxo", "nkNT", "ddltBun", "baiChua"]),
  d("leaf", "thanSX", "1- Than N. Khai SX", "ThanSX"),
  d("leaf", "thanCN", " - Than N. Khai CN", "ThanCN"),
  d("sub", "sach", " - Than sạch chuyển tải", undefined, ["cam34", "cam6", "cam78"]),
  d("leaf", "cam34", " + Cám 3 + 4a", "cam3_4"),
  d("leaf", "cam6", " - Cám 6", "cam6"),
  d("leaf", "cam78", " +  Cám 7+8", "cam7_8"),
  d("leaf", "cbdd", " - ĐĐLT (CBDD)", "CBDD"),
  d("leaf", "basang", " - Nguyên khai CBDD", "basang"),
  d("leaf", "bun3b", "- Bùn 3b", "bunCTNB"),
  d("leaf", "don", " - Don", "don"),
  d("leaf", "nkst", " - Nguyên khai CB cục", "NKST"),
  d("leaf", "cucxo", " - Cục xô", "cucxo"),
  d("leaf", "nkNT", " -NK CB cục nhặt tay", "NK cục NT"),
  d("leaf", "ddltBun", " -Đất đá lẫn than bùn", "ddlt bun"),
  d("leaf", "baiChua", " -ĐĐLT (bãi chứa)", "SPNT.BaiChua"),
  d("head", "uot", "III/ Đất ướt", "Dat_uot"),
  d("head", "bun", "IV/ Bùn + Đất xử lý bùn", undefined, ["grpTron", "grpChan"]),
  d("sub", "grpTron", "1. Đất đá trộn bùn", undefined, ["buntron", "dbtron"]),
  d("leaf", "buntron", "Bùn trộn", "buntron"),
  d("leaf", "dbtron", "Đất trộn bùn", "DBTron"),
  d("leaf", "buntronCN", "Bùn trộn CN"),
  d("leaf", "dbtronCN", "Đất trộn bùn CN"),
  d("sub", "grpChan", "2. Bùn chặn đất đá", undefined, ["bchan", "dbchan"]),
  d("leaf", "bchan", "Bùn chặn", "B.chan"),
  d("leaf", "dbchan", "Đất bùn chặn", "DBChan"),
  d("leaf", "bchanCN", "Bùn chặn CN"),
  d("leaf", "dbchanCN", "Đất bùn chặn CN"),
  d("head", "xucdon", "V/ Đất đá lẫn than xúc dọn", "ddlt xuc don"),
  d("head", "daloaiNK", "VI/ Đá loại nhà sàng (xít loại từ NK)", "daloaiNK"),
  d("head", "xit", "V/ Đá xít", undefined, ["xitCTNB", "xitSPNT"]),
  d("leaf", "xitCTNB", "Đá loại từ NK (CN)", "xitCTNB"),
  d("leaf", "xitSPNT", "Đá loại từ ĐĐLT", "xitloai_SPNT"),
  d("head", "via", "VI/ Tổng  ĐĐLT từ vỉa:", "SPNT.VIA"),
  d("head", "thai", "VII/ Đất thải", "DAT_thai"),
  d("head", "thaiPcmb", "VIII/Đất thải PCMB", "thai.PCMB"),
];

/** Các dòng cộng vào "Cộng" cuối bảng (Excel F50: F8+F9+F30+F41+F43+F46+F29+F47+F42+F48). */
const TOTAL_OF = ["nk", "than", "uot", "bun", "xucdon", "daloaiNK", "xit", "via", "thai", "thaiPcmb"];

const BY_CODE = new Map(TTL_DEFS.filter((x) => x.code).map((x) => [ttlNorm(x.code), x.id]));
/** Mã TTL của dòng đã gom → id dòng của mẫu; không có trong mẫu → null. */
export function ttlRowOf(code: string | undefined): string | null {
  const k = ttlNorm(code);
  return BY_CODE.get(ALIAS[k] ?? k) ?? null;
}

/** Số của một ô (một dòng × một cột xe). */
interface Agg {
  /** tấn (mọi dòng) — mẫu số của C.độ BQ */
  ton: number;
  /** tấn của hàng Đất — cột "tấn đất" */
  tonDat: number;
  /** m3 (đất) / tấn (than) — cột "Sản lượng" */
  qty: number;
  tkm: number;
  any: boolean;
}
const zero = (): Agg => ({ ton: 0, tonDat: 0, qty: 0, tkm: 0, any: false });
const add = (a: Agg, b: Agg) => {
  a.ton += b.ton;
  a.tonDat += b.tonDat;
  a.qty += b.qty;
  a.tkm += b.tkm;
  a.any = a.any || b.any;
};

/** Hàng Than hay Đất của một dòng đã gom (trường class: splitClass). */
const isCoalLine = (l: CrossLine) => l.cls === "Than";

/** 4 ô của một khối cột: C.độ BQ (Km) = Tkm ÷ tấn, tấn đất, Sản lượng (m3 đất / tấn than), TKm. */
export const BLOCK_HEAD = ["C.độ BQ (Km)", "tấn đất", "Sản lượng M3,Tấn", "TKm"] as const;
export const BLOCK_SCALE = [3, 0, 0, 0] as const;

function cellsOf(a: Agg): (number | null)[] {
  return [a.any && a.ton > 0 ? a.tkm / a.ton : null, a.any ? a.tonDat : null, a.any ? a.qty : null, a.any ? a.tkm : null];
}

export interface TtlRow {
  kind: "head" | "sub" | "leaf" | "total" | "other";
  label: string;
  code: string;
  cells: (number | null)[];
}
export interface TtlTable {
  /** tên cột xe (đã đổi "_Roda"), cột Tổng đứng trước */
  blocks: string[];
  rows: TtlRow[];
  /** các mã TTL có số nhưng không có dòng trong mẫu (kể cả để trống) — không cộng vào "Cộng" */
  unmatched: string[];
}

/** Tên cột xe: khoá của máy chủ đã đúng dạng Excel ("CAT777E_C_Roda"); trống → nhãn chung. */
export const ttlVehicleLabel = (key: string) => key || blankLabel("vehicleType");

/** Số phân xưởng ở dòng 2 của mẫu: "PXVT1" → "1"; "Tất cả" / mã lạ giữ nguyên. */
export const pxvtNumber = (unit: string) => {
  const u = unit.trim();
  const m = /^PXVT\s*(.+)$/i.exec(u);
  return m ? m[1].trim() : u || "Tất cả";
};

export function buildTtl(lines: CrossLine[]): TtlTable {
  // cột xe = khoá "Chủng loại xe + Nhóm hạng xe (Roda)" của máy chủ (CAT777E_C, CAT777E_C_Roda), natural sort, trống xếp cuối
  const keys = [...new Set(lines.map((l) => l.col))].sort((a, b) => (!a ? 1 : 0) - (!b ? 1 : 0) || natural(a, b));
  const colOf = new Map(keys.map((k, i) => [k, i + 1])); // 0 = Tổng
  const nCol = keys.length + 1;
  // aggregate theo [id dòng mẫu][cột]
  const leaf = new Map<string, Agg[]>();
  const unmatched = new Map<string, Agg>();
  for (const l of lines) {
    const id = ttlRowOf(l.row);
    const a: Agg = {
      ton: l.v.surveyTon ?? 0,
      tonDat: isCoalLine(l) ? 0 : l.v.surveyTon ?? 0,
      qty: l.v.qty ?? 0,
      tkm: l.v.surveyTkm ?? 0,
      any: l.v.surveyTon != null || l.v.surveyM3 != null || l.v.surveyTkm != null,
    };
    if (!id) {
      const name = l.row.trim() || "(chưa có mã TTL)";
      const u = unmatched.get(name) ?? unmatched.set(name, zero()).get(name)!;
      add(u, a);
      continue;
    }
    const arr = leaf.get(id) ?? leaf.set(id, Array.from({ length: nCol }, zero)).get(id)!;
    add(arr[0], a);
    add(arr[colOf.get(l.col) ?? 0], a);
  }
  const byId = new Map(TTL_DEFS.map((x) => [x.id, x]));
  const memo = new Map<string, Agg[]>();
  const value = (id: string): Agg[] => {
    const hit = memo.get(id);
    if (hit) return hit;
    const def = byId.get(id)!;
    const out = Array.from({ length: nCol }, zero);
    if (def.sum) for (const c of def.sum) value(c).forEach((a, i) => add(out[i], a));
    else leaf.get(id)?.forEach((a, i) => add(out[i], a));
    memo.set(id, out);
    return out;
  };
  const rows: TtlRow[] = TTL_DEFS.map((x) => ({ kind: x.kind, label: x.label, code: x.code ?? "", cells: value(x.id).flatMap(cellsOf) }));
  if (lines.length) {
    const tot = Array.from({ length: nCol }, zero);
    for (const id of TOTAL_OF) value(id).forEach((a, i) => add(tot[i], a));
    rows.push({ kind: "total", label: "Cộng ", code: "", cells: tot.flatMap(cellsOf) });
  }
  return { blocks: ["Tổng", ...keys.map(ttlVehicleLabel)], rows, unmatched: [...unmatched.keys()].filter((k) => unmatched.get(k)!.any).sort() };
}

/** Spec lấy số: máy chủ Báo cáo động gom [mã TTL, Đất/Than, "Chủng loại xe + Nhóm hạng xe (Roda)"] cho một PXVT / tất cả. Bảng dựng bằng buildTtl (mẫu có cột mã riêng). */
export const TTL_SPEC: CrossSpec = {
  id: "KT-TTL",
  formCode: "",
  title: "BẢN THANH TOÁN SẢN LƯỢNG THAN - ĐẤT",
  rowLabel: "Các chỉ tiêu",
  rowDim: "cargoTtlCode",
  splitClass: true,
  colDim: "vehicleTypeRankGroupRodaKey",
  measures: ["surveyM3", "surveyTon", "surveyTkm"],
  derive: { qty: (l) => (isCoalLine(l) ? l.v.surveyTon : l.v.surveyM3) ?? null },
  unitDim: "vehicleUnitCode",
  unitLabel: "PXVT",
  columns: () => [],
  footnote:
    "Dòng theo Mã hàng TTL (TTL CLH của chủng loại hàng); dòng nhóm = tổng các mã con. Sản lượng: đất m3, than tấn; tấn đất chỉ cộng hàng Đất. C.độ BQ = Tkm ÷ tấn. Cột xe = chủng loại xe + nhóm hạng xe, chuyến Roda (mức tải RODA_2_3) tách cột riêng.",
  signers: ["Người lập biểu", "P. Trắc địa địa chất", "Quản đốc", "P.P KTTCTK"],
};
