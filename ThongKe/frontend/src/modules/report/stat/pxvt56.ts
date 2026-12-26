/**
 * Mẫu 5A (sản lượng vận chuyển ĐẤT ĐÁ) và 6A (sản lượng vận chuyển THAN) của PXVT — dựng lại theo Excel chủ dự án gửi 2026-12-27
 * ("Tháng 10 MẪU 5A, 6A thêm xe roda - tách dabunke": sheet 5A / 6A (STK) và 5A / 6A (TĐ)). Mỗi mẫu có hai bản: SỐ THỐNG KÊ (totalM3 / totalTon / totalTkm)
 * và SỐ TRẮC ĐỊA (surveyM3 / surveyTon / surveyTkm); lọc theo từng PXVT (đơn vị quản lý của xe).
 *
 * Dòng: mục (A Vận chuyển đất / B Vận chuyển đá xít; 6A: I Than nguyên khai sản xuất / II Chuyển tải công nghệ) › nhóm theo CỘT 5a của chuyến
 * (CLH mẫu 5a của chủng loại hàng, máy chủ tính theo hàm Excel — trường clh5a) › từng máy xúc; dưới nhóm có các dòng a, b, c… = cộng theo ĐƠN VỊ XÚC
 * của máy (CTKT1, CTKT2, CTKT3, CKCĐ, STTT — cột QLTB của Excel). Cột: Tổng cộng, rồi từng chủng loại xe + nhóm hạng (Roda riêng,
 * khoá vehicleTypeRankGroupRodaKey, vd CAT777E_C, CAT777E_C_Roda) × (Chuyến, m3 | Tấn, Tkm).
 * Hàm thuần — có test (tests/pxvt56.test.ts).
 */
import { blankLabel, foldVi, natural, sortKey, type CrossColumn, type CrossLine, type CrossNote, type CrossSpec } from "./crossForm";

/** Khoá so khớp mã: bỏ dấu, chữ thường, bỏ khoảng trắng / "_" / "." / "-" / "+" ("SPNT.BC" = "spnt bc", "cam7_8" = "Cám 7+8"). */
export const codeNorm = (s: string | undefined) => foldVi(s).replace(/[\s_.\-+]+/g, "");

const x5 = (l: CrossLine) => codeNorm(l.x?.clh5a);
const x4 = (l: CrossLine) => codeNorm(l.x?.clh4a);
const ttl = (l: CrossLine) => codeNorm(l.x?.cargoTtlCode);

/** Đơn vị xúc của máy (cột QLTB của Excel: KhaiThac1/2/3, CKCĐ-1, STTT-1) — mã phòng ban máy xúc. */
const QLTB: [string, string][] = [["a", "CTKT1"], ["b", "CTKT2"], ["c", "CTKT3"], ["d", "CKCĐ"], ["e", "STTT"]];
const qltbNotes = (): CrossNote[] =>
  QLTB.map(([no, code]) => ({ no, label: code, pick: (l: CrossLine) => foldVi(l.x?.excavatorUnitCode).trim() === foldVi(code) }));

// ---------------------------------------------------------------- 5A (đất đá)

