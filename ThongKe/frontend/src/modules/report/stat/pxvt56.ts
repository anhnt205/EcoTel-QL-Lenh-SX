/**
 * Mẫu 5A (vận chuyển ĐẤT ĐÁ) và 6A (vận chuyển THAN) — đúng bố cục và công thức của Excel chủ dự án gửi ("Tháng 10 MẪU 5A, 6A thêm xe
 * roda - tách dabunke", sheet 5A(STK) / 6A(STK); bản số trắc địa cùng bố cục). Cột đầu dòng: TT | Máy xúc (bỏ cột QLTB, Mã hàng của Excel — chủ dự án 2026-12-28); cột số theo
 * TỪNG PXVT: các chủng loại xe (khoá vehicleTypeRankGroupRodaKey, vd CAT777E_C_Roda) rồi "TỔNG PXVTx", nhiều PXVT thì thêm "TỔNG CỘNG CTY".
 * Dòng cố định theo mẫu (mục, nhóm mã 5a, dòng a, b, c… theo đơn vị xúc, dòng "Trong đó", dòng kiểm tra tổng); máy xúc chỉ hiện khi có số.
 * Công thức Excel: chuyến bùn trộn / bùn chặn được ghi 2 dòng (B.TRON + DBTron, mỗi dòng một phần khối lượng) nên CỘT CHUYẾN của dòng máy
 * Đất CBSX, Đất CN trừ dòng bùn (mỗi chuyến đếm một lần); cột m3 và Tkm không trừ. Hàm thuần — có test (tests/pxvt56.test.ts).
 * Dòng "Trong đó" của Đất CN lọc theo cột Bùn CN 5a (EK) của Excel: chuyến 4a Dat.dbtb / Bun.dbtb / DU.dbtb là "đất đổ bồi trộn bùn",
 * nên chuyến bùn đổ PA.BUN (4a Bun.dbtb) không tính vào "bùn trộn CN / bùn chặn CN" và vẫn được đếm chuyến ở dòng máy.
 */
import { blankLabel, foldVi, natural, type CrossColumn, type CrossLine, type CrossRow, type CrossSpec } from "./crossForm";

/** Khoá so khớp mã: bỏ dấu, chữ thường, bỏ khoảng trắng / "_" / "." / "-" / "+" ("SPNT.BC" = "spnt bc", "cam7_8" = "Cám 7+8"). */
export const codeNorm = (s: string | undefined) => foldVi(s).replace(/[\s_.\-+]+/g, "");

const unitOf = (l: CrossLine) => foldVi(l.x?.excavatorUnitCode).trim();
const x5 = (l: CrossLine) => codeNorm(l.x?.clh5a);
const x4 = (l: CrossLine) => codeNorm(l.x?.clh4a);
const cargo = (l: CrossLine) => codeNorm(l.x?.cargoTypeCode);

/** Đơn vị xúc (cột QLTB của Excel: KhaiThac1/2/3, CKCĐ-1, STTT-1 — phần mềm dùng mã phòng ban máy xúc). */
const UNITS_SPNT = ["CTKT1", "CTKT2", "CTKT3"];
const UNITS_DAT = ["CTKT1", "CTKT2", "CTKT3", "CKCĐ"];
const UNITS_XIT = ["CTKT1", "CTKT3", "STTT", "CKCĐ"];
/** Chuyến bùn trộn / bùn chặn ghi thêm một dòng riêng: dòng máy của Đất CBSX, Đất CN không đếm lại CHUYẾN (m3, Tkm vẫn cộng — đúng công thức Excel). */
const MUD = ["btron", "bchan", "btroncn", "bchancn"];

