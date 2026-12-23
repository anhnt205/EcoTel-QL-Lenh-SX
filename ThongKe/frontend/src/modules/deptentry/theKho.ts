import { isoToDMY, parseDateLoose, parseNumber, type DeptEntry, type DeptPayload } from "./entryLogic";

/**
 * THẺ KHO THAN — Mẫu 25A-STTT-KT (file "Thẻ kho.xlsx", Thông tư 99/2025/TT-BTC). 2026-12-20: chủ dự án gửi ảnh thẻ giấy STTT để dựng lại bố cục (Tờ số riêng một dòng, 50 dòng, nút Thêm ngày) rồi chốt GIỮ phần chữ đầu mẫu + chữ ký theo file Excel.
 * Mỗi TỜ thẻ = một dòng đầu tờ (`hdr`: 1, mang các ô thông tin) + các dòng nhập / xuất (cùng khoá `card`), tối đa {@link LINES} dòng (thẻ giấy in 2 mặt, mỗi ngày 3 dòng: Nhập sau CB, Nhập bù ẩm nghiền, Xuất tiêu thụ → đủ 16 ngày + dòng tồn đầu kỳ). Máy chủ chỉ nhận mỗi bản ghi ≤ 60 ô chữ / số phẳng nên không gói cả tờ vào một bản ghi.
 */
export const LINES = 50;

/** Ô thông tin đầu tờ (gõ được) và giá trị điền sẵn theo file */
export const HEAD_FIELDS = ["donVi", "ngayLap", "toSo", "chungLoai", "dvt", "khoThan", "doTro", "nguoiLap", "tenBan"] as const;
export type HeadKey = (typeof HEAD_FIELDS)[number];
export type Head = Record<HeadKey, string>;

/** Chữ điền sẵn: Đơn vị = STTT (như thẻ giấy), Đơn vị tính = tấn; các ô còn lại để người dùng gõ */
export const DEFAULT_HEAD: Head = {
  donVi: "STTT",
  ngayLap: "",
  toSo: "1",
  chungLoai: "",
  dvt: "Tấn",
  khoThan: "",
  doTro: "",
  nguoiLap: "",
  // Tên phiên bản (2026-12-20, chủ dự án: "cho phép đặt tên các ver"): tên gọi của bản thẻ này, vd "Bản nháp", "Chốt tháng 12"; để trống được
  tenBan: "",
};

/** Một dòng nhập / xuất (mọi ô là chữ đang gõ) */
export interface Line {
  /** ngày nhập / xuất (cột B) */
  ngay: string;
  /** số hiệu chứng từ: Nhập (C) / Xuất (D) */
  ctNhap: string;
  ctXuat: string;
  /** nội dung diễn giải (E) */
  noiDung: string;
  /** số lượng Nhập (F) / Xuất (G) / Tồn (H — gõ để đặt lại số tồn, để trống = tự tính) */
  nhap: string;
  xuat: string;
  ton: string;
  /** ký xác nhận của kế toán (I) */
  ky: string;
}

export const LINE_KEYS = ["ngay", "ctNhap", "ctXuat", "noiDung", "nhap", "xuat", "ton", "ky"] as const;
export const emptyLine = (): Line => ({ ngay: "", ctNhap: "", ctXuat: "", noiDung: "", nhap: "", xuat: "", ton: "", ky: "" });
const isEmptyLine = (l: Line) => LINE_KEYS.every((k) => !l[k].trim());

export interface LineCalc {
  /** tồn sau dòng này (null = chưa có số nào) */
  ton: number | null;
  /** tồn đã gõ tay (đặt lại số tồn) */
  typed: boolean;
}

const r3 = (n: number) => Math.round(n * 1000) / 1000;

/**
 * Tồn từng dòng: tồn = tồn dòng trước + nhập − xuất (dòng đầu tính từ 0). Gõ số vào ô Tồn = đặt lại số tồn từ dòng đó (tồn đầu kỳ / sang tờ),
 * các dòng sau tính tiếp từ số đó. Dòng trống không có tồn.
 */