interface Group5 {
  /** mã 5a đã chuẩn hoá (codeNorm) */
  codes: string[];
  sec: string;
  key: string;
}
const SEC5 = {
  a: sortKey(1, "A", "Vận chuyển đất"),
  b: sortKey(2, "B", "Vận chuyển đá xít"),
  other: sortKey(3, "C", "Chưa gán CLH (5a) của chủng loại hàng"),
};
const G5 = {
  spnt: sortKey(1, "1", "ĐĐLT từ vỉa"),
  cbsx: sortKey(2, "2", "Đất CBSX"),
  cn: sortKey(3, "3", "Đất CN"),
  pa: sortKey(4, "4", "Đất PA"),
  pcmb: sortKey(5, "5", "Đất PCMB"),
  kpmb: sortKey(6, "6", "Đất KPMB"),
  xitNk: sortKey(1, "1", "Đá loại từ NK"),
  xitSpnt: sortKey(2, "2", "Đá loại từ SPNT"),
  other: sortKey(1, "", "Đất đá khác"),
};
/** Mã 5a → mục / nhóm của mẫu 5A (cột D "Mã hàng" của Excel: SPNT, DatSX, DatCN, PA, PCMB, KPMB, XitNK, XitSPNT). */
const GROUPS5: Group5[] = [
  { codes: ["spnt"], sec: SEC5.a, key: G5.spnt },
  { codes: ["datsx"], sec: SEC5.a, key: G5.cbsx },
  { codes: ["datcn"], sec: SEC5.a, key: G5.cn },
  { codes: ["pa"], sec: SEC5.a, key: G5.pa },
  { codes: ["pcmb"], sec: SEC5.a, key: G5.pcmb },
  { codes: ["kpmb"], sec: SEC5.a, key: G5.kpmb },
  { codes: ["xitnk"], sec: SEC5.b, key: G5.xitNk },
  { codes: ["xitspnt"], sec: SEC5.b, key: G5.xitSpnt },
];
const group5Of = (l: CrossLine) => GROUPS5.find((g) => g.codes.includes(x5(l)));

const bunTron = (l: CrossLine) => ttl(l) === "buntron";
const bunChan = (l: CrossLine) => ttl(l) === "bchan";
const is4a = (code: string) => (l: CrossLine) => x4(l) === codeNorm(code);
const note = (label: string, pick: (l: CrossLine) => boolean): CrossNote => ({ label, pick });

/** "Trong đó" dưới TỪNG máy xúc (Excel: Bùn trộn, Bùn chặn, Bùn ướt; ở Đất CN có thêm bùn CN, đất đổ bồi trộn bùn, đá bunke). Dòng không có số bị bỏ. */
const ROW_NOTES5: Record<string, CrossNote[]> = {
  [G5.cbsx]: [note("Trong đó: Bùn trộn", bunTron), note("Trong đó: Bùn chặn", bunChan), note("Trong đó: Bùn ướt", is4a("D.uot"))],
  [G5.cn]: [
    note("Trong đó: Bùn trộn CN", bunTron),
    note("Trong đó: Bùn chặn CN", bunChan),
    note("Trong đó: Bùn ướt CN", is4a("D.uot CN")),
    note("Trong đó đất đổ bồi trộn bùn", is4a("Dat.dbtb")),
    note("Trong đó đá bunke", is4a("DaBunKe")),
  ],
  [G5.pa]: [note("Trong đó: Bùn trộn CN", bunTron), note("Trong đó: Bùn chặn CN", bunChan)],
  [G5.pcmb]: [note("Trong đó: Bùn trộn CN", bunTron), note("Trong đó: Bùn chặn CN", bunChan)],
  [G5.kpmb]: [note("Trong đó: Bùn trộn CN", bunTron), note("Trong đó: Bùn chặn CN", bunChan)],
};

// ---------------------------------------------------------------- 6A (than)