/** Dòng "Trong đó" / kiểm tra tổng: [nhãn, mã hàng, chọn dòng]. */
type Pick = [string, string, (l: CrossLine) => boolean];
const byCargo = (label: string, code: string): Pick => [label, code, (l) => cargo(l) === codeNorm(code)];
const by4a = (label: string, code: string): Pick => [label, code, (l) => x4(l) === codeNorm(code)];
/** Cột Bùn CN 5a = "dat.dbtb" nhờ 4a đã đổi theo nơi đổ PA.BUN: Bun.dbtb, DU.dbtb (luật 1 của cột này). */
const toDbtb = (l: CrossLine) => ["bundbtb", "dudbtb"].includes(x4(l));
/** "đất đổ bồi trộn bùn" = mọi chuyến có Bùn CN 5a = dat.dbtb (gồm cả 4a Dat.dbtb). */
const dbtbNote: Pick = ["Trong đó đất đổ bồi trộn bùn", "Dat.dbtb", (l) => x4(l) === "datdbtb" || toDbtb(l)];
/** Dòng bùn CN theo mã hàng, trừ chuyến đã thành đất đổ bồi trộn bùn. */
const byMudCn = (label: string, code: string): Pick => [label, code, (l) => cargo(l) === codeNorm(code) && !toDbtb(l)];
const CN_NOTES = [byMudCn("Trong đó: Bùn trộn CN", "B.TRON.CN"), byMudCn("Trong đó: Bùn chặn CN", "B.chan.CN")];
const CN_END = [byMudCn("Kiểm tra tổng B.TRON.CN", "B.TRON.CN"), byMudCn("Kiểm tra tổng B.chan.CN", "B.chan.CN")];

interface Block {
  no: string;
  label: string;
  /** mã 5a như cột "Mã hàng" của Excel */
  code: string;
  /** mã 5a đã chuẩn hoá (codeNorm) */
  codes: string[];
  /** có dòng a, b, c… theo đơn vị xúc */
  units?: string[];
  /** liệt kê từng máy xúc (lettered: đánh a, b, c… như mục 6A-II.1) */
  machines?: boolean;
  lettered?: boolean;
  /** dòng con cố định theo mã 5a (Cám, Bã sàng) */
  items?: [string, string][];
  excludeMud?: boolean;
  notes?: Pick[];
  end?: Pick[];
}

const BLOCKS5: { no: string; label: string; blocks: Block[] }[] = [
  {
    no: "A",
    label: "Vận chuyển đất",
    blocks: [
      { no: "1", label: "ĐĐLT từ vỉa", code: "SPNT", codes: ["spnt"], units: UNITS_SPNT, machines: true },
      {
        no: "2", label: "Đất CBSX", code: "DatSX", codes: ["datsx"], units: UNITS_DAT, machines: true, excludeMud: true,
        notes: [byCargo("Trong đó: Bùn trộn", "B.TRON"), byCargo("Trong đó: Bùn chặn", "B.chan"), byCargo("Trong đó: Bùn ướt", "B.Duot")],
        end: [byCargo("Kiểm tra tổng Bùn trộn", "B.TRON"), byCargo("Kiểm tra tổng Bùn chặn", "B.chan"), byCargo("Kiểm tra tổng Bùn ướt", "B.Duot")],
      },
      {
        no: "3", label: "Đất CN", code: "DatCN", codes: ["datcn"], units: UNITS_DAT, machines: true, excludeMud: true,
        notes: [...CN_NOTES, byCargo("Trong đó: Bùn ướt CN", "B.DUot.CN"), dbtbNote, by4a("Trong đó đá bunke", "DaBunKe")],
        end: [...CN_END, byCargo("Kiểm tra tổng B.DUot.CN", "B.DUot.CN"), dbtbNote, by4a("Trong đó đá bunke", "DaBunKe")],
      },
      { no: "4", label: "Đất PA", code: "PA", codes: ["pa"], units: UNITS_DAT, machines: true, notes: CN_NOTES, end: CN_END },
      { no: "5", label: "Đất CN gia cố đường do sụt lún", code: "PCMB", codes: ["pcmb", "gcd"], units: UNITS_DAT, machines: true, notes: CN_NOTES, end: CN_END },
      { no: "6", label: "Đất KPMB", code: "KPMB", codes: ["kpmb"], units: UNITS_DAT, machines: true, notes: CN_NOTES, end: CN_END },
    ],
  },
  {
    no: "B",
    label: "Vận chuyển đá xít",
    blocks: [
      { no: "1", label: "Đá loại từ NK", code: "XitNK", codes: ["xitnk"], units: UNITS_XIT, machines: true },
      { no: "2", label: "Đá loại từ SPNT", code: "XitSPNT", codes: ["xitspnt"], units: UNITS_XIT, machines: true },
    ],
  },
];