export function calcLines(lines: Line[]): LineCalc[] {
  let prev: number | null = null;
  return lines.map((l) => {
    if (isEmptyLine(l)) return { ton: null, typed: false };
    const typed = parseNumber(l.ton);
    const nhap = parseNumber(l.nhap);
    const xuat = parseNumber(l.xuat);
    const ton: number | null = typed !== null ? typed : prev === null && nhap === null && xuat === null ? null : r3((prev ?? 0) + (nhap ?? 0) - (xuat ?? 0));
    prev = ton ?? prev;
    return { ton, typed: typed !== null };
  });
}

/**
 * Dòng nào KHÔNG hiện số tồn tự tính: trong một ngày (dòng có ngày + các dòng liền sau chưa có ngày, vd. «Nhập CB» rồi «Xuất tiêu thụ»)
 * tồn chỉ hiện ở dòng cuối ngày, như thẻ giấy. Chỉ ẩn phần tự tính — số tồn gõ tay luôn hiện; số tồn vẫn được tính đủ để cộng dồn.
 * Thẻ không ghi ngày nào thì hiện ở mọi dòng như cũ.
 */
export function tonHidden(lines: Line[]): boolean[] {
  const out = lines.map(() => false);
  let inDay = false;
  let lastIdx = -1;
  lines.forEach((l, i) => {
    if (isEmptyLine(l)) return;
    if (l.ngay.trim()) inDay = true;
    // dòng trước cùng ngày với dòng này (dòng này chưa có ngày) → dòng trước không phải cuối ngày
    if (lastIdx >= 0 && !l.ngay.trim() && inDay) out[lastIdx] = true;
    lastIdx = i;
  });
  return out;
}

export interface Totals {
  nhap: number | null;
  xuat: number | null;
  /** tồn dòng cuối có số */
  tonCuoi: number | null;
}

export function totalsOf(lines: Line[], calc: LineCalc[]): Totals {
  let nhap: number | null = null;
  let xuat: number | null = null;
  let tonCuoi: number | null = null;
  lines.forEach((l, i) => {
    const n = parseNumber(l.nhap);
    const x = parseNumber(l.xuat);
    if (n !== null) nhap = r3((nhap ?? 0) + n);
    if (x !== null) xuat = r3((xuat ?? 0) + x);
    if (calc[i].ton !== null) tonCuoi = calc[i].ton;
  });
  return { nhap, xuat, tonCuoi };
}

/**
 * Thành phần ký cuối tờ (2026-12-23, chủ dự án: "phần thẻ kho than cho nhập động thành phần ký"): chức danh + họ tên, thêm / bớt / sửa được.
 * Mặc định 5 chức danh theo file Mẫu 25A-STTT-KT; tối đa {@link MAX_SIGNERS}.
 */
export interface Signer {
  title: string;
  name: string;
}
export const DEFAULT_SIGNER_TITLES = ["PHÒNG KCS", "PHÒNG KT", "THỦ KHO", "QUẢN ĐỐC CT.STTT", "GIÁM ĐỐC"];
export const MAX_SIGNERS = 8;
export const defaultSigners = (): Signer[] => DEFAULT_SIGNER_TITLES.map((title) => ({ title, name: "" }));

/** Một tờ thẻ đang sửa */
export interface Card {
  /** mã tờ (chung cho mọi bản ghi của tờ); trống = tờ mới */
  id: string;
  head: Head;
  lines: Line[];
  /** thành phần ký; thiếu = mặc định theo mẫu */
  signers?: Signer[];
}

/** Thành phần ký của tờ (tờ lưu trước 2026-12-23 chưa có → mặc định theo mẫu) */
export const signersOf = (card: Card): Signer[] => card.signers ?? defaultSigners();