const SEC6 = {
  i: sortKey(1, "I", "Than Nguyên Khai Sản Xuất"),
  ii: sortKey(2, "II", "Chuyển tải công nghệ"),
  other: sortKey(3, "III", "Chưa gán CLH (5a) của chủng loại hàng"),
};
/** Nhóm "than nguyên khai sản xuất" không in dòng nhóm (mục I đã là dòng tổng, dưới là dòng a, b, c… rồi từng máy xúc). */
const G6_HIDDEN = sortKey(0, "", "");
const G6 = {
  nkcn: sortKey(1, "1", "Than Nguyên Khai Công Nghệ"),
  cam: sortKey(2, "2", "Cám sạch chuyển tải công nghệ"),
  nkst: sortKey(3, "3", "Nguyên khai sơ tuyển"),
  basang: sortKey(4, "4", "Bã sàng"),
  don: sortKey(5, "5", "Cục don"),
  baiChua: sortKey(6, "6", "ĐĐLT Bãi chứa"),
  nkNt: sortKey(7, "7", "NK CB cục nhặt tay"),
  cucXo: sortKey(8, "8", "Cục xô"),
  xucDon: sortKey(9, "9", "Đất đá lẫn than xúc dọn sơ tuyển"),
  bun3b: sortKey(10, "10", "Bùn 3b"),
  other: sortKey(1, "", "Than khác"),
};
/** Dòng con của nhóm Cám / Bã sàng: mỗi mã 5a một dòng, đúng nhãn Excel. */
const ITEMS6: Record<string, [string, string][]> = {
  [G6.cam]: [["cam1", "Cám 1"], ["cam34", "Cám 3+4a"], ["cam5", "Cám 5"], ["cam6", "Cám 6"], ["cam78", "Cám 7+Cám 8"]],
  [G6.basang]: [["bsnk", "Bã sàng NK"], ["bsspnt", "ĐĐLT (CBDD)"]],
};
interface Group6 {
  codes: string[];
  sec: string;
  key: string;
}
const GROUPS6: Group6[] = [
  { codes: ["thannk"], sec: SEC6.i, key: G6_HIDDEN },
  { codes: ["nkcn"], sec: SEC6.ii, key: G6.nkcn },
  { codes: ["cam1", "cam34", "cam5", "cam6", "cam78"], sec: SEC6.ii, key: G6.cam },
  { codes: ["nkst"], sec: SEC6.ii, key: G6.nkst },
  { codes: ["bsnk", "bsspnt"], sec: SEC6.ii, key: G6.basang },
  { codes: ["don"], sec: SEC6.ii, key: G6.don },
  { codes: ["spntbc"], sec: SEC6.ii, key: G6.baiChua },
  { codes: ["nkcucnt"], sec: SEC6.ii, key: G6.nkNt },
  { codes: ["cucxo"], sec: SEC6.ii, key: G6.cucXo },
  { codes: ["ddltxd", "ddltxucdon"], sec: SEC6.ii, key: G6.xucDon },
  { codes: ["bunctnb"], sec: SEC6.ii, key: G6.bun3b },
];
const group6Of = (l: CrossLine) => GROUPS6.find((g) => g.codes.includes(x5(l)));
/** Nhóm chỉ có MỘT dòng số trong Excel (không liệt kê máy xúc). */
const ROW_ONLY6 = new Set([G6.nkst, G6.don, G6.nkNt, G6.cucXo, G6.xucDon, G6.bun3b]);

// ---------------------------------------------------------------- cột

/** "CAT777E_C_Roda" → ["CAT777E", "Loại C (Roda)"] như tiêu đề 2 tầng của Excel; khoá lạ thì giữ nguyên ở tầng trên. */
export function vehicleHead(key: string): [string, string] {
  const roda = /_Roda$/.test(key);
  const m = /^(.*)_([^_]+)$/.exec(roda ? key.slice(0, -5) : key);
  return m ? [m[1], `Loại ${m[2]}${roda ? " (Roda)" : ""}`] : [key, ""];
}

const col = (h1: string, h2: string, h3: string, pick: (l: CrossLine) => boolean, measure: string, scale: number): CrossColumn => ({ h1, h2, h3, pick, measure, scale });

function vehicleColumns(volLabel: string, vol: string, tkm: string) {
  return (_cols: { cls: string; col: string }[], lines: CrossLine[]): CrossColumn[] => {
    const block = (h1: string, h2: string, pick: (l: CrossLine) => boolean) => [
      col(h1, h2, "Chuyến", pick, "tripCount", 0),
      col(h1, h2, volLabel, pick, vol, 1),
      col(h1, h2, "Tkm", pick, tkm, 0),
    ];
    const keys = [...new Set(lines.map((l) => l.col))].sort((a, b) => (!a ? 1 : 0) - (!b ? 1 : 0) || natural(a, b));
    return [
      ...block("Tổng cộng", "", () => true),
      ...keys.flatMap((k) => {
        const [h1, h2] = k ? vehicleHead(k) : [blankLabel("vehicleType"), ""];
        return block(h1, h2, (l) => l.col === k);
      }),
    ];
  };
}