/** 6A mục I — Than nguyên khai sản xuất (không có dòng nhóm). */
const THAN_NK: Block = { no: "", label: "", code: "ThanNK", codes: ["thannk"], units: UNITS_DAT, machines: true };
/** 6A mục II — chuyển tải công nghệ. */
const BLOCKS6: Block[] = [
  { no: "1", label: "Than Nguyên Khai Công Nghệ", code: "NKCN", codes: ["nkcn"], machines: true, lettered: true },
  {
    no: "2", label: "Cám sạch chuyển tải công nghệ", code: "", codes: ["cam1", "cam34", "cam5", "cam6", "cam78"],
    items: [["cam1", "Cám 1"], ["cam3_4", "Cám 3+4a"], ["cam5", "Cám 5"], ["cam6", "Cám 6"], ["cam7_8", "Cám 7+Cám 8"]],
  },
  { no: "3", label: "Nguyên khai sơ tuyển", code: "NKST", codes: ["nkst"] },
  { no: "4", label: "Bã sàng", code: "", codes: ["bsnk", "bsspnt"], items: [["BSNK", "Bã sàng NK"], ["BSSPNT", "ĐĐLT (CBDD)"]] },
  { no: "5", label: "Cục don", code: "don", codes: ["don"] },
  { no: "6", label: "ĐĐLT Bãi chứa", code: "SPNT.BC", codes: ["spntbc"], machines: true },
  { no: "7", label: "NK CB cục nhặt tay", code: "NK cục NT", codes: ["nkcucnt"] },
  { no: "8", label: "Cục xô", code: "Cucxo", codes: ["cucxo"] },
  { no: "9", label: "Đất đá lẫn than xúc dọn sơ tuyển", code: "ddlt xd", codes: ["ddltxd", "ddltxucdon"] },
  { no: "10", label: "Bùn 3b", code: "bunCTNB", codes: ["bunctnb"] },
];

type Cells = (sub: CrossLine[]) => (number | null)[];
const LETTERS = "abcdefghijklmnopqrstuvwxyz";
const counted = (b: Block, lines: CrossLine[]) =>
  b.excludeMud ? lines.map((l) => (MUD.includes(cargo(l)) && !toDbtb(l) ? { ...l, v: { ...l.v, tripCount: null } } : l)) : lines;

/** Dòng a, b, c… theo đơn vị xúc: đơn vị cố định của mẫu rồi đơn vị khác có số. */
function unitRows(units: string[], lines: CrossLine[], cells: Cells): CrossRow[] {
  const known = units.map((u) => foldVi(u));
  const extra = [...new Map(lines.filter((l) => !known.includes(unitOf(l))).map((l) => [unitOf(l), l.x?.excavatorUnitCode || "Chưa gán đơn vị xúc"])).entries()];
  return [...units.map((u) => [foldVi(u), u] as const), ...extra].map(([key, name], i) => ({
    kind: "row", no: LETTERS[i] ?? "", before: name, label: name, after: "", cells: cells(lines.filter((l) => unitOf(l) === key)),
  }));
}