export const newCardId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export function blankCard(over: Partial<Head> = {}, signers?: Signer[]): Card {
  return { id: "", head: { ...DEFAULT_HEAD, ...over }, lines: Array.from({ length: LINES }, emptyLine), signers: (signers ?? defaultSigners()).map((x) => ({ ...x })) };
}

/** Tờ tiếp theo: giữ thông tin đầu tờ + thành phần ký, Tờ số + 1, dòng đầu mang số tồn sang ("Tồn chuyển sang") */
export function nextCard(card: Card, tonCuoi: number | null): Card {
  const no = parseNumber(card.head.toSo);
  const next = blankCard({ ...card.head, ngayLap: "", toSo: no === null ? "" : String(no + 1), tenBan: "" }, signersOf(card));
  if (tonCuoi !== null) next.lines[0] = { ...emptyLine(), noiDung: "Tồn chuyển sang", ton: String(tonCuoi) };
  return next;
}

// ── lưu / đọc ─────────────────────────────────────────────────────────────────────────────────────────────────
const num = (s: string) => parseNumber(s);

export interface SavePlan {
  creates: DeptPayload[];
  updates: [number, DeptPayload][];
  deletes: number[];
}

export interface CardProblem {
  msg: string;
}

/** Kiểm tờ trước khi lưu: cần Ngày lập thẻ; số / ngày phải đọc được */
export function cardProblems(card: Card): string[] {
  const p: string[] = [];
  if (!parseDateLoose(card.head.ngayLap)) p.push("Ngày lập thẻ chưa nhập hoặc sai (dùng dd/MM/yyyy).");
  card.lines.forEach((l, i) => {
    if (l.ngay.trim() && !parseDateLoose(l.ngay)) p.push(`Dòng ${i + 1}: ngày «${l.ngay.trim()}» không đọc được (dùng dd/MM/yyyy).`);
    for (const [k, label] of [["nhap", "Nhập"], ["xuat", "Xuất"], ["ton", "Tồn"]] as const) if (l[k].trim() && num(l[k]) === null) p.push(`Dòng ${i + 1}: số ${label} «${l[k].trim()}» không phải số.`);
  });
  return p;
}

const text = (s: string) => s.trim() || null;

function headData(card: Card, id: string, totals: Totals): Record<string, unknown> {
  const h = card.head;
  return {
    hdr: 1,
    card: id,
    donVi: text(h.donVi),
    toSo: text(h.toSo),
    chungLoai: text(h.chungLoai),
    dvt: text(h.dvt),
    khoThan: text(h.khoThan),
    doTro: text(h.doTro),
    nguoiLap: text(h.nguoiLap),
    tenBan: text(h.tenBan),
    // thành phần ký: kySo = số người ký, kyT<n> / kyN<n> = chức danh / họ tên (ô phẳng — máy chủ chỉ nhận ô chữ / số phẳng)
    ...signerData(signersOf(card)),
    // để danh sách hiện không phải tải các dòng
    soDong: card.lines.filter((l) => !isEmptyLine(l)).length,
    tongNhap: totals.nhap,
    tongXuat: totals.xuat,
    tonCuoi: totals.tonCuoi,
  };
}

export function signerData(signers: Signer[]): Record<string, unknown> {
  const list = signers.slice(0, MAX_SIGNERS);
  const out: Record<string, unknown> = { kySo: list.length };
  list.forEach((x, i) => {
    out[`kyT${i + 1}`] = text(x.title);
    out[`kyN${i + 1}`] = text(x.name);
  });
  return out;
}

/** Thành phần ký từ bản ghi đầu tờ; tờ cũ chưa lưu (không có kySo) → mặc định theo mẫu */
export function signersFromData(d: Record<string, unknown>): Signer[] {
  const n = Number(d.kySo);
  if (d.kySo === undefined || d.kySo === null || !Number.isFinite(n)) return defaultSigners();
  return Array.from({ length: Math.max(0, Math.min(MAX_SIGNERS, Math.trunc(n))) }, (_, i) => ({ title: s(d[`kyT${i + 1}`]), name: s(d[`kyN${i + 1}`]) }));
}

