/**
 * B4 — Bản thanh toán sản lượng than - đất phân xưởng vận tải: dòng cố định đúng tờ mẫu "Bảng thanh toán lương" (chủ dự án gửi ảnh
 * PXVT1, 4, 5, 6, 9 tháng 11/2026). Mỗi dòng cộng theo MÃ HÀNG TTL như công thức Excel; ngày lễ tách khối riêng (mẫu: ngày thường /
 * ngày lễ / tổng cộng). Hàm thuần — có test (tests/b4.test.ts).
 */
import { foldVi, type CrossLine, type CrossRow } from "./crossForm";

/** So mã không phân biệt hoa thường, dấu, khoảng trắng, chấm, gạch: "Cám 7_8" = "cam7_8", "DAT thai" = "DAT_thai". */
const norm = (s: string) => foldVi(s).replace(/[^a-z0-9]/g, "");

interface Def {
  kind: "section" | "group" | "row" | "note";
  label: string;
  codes: string[];
  /** dòng mẫu ẩn khi không có số (vd Cám 6, Bùn trộn CN) */
  optional?: boolean;
}

const COAL = ["thansx", "thancn", "cam34", "cam6", "cam78", "cbdd", "basang", "bunctnb", "don", "nkst", "cucxo", "nkcucnt", "ddltbun", "spntbaichua", "ddltbaichua"];
const MIX = ["buntron", "dbtron", "buntroncn", "dbtroncn"];
const BLOCKED = ["bchan", "dbchan", "bchancn", "dbchancn"];
const XIT_DDLT = ["xitspnt", "xitloaispnt"];

/** Số La Mã cuối biểu khác nhau theo phân xưởng đúng như tờ mẫu (PXVT4, PXVT9: V, VI, VIII; còn lại VI, V, VII). */
function defs(unit: string): Def[] {
  const alt = /^PXVT(4|9)$/i.test(unit);
  const s = (label: string, codes: string[], optional?: boolean): Def => ({ kind: "section", label, codes, optional });
  const g = (label: string, codes: string[]): Def => ({ kind: "group", label, codes });
  const r = (label: string, codes: string[], optional?: boolean): Def => ({ kind: "row", label, codes, optional });
  const n = (label: string, codes: string[], optional?: boolean): Def => ({ kind: "note", label, codes, optional });
  return [
    s("I/ V/c đất nguyên khối :", ["datnk"]),
    s("II/ V/c Than", COAL),
    r("1- Than N. Khai SX", ["thansx"]),
    r("- Than N. Khai CN", ["thancn"]),
    r("- Than sạch chuyển tải", ["cam34", "cam6", "cam78"]),
    n("+ Cám 3 + 4a", ["cam34"]),
    n("+ Cám 6", ["cam6"], true),
    n("+ Cám 7+8", ["cam78"]),
    r("- ĐĐLT (CBDD)", ["cbdd"]),
    r("- Nguyên khai CBDD", ["basang"]),
    r("- Bùn 3b", ["bunctnb"], true),
    r("- Don", ["don"], true),
    r("- Nguyên khai CB cục", ["nkst"]),
    r("- Cục xô", ["cucxo"]),
    r("- NK CB cục nhặt tay", ["nkcucnt"]),
    r("- Đất đá lẫn than bùn", ["ddltbun"], true),
    r("- ĐĐLT (bãi chứa)", ["spntbaichua", "ddltbaichua"]),
    s("III/ Đất ướt", ["datuot"]),
    s("IV/ Bùn + Đất xử lý bùn", [...MIX, ...BLOCKED]),
    g("1. Đất đá trộn bùn", MIX),
    n("Bùn trộn", ["buntron"]),
    n("Đất trộn bùn", ["dbtron"]),
    n("Bùn trộn CN", ["buntroncn"], true),
    n("Đất trộn bùn CN", ["dbtroncn"], true),
    g("2. Bùn chặn đất đá", BLOCKED),
    n("Bùn chặn", ["bchan"]),
    n("Đất bùn chặn", ["dbchan"]),
    n("Bùn chặn CN", ["bchancn"], true),
    n("Đất bùn chặn CN", ["dbchancn"], true),
    s("Đất đá lẫn than xúc dọn", ["ddltxucdon"], true),
    s(`${alt ? "V" : "VI"}/ Đá loại nhà sàng (xít loại từ NK)`, ["daloaink"]),
    s(`${alt ? "VI" : "V"}/ Đá xít`, ["xitctnb", ...XIT_DDLT]),
    r("Đá loại từ NK (CN)", ["xitctnb"]),
    r("Đá loại từ ĐĐLT", XIT_DDLT),
    s("VI/ Tổng ĐĐLT từ vỉa:", ["spntvia"]),
    s(`${alt ? "VIII" : "VII"}/ Đất thải`, ["datthai"]),
    s("Đất thải PCMB", ["thaipcmb"], true),
  ];
}