/** Từng máy xúc có số (xếp theo đơn vị xúc rồi số máy), kèm dòng "Trong đó" khi có số. */
function machineRows(b: Block, lines: CrossLine[], cells: Cells): CrossRow[] {
  const by = new Map<string, CrossLine[]>();
  for (const l of lines) (by.get(l.row) ?? by.set(l.row, []).get(l.row)!).push(l);
  const order = (ls: CrossLine[]) => {
    const i = (b.units ?? []).findIndex((u) => foldVi(u) === unitOf(ls[0]));
    return i < 0 ? 99 : i;
  };
  return [...by.entries()]
    .sort((x, y) => order(x[1]) - order(y[1]) || natural(x[0], y[0]))
    .flatMap(([machine, ls], i): CrossRow[] => {
      const name = machine || blankLabel("excavator");
      const notes: CrossRow[] = (b.notes ?? [])
        .map(([label, code, pick]): CrossRow => ({ kind: "note", no: "*", before: name, label, after: code, cells: cells(ls.filter(pick)) }))
        .filter((r) => r.cells.some((v) => !!v));
      return [{ kind: "row", no: b.lettered ? (LETTERS[i] ?? "") : "", before: ls[0].x?.excavatorUnitCode ?? "", label: name, after: b.code, cells: cells(counted(b, ls)) }, ...notes];
    });
}

/** Các dòng của một khối (không kể dòng tiêu đề nhóm). */
function blockRows(b: Block, lines: CrossLine[], cells: Cells): CrossRow[] {
  return [
    ...(b.units ? unitRows(b.units, counted(b, lines), cells) : []),
    ...(b.items ?? []).map(([code, label]): CrossRow => ({ kind: "row", no: "", before: "", label, after: code, cells: cells(lines.filter((l) => x5(l) === codeNorm(code))) })),
    ...(b.machines ? machineRows(b, lines, cells) : []),
    ...(b.end ?? []).map(([label, code, pick]): CrossRow => ({ kind: "note", no: "*", before: "", label, after: code, cells: cells(lines.filter(pick)) })),
  ];
}

const head = (kind: CrossRow["kind"], no: string, label: string, after: string, cells: (number | null)[]): CrossRow => ({ kind, no, before: "", label, after, cells });
const of = (b: Block, lines: CrossLine[]) => lines.filter((l) => b.codes.includes(x5(l)));
/** Chuyến có mã 5a không thuộc khối nào (chưa gán CLH 5a) — không được mất. */
function unknownRows(no: string, known: Block[], lines: CrossLine[], cells: Cells): { rows: CrossRow[]; lines: CrossLine[] } {
  const codes = new Set(known.flatMap((b) => b.codes));
  const rest = lines.filter((l) => !codes.has(x5(l)));
  if (!rest.length) return { rows: [], lines: [] };
  const b: Block = { no: "", label: "", code: "", codes: [], machines: true };
  return { rows: [head("section", no, "Chưa gán CLH (5a) của chủng loại hàng", "", cells(rest)), ...machineRows(b, rest, cells)], lines: rest };
}

function rows5(lines: CrossLine[], cells: Cells): CrossRow[] {
  const total: CrossLine[] = [];
  const body = BLOCKS5.flatMap((sec) => {
    const secLines = sec.blocks.flatMap((b) => counted(b, of(b, lines)));
    total.push(...secLines);
    return [
      head("section", sec.no, sec.label, "", cells(secLines)),
      ...sec.blocks.flatMap((b) => [head("group", b.no, b.label, "", cells(counted(b, of(b, lines)))), ...blockRows(b, of(b, lines), cells)]),
    ];
  });
  const other = unknownRows("C", BLOCKS5.flatMap((s) => s.blocks), lines, cells);
  total.push(...other.lines);
  return [head("total", "", "Tổng Cộng", "", cells(total)), ...body, ...other.rows];
}