function lineData(l: Line, no: number, id: string, ton: LineCalc): Record<string, unknown> {
  return {
    card: id,
    stt: no,
    ngay: parseDateLoose(l.ngay),
    ctNhap: text(l.ctNhap),
    ctXuat: text(l.ctXuat),
    noiDung: text(l.noiDung),
    nhap: num(l.nhap),
    xuat: num(l.xuat),
    // chỉ lưu số tồn gõ tay (đặt lại); số tự tính suy ra khi đọc lại
    ton: ton.typed ? num(l.ton) : null,
    ky: text(l.ky),
  };
}

const clean = (d: Record<string, unknown>) => Object.fromEntries(Object.entries(d).filter(([, v]) => v !== null && v !== undefined));

/** Bản ghi cần thêm / sửa / xoá để tờ `card` khớp với `existing` (các bản ghi đang có của tờ: đầu tờ + dòng) */
export function planSave(card: Card, existing: DeptEntry[]): { id: string; plan: SavePlan } {
  const id = card.id || newCardId();
  const reportDate = parseDateLoose(card.head.ngayLap) as string;
  const calc = calcLines(card.lines);
  const totals = totalsOf(card.lines, calc);
  const oldHead = existing.find((e) => e.data?.hdr === 1 || String(e.data?.hdr) === "1");
  const oldLines = existing.filter((e) => e !== oldHead).sort((a, b) => Number(a.data?.stt ?? 0) - Number(b.data?.stt ?? 0));
  const want: Record<string, unknown>[] = [clean(headData(card, id, totals))];
  card.lines.forEach((l, i) => {
    if (!isEmptyLine(l)) want.push(clean(lineData(l, i + 1, id, calc[i])));
  });
  const plan: SavePlan = { creates: [], updates: [], deletes: [] };
  const olds = [oldHead, ...oldLines];
  want.forEach((data, i) => {
    const payload: DeptPayload = { reportDate, data };
    const old = olds[i];
    if (old) plan.updates.push([old.id, payload]);
    else plan.creates.push(payload);
  });
  for (let i = want.length; i < olds.length; i++) if (olds[i]) plan.deletes.push((olds[i] as DeptEntry).id);
  return { id, plan };
}

const s = (v: unknown) => (v === null || v === undefined ? "" : String(v));

/** Dựng tờ từ các bản ghi đã lưu (đầu tờ + dòng) */
export function loadCard(entries: DeptEntry[]): Card | null {
  const head = entries.find((e) => String(e.data?.hdr) === "1");
  if (!head) return null;
  const d = head.data ?? {};
  const card = blankCard({
    donVi: s(d.donVi),
    ngayLap: isoToDMY(head.reportDate.slice(0, 10)),
    toSo: s(d.toSo),
    chungLoai: s(d.chungLoai),
    dvt: s(d.dvt),
    khoThan: s(d.khoThan),
    doTro: s(d.doTro),
    nguoiLap: s(d.nguoiLap),
    tenBan: s(d.tenBan),
  }, signersFromData(d));
  card.id = s(d.card);
  const lines = entries.filter((e) => e !== head).sort((a, b) => Number(a.data?.stt ?? 0) - Number(b.data?.stt ?? 0));
  for (const e of lines) {
    const x = e.data ?? {};
    const at = Math.max(0, Math.min(LINES - 1, Number(x.stt ?? 0) - 1));
    // dòng trùng số thứ tự (không nên có) → chỗ trống kế tiếp
    let i = at;
    while (i < LINES && !isEmptyLine(card.lines[i])) i++;
    if (i >= LINES) continue;
    card.lines[i] = {
      ngay: x.ngay ? isoToDMY(s(x.ngay)) : "",
      ctNhap: s(x.ctNhap),
      ctXuat: s(x.ctXuat),
      noiDung: s(x.noiDung),
      nhap: s(x.nhap),
      xuat: s(x.xuat),
      ton: s(x.ton),
      ky: s(x.ky),
    };
  }
  return card;
}