// ---------------------------------------------------------------- spec

/**
 * @param coal   true = 6A (than), false = 5A (đất đá)
 * @param survey true = số trắc địa (surveyM3 / surveyTon / surveyTkm), false = số thống kê (totalM3 / totalTon / totalTkm)
 */
export function pxvt56Spec(coal: boolean, survey: boolean): CrossSpec {
  const vol = survey ? (coal ? "surveyTon" : "surveyM3") : coal ? "totalTon" : "totalM3";
  const tkm = survey ? "surveyTkm" : "totalTkm";
  const kind = survey ? "SỐ TRẮC ĐỊA" : "SỐ THỐNG KÊ";
  return {
    id: `${coal ? "6A" : "5A"}${survey ? "-TD" : ""}`,
    formCode: coal ? "Mẫu 6A" : "Mẫu 5A",
    title: coal ? `BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN THAN (${kind})` : `BÁO CÁO SẢN LƯỢNG VẬN CHUYỂN ĐẤT ĐÁ (${kind})`,
    rowLabel: "Máy xúc",
    rowDim: "excavator",
    colDim: "vehicleTypeRankGroupRodaKey",
    extraDims: ["clh5a", "clh4a", "cargoTtlCode", "excavatorUnitCode"],
    measures: ["tripCount", vol, tkm],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    totalFirst: true,
    totalLabel: coal ? "Tổng than" : "Tổng Cộng",
    hideEmptyNotes: true,
    sectionOf: (l) => (coal ? group6Of(l)?.sec ?? SEC6.other : group5Of(l)?.sec ?? SEC5.other),
    groupOf: (l) => (coal ? group6Of(l)?.key ?? G6.other : group5Of(l)?.key ?? G5.other),
    rowOf: coal
      ? (l) => {
          const g = group6Of(l);
          const items = g ? ITEMS6[g.key] : undefined;
          if (!items) return undefined;
          const i = items.findIndex(([c]) => codeNorm(c) === x5(l));
          return i < 0 ? undefined : sortKey(i + 1, "", items[i][1]);
        }
      : undefined,
    notes: coal
      ? { [`group:${G6_HIDDEN}`]: qltbNotes() }
      : Object.fromEntries([G5.spnt, G5.cbsx, G5.cn, G5.pa, G5.pcmb, G5.kpmb, G5.xitNk, G5.xitSpnt].map((k) => [`group:${k}`, qltbNotes()])),
    rowNotes: coal ? undefined : ROW_NOTES5,
    hideGroupRow: coal ? (k) => k === G6_HIDDEN : undefined,
    groupRowOnly: coal ? (k) => ROW_ONLY6.has(k) : undefined,
    columns: vehicleColumns(coal ? "Tấn" : "m3", vol, tkm),
    footnote: coal
      ? "Nhóm dòng theo cột 5a của chuyến (CLH mẫu 5a của chủng loại hàng); các dòng a, b, c… = cộng theo đơn vị xúc của máy (CTKT1, CTKT2, CTKT3, CKCĐ, STTT). " +
        "Cột xe = chủng loại xe + nhóm hạng xe, chuyến chở Roda tách cột riêng (đuôi _Roda). Chỉ hiện nhóm / dòng có số liệu."
      : "Nhóm dòng theo cột 5a của chuyến (CLH mẫu 5a của chủng loại hàng); các dòng a, b, c… = cộng theo đơn vị xúc của máy (CTKT1, CTKT2, CTKT3, CKCĐ, STTT); " +
        "dưới từng máy xúc là các dòng \"Trong đó\" (bùn trộn / bùn chặn theo mã TTL, bùn ướt, đất đổ bồi trộn bùn, đá bunke theo cột 4a) — dòng không có số bị ẩn. " +
        "Cột xe = chủng loại xe + nhóm hạng xe, chuyến chở Roda tách cột riêng (đuôi _Roda). Chỉ hiện nhóm / dòng có số liệu.",
    signers: coal ? ["Lập Biểu", "Quản Đốc"] : ["Người lập biểu", "Phòng KTVT"],
  };
}