function rows6(lines: CrossLine[], cells: Cells): CrossRow[] {
  const one = of(THAN_NK, lines);
  const two = BLOCKS6.flatMap((b) => of(b, lines));
  const other = unknownRows("III", [THAN_NK, ...BLOCKS6], lines, cells);
  return [
    head("total", "", "Tổng than", "", cells([...one, ...two, ...other.lines])),
    head("section", "I", "Than Nguyên Khai Sản Xuất", "", cells(one)),
    ...blockRows(THAN_NK, one, cells),
    head("section", "II", "Chuyển tải công nghệ", "", cells(two)),
    // nhóm liệt kê máy xúc / dòng con thì mã hàng ghi ở dòng con; nhóm một dòng ghi ngay ở dòng nhóm
    ...BLOCKS6.flatMap((b) => [head("group", b.no, b.label, b.machines ? "" : b.code, cells(of(b, lines))), ...blockRows(b, of(b, lines), cells)]),
    ...other.rows,
  ];
}

// ---------------------------------------------------------------- cột

/** Tên đơn vị ghi đủ "PXVT1" (chủ dự án 2026-12-28: "PXVT1 chứ không phải VT1"). */
export const pxvtName = (unit: string) => unit || "Chưa gán PXVT";

const col = (h1: string, h2: string, h3: string, pick: (l: CrossLine) => boolean, measure: string, scale: number): CrossColumn => ({ h1, h2, h3, pick, measure, scale });
const sorted = (values: string[]) => [...new Set(values)].sort((a, b) => (!a ? 1 : 0) - (!b ? 1 : 0) || natural(a, b));

/** Mỗi PXVT: các chủng loại xe có số rồi "TỔNG PXVTx"; nhiều PXVT thì thêm "TỔNG CỘNG CTY". */
function vehicleColumns(volLabel: string, vol: string, tkm: string) {
  return (_cols: { cls: string; col: string }[], lines: CrossLine[]): CrossColumn[] => {
    const block = (h1: string, h2: string, pick: (l: CrossLine) => boolean) => [
      col(h1, h2, "Chuyến", pick, "tripCount", 0),
      col(h1, h2, volLabel, pick, vol, 0),
      col(h1, h2, "Tkm", pick, tkm, 0),
    ];
    const unit = (l: CrossLine) => l.x?.vehicleUnitCode ?? "";
    const units = sorted(lines.map(unit));
    return [
      ...units.flatMap((u) => [
        ...sorted(lines.filter((l) => unit(l) === u).map((l) => l.col)).flatMap((k) =>
          block(k || blankLabel("vehicleType"), pxvtName(u), (l) => unit(l) === u && l.col === k)),
        ...block(`TỔNG ${pxvtName(u)}`, pxvtName(u), (l) => unit(l) === u),
      ]),
      ...(units.length > 1 ? block("TỔNG CỘNG CTY", "", () => true) : []),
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
    extraDims: ["clh5a", "clh4a", "cargoTypeCode", "excavatorUnitCode", "vehicleUnitCode"],
    measures: ["tripCount", vol, tkm],
    fixedFilters: { class: [coal ? "Than" : "Đất"] },
    unitDim: "vehicleUnitCode",
    unitLabel: "PXVT",
    buildRows: coal ? rows6 : rows5,
    columns: vehicleColumns(coal ? "Tấn" : "m3", vol, tkm),
    footnote: coal
      ? "Dòng theo cột 5a của chuyến (CLH mẫu 5a của chủng loại hàng); các dòng a, b, c… cộng theo đơn vị xúc của máy. Cột theo từng PXVT: chủng loại xe + nhóm hạng (chở Roda tách cột _Roda). Máy xúc không có số không liệt kê."
      : "Dòng theo cột 5a của chuyến (CLH mẫu 5a của chủng loại hàng); các dòng a, b, c… cộng theo đơn vị xúc của máy. Chuyến bùn trộn / bùn chặn chỉ đếm một lần ở Đất CBSX, Đất CN (m3, Tkm cộng đủ cả phần bùn). Cột theo từng PXVT: chủng loại xe + nhóm hạng (chở Roda tách cột _Roda). Máy xúc không có số không liệt kê.",
    signers: coal ? ["Lập Biểu", "Quản Đốc"] : ["Người lập biểu", "Phòng KTVT"],
  };
}