/** Dòng danh sách tờ (từ bản ghi đầu tờ) */
export interface CardRow {
  id: string;
  donVi: string;
  ngayLap: string;
  ngayLapIso: string;
  toSo: string;
  khoThan: string;
  chungLoai: string;
  dvt: string;
  doTro: string;
  nguoiLap: string;
  tenBan: string;
  soDong: string;
  tongNhap: string;
  tongXuat: string;
  tonCuoi: string;
}

export function cardRowOf(e: DeptEntry): CardRow {
  const d = e.data ?? {};
  const iso = e.reportDate.slice(0, 10);
  return {
    id: s(d.card),
    donVi: s(d.donVi),
    ngayLap: isoToDMY(iso),
    ngayLapIso: iso,
    toSo: s(d.toSo),
    khoThan: s(d.khoThan),
    chungLoai: s(d.chungLoai),
    dvt: s(d.dvt),
    doTro: s(d.doTro),
    nguoiLap: s(d.nguoiLap),
    tenBan: s(d.tenBan),
    soDong: s(d.soDong),
    tongNhap: s(d.tongNhap),
    tongXuat: s(d.tongXuat),
    tonCuoi: s(d.tonCuoi),
  };
}

/**
 * Dán khối từ Excel vào các dòng, bắt đầu ở dòng `row`, cột `col` (cột theo file: Ngày | CT nhập | CT xuất | Nội dung | Nhập | Xuất | Tồn | Ký).
 * Dán từ ô đầu cả dòng có cột SỐ TT của file → bỏ cột STT (cột Ngày không bao giờ là số nguyên nhỏ). Ô "-" = trống. Trả dòng mới + số dòng dán.
 */
export function pasteGrid(lines: Line[], row: number, col: number, grid: string[][]): { lines: Line[]; count: number } {
  const wide = col === 0 && grid.some((r) => /^\d{1,3}$/.test((r[0] ?? "").trim()));
  const data = wide ? grid.map((r) => r.slice(1)) : grid;
  const out = lines.map((l) => ({ ...l }));
  let count = 0;
  data.forEach((r, dr) => {
    const i = row + dr;
    if (i >= LINES) return;
    count++;
    r.forEach((raw, dc) => {
      const k = LINE_KEYS[col + dc];
      if (!k) return;
      const v = raw.trim();
      out[i][k] = v === "-" ? "" : v;
    });
  });
  // Tồn dán từ Excel là kết quả công thức: trùng số tự tính thì bỏ (không coi là «gõ tay đặt lại»), chỉ giữ số khác tự tính (vd. tồn đầu kỳ)
  if (LINE_KEYS.indexOf("ton") >= col && LINE_KEYS.indexOf("ton") < col + (data[0]?.length ?? 0)) {
    for (let dr = 0; dr < data.length; dr++) {
      const i = row + dr;
      if (i >= LINES || !out[i].ton.trim()) continue;
      const typed = parseNumber(out[i].ton);
      if (typed === null) continue;
      const auto = calcLines(out.map((l, j) => (j === i ? { ...l, ton: "" } : l)))[i].ton;
      if (auto !== null && Math.abs(auto - typed) < 0.0005) out[i].ton = "";
    }
  }
  return { lines: out, count };
}