/** Cột TKm của khối "Tổng" (khối đầu: C.độ BQ, M3/Tấn, TKm) — dòng "Cộng" của mẫu chỉ ghi ô này. */
const TOTAL_TKM = 2;

function block(lines: CrossLine[], cells: (sub: CrossLine[]) => (number | null)[], unit: string): CrossRow[] {
  const list = defs(unit);
  const known = new Set(list.flatMap((d) => d.codes));
  const code = new Map(lines.map((l) => [l, norm(l.row)]));
  const rows: CrossRow[] = [];
  for (const d of list) {
    const sub = lines.filter((l) => d.codes.includes(code.get(l)!));
    if (d.optional && !sub.length) continue;
    rows.push({ kind: d.kind, no: "", label: d.label, cells: cells(sub) });
  }
  // mã ngoài mẫu (hoặc chuyến chưa có mã hàng) vẫn hiện thành dòng riêng — không để số rơi mất khỏi "Cộng"
  const others = new Map<string, CrossLine[]>();
  for (const l of lines) if (!known.has(code.get(l)!)) (others.get(l.row) ?? others.set(l.row, []).get(l.row)!).push(l);
  for (const [name, sub] of others) rows.push({ kind: "section", no: "", label: `Chưa xếp dòng — mã hàng: ${name || "(trống)"}`, cells: cells(sub) });
  rows.push({ kind: "total", no: "", label: "Cộng", cells: cells(lines).map((v, i) => (i === TOTAL_TKM ? v : null)) });
  return rows;
}

export function b4Rows(lines: CrossLine[], cells: (sub: CrossLine[]) => (number | null)[], unit = "", holidays: number[] = []): CrossRow[] {
  const off = new Set(holidays);
  const holiday = lines.filter((l) => off.has(Number(l.x?.day)));
  if (!holiday.length) return block(lines, cells, unit);
  const normal = lines.filter((l) => !off.has(Number(l.x?.day)));
  const days = [...new Set(holiday.map((l) => Number(l.x?.day)))].sort((a, b) => a - b);
  const head = (label: string): CrossRow => ({ kind: "total", no: "", label, cells: cells([]) });
  return [
    ...block(normal, cells, unit),
    head(`NGÀY LỄ (ngày ${days.join(", ")})`),
    ...block(holiday, cells, unit),
    head("TỔNG CỘNG (ngày thường + ngày lễ)"),
    ...block(lines, cells, unit),
  ];
}

/** Ngày lễ dương lịch cố định; lễ âm lịch (Tết, Giỗ Tổ) và ngày nghỉ liền kề 2/9 người dùng gõ thêm ở ô "Ngày lễ". */
const SOLAR: Record<number, number[]> = { 1: [1], 4: [30], 5: [1], 9: [2], 11: [24] };
export const defaultHolidays = (month: number) => SOLAR[month] ?? [];

/** "24" / "1, 2" → [24] / [1, 2]; bỏ chữ lạ, ngày ngoài 1–31. */
export const parseDays = (text: string) => [...new Set((text.match(/\d+/g) ?? []).map(Number).filter((d) => d >= 1 && d <= 31))];