// ── điền sẵn như thẻ giấy ─────────────────────────────────────────────────────────────────────────────────────
/** Ba dòng của MỘT NGÀY trên thẻ giấy: hai dòng nhập (chứng từ in sẵn "N-") rồi dòng xuất (chứng từ in sẵn "X-") */
export const DAY_LINES: { noiDung: string; kind: "nhap" | "xuat" }[] = [
  { noiDung: "Nhập sau CB", kind: "nhap" },
  { noiDung: "Nhập bù ẩm nghiền", kind: "nhap" },
  { noiDung: "Xuất tiêu thụ", kind: "xuat" },
];

const dayLine = (ngay: string, d: (typeof DAY_LINES)[number]): Line => ({
  ...emptyLine(),
  ngay,
  ctNhap: d.kind === "nhap" ? "N-" : "",
  ctXuat: d.kind === "xuat" ? "X-" : "",
  noiDung: d.noiDung,
});

/** Dòng "Số tồn đầu kỳ" (số gõ vào ô Tồn) */
export const openingLine = (): Line => ({ ...emptyLine(), noiDung: "Số tồn đầu kỳ" });

/**
 * Thêm một ngày (3 dòng như thẻ giấy) vào chỗ trống đầu tiên sau dòng cuối đã dùng. `ngay` = dd/MM/yyyy.
 * Hết chỗ (không đủ 3 dòng) → trả null.
 */
export function addDay(lines: Line[], ngay: string): { lines: Line[]; at: number } | null {
  let last = -1;
  lines.forEach((l, i) => {
    if (!isEmptyLine(l)) last = i;
  });
  const at = last + 1;
  if (at + DAY_LINES.length > lines.length) return null;
  const out = lines.map((l) => ({ ...l }));
  DAY_LINES.forEach((d, j) => (out[at + j] = dayLine(ngay, d)));
  return { lines: out, at };
}

/** Ngày kế tiếp (dd/MM/yyyy) của dòng cuối có ngày; không có thì `fallback` (thường = ngày lập thẻ) */
export function nextDayAfter(lines: Line[], fallback: string): string {
  for (let i = lines.length - 1; i >= 0; i--) {
    const iso = parseDateLoose(lines[i].ngay);
    if (iso) {
      const d = new Date(`${iso}T00:00:00Z`);
      d.setUTCDate(d.getUTCDate() + 1);
      return isoToDMY(d.toISOString().slice(0, 10));
    }
  }
  return fallback;
}

/** Số ngày trọn vẹn (3 dòng) còn nhét vừa trong tờ, tính từ chỗ trống đầu tiên sau dòng cuối đã dùng */
export function daysThatFit(lines: Line[]): number {
  let last = -1;
  lines.forEach((l, i) => {
    if (!isEmptyLine(l)) last = i;
  });
  return Math.max(0, Math.floor((lines.length - (last + 1)) / DAY_LINES.length));
}

/** Các ngày (ISO) từ `fromIso` đến `toIso` (gồm cả hai đầu); sai thứ tự / không đọc được → [] */
export function daysBetween(fromIso: string, toIso: string): string[] {
  const a = Date.parse(`${fromIso}T00:00:00Z`);
  const b = Date.parse(`${toIso}T00:00:00Z`);
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return [];
  const out: string[] = [];
  for (let t = a; t <= b && out.length < 400; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/**
 * Thêm mỗi ngày trong khoảng từ → đến (3 dòng/ngày, nối sau dòng cuối đã dùng). Không đủ chỗ cho cả khoảng → null (không thêm gì).
 * Trả dòng mới, số ngày đã thêm và vị trí dòng đầu tiên thêm.
 */
export function addDayRange(lines: Line[], fromIso: string, toIso: string): { lines: Line[]; days: number; at: number } | null {
  const days = daysBetween(fromIso, toIso);
  if (!days.length || days.length > daysThatFit(lines)) return null;
  let cur = lines;
  let at = -1;
  for (const d of days) {
    const r = addDay(cur, isoToDMY(d));
    if (!r) return null;
    if (at < 0) at = r.at;
    cur = r.lines;
  }
  return { lines: cur, days: days.length, at };
}
