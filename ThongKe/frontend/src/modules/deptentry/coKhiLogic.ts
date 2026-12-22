/**
 * Cơ khí cầu đường — bảng ca máy gạt / máy san (2026-12-15, chủ dự án gửi file "GIỜ GẠT TH11-2026", sheet "Chi tiết giờ gạt").
 *
 * Công thức NHIÊN LIỆU ĐỊNH MỨC lấy NGUYÊN từ sheet đó (cột BS…BV), khác nhau theo DÒNG MÁY:
 *   D155A (155.x):     (KT1+KT2+KT3+STTT+Khoan+Đơn vị khác)×18 + (PCMB+Duy tu+Sửa chữa)×17 + Bãi thải×23 + Cơi cạp×27   × K
 *   D8R / D8T / D8:    như trên với 19 / 17 / 23 / 28                                                                  × K
 *   CAT 14M (14M.x):   (Giờ HĐ − Di chuyển) × 15 × K
 *   CAT 14 (14.x):     (Giờ HĐ − Di chuyển) × 16 × K
 *   H6 / C3 / V1:      Giờ HĐ × 13 / 10,5 / 15 × K   (tính cả giờ di chuyển)
 * Di chuyển không tính định mức (trừ H6 / C3 / V1). K = "Hệ số loại" của máy (sheet "Định Mức" cột M), nhập ở bảng ca và lấy lại
 * từ ca trước. Đổi định mức = sửa bảng RATES dưới đây.
 */

/** Khoá các ô giờ theo công việc (EntryField.key của CO_KHI_CONFIG) — đúng thứ tự cột của sheet Excel. */
export const JOB_KEYS = ["kt1", "kt2", "kt3", "sttt", "khoan", "pcmb", "suaChua", "diChuyen", "baiThai", "coiCap", "dvKhac"] as const;
/** "Gạt duy tu, sửa chữa đường, nền đường" = Giờ HĐ − mọi công việc khác (Excel cột BE = I − M − Q − …). */
export const DUY_TU_KEY = "duyTu";

export type Bucket = "xuc" | "duyTu" | "baiThai" | "coiCap" | "diChuyen";
const BUCKET: Record<(typeof JOB_KEYS)[number] | typeof DUY_TU_KEY, Bucket> = {
  kt1: "xuc",
  kt2: "xuc",
  kt3: "xuc",
  sttt: "xuc",
  khoan: "xuc",
  dvKhac: "xuc",
  pcmb: "duyTu",
  suaChua: "duyTu",
  duyTu: "duyTu",
  baiThai: "baiThai",
  coiCap: "coiCap",
  diChuyen: "diChuyen",
};

interface Line {
  /** tên dòng máy — hiện ở dòng nhóm của bảng ca */
  name: string;
  test: RegExp;
  /** lít / giờ theo nhóm công việc */
  rate: Record<Bucket, number>;
}
const flat = (n: number, diChuyen = 0): Record<Bucket, number> => ({ xuc: n, duyTu: n, baiThai: n, coiCap: n, diChuyen });

/** Thứ tự = thứ tự nhóm trong bảng ca (như sheet Excel). */
export const LINES: Line[] = [
  { name: "Máy gạt D155A", test: /^(155\.|g\.d1[15]5a)/i, rate: { xuc: 18, duyTu: 17, baiThai: 23, coiCap: 27, diChuyen: 0 } },
  { name: "Máy gạt CAT D8", test: /^(g\.)?d8/i, rate: { xuc: 19, duyTu: 17, baiThai: 23, coiCap: 28, diChuyen: 0 } },
  { name: "Máy san CAT 14M", test: /^(g\.)?14m/i, rate: flat(15) },
  { name: "Máy san CAT 14", test: /^(g\.)?14[.-]/i, rate: flat(16) },
  { name: "Máy H6", test: /^h6\.?$/i, rate: flat(13, 13) },
  { name: "Máy C3", test: /^c3\.?$/i, rate: flat(10.5, 10.5) },
  { name: "Máy V1", test: /^v1\.?$/i, rate: flat(15, 15) },
];
const OTHER = "Máy khác";

export const lineOf = (code: string): Line | null => LINES.find((l) => l.test.test(code.trim())) ?? null;
export const lineName = (code: string) => lineOf(code)?.name ?? OTHER;
/**
 * NHÓM MÁY hiện trên bảng (2026-12-16, chủ dự án: "group thành các nhóm", "thứ tự thiết bị như trong file"). Máy san 14M và 14 chung
 * một nhóm vì file xếp xen theo số (14M.5…14M.9, 14.10, 14M.11, 14M.12, 14.13…).
 */
export const GROUPS = ["Máy gạt D155A", "Máy gạt CAT D8", "Máy san CAT 14M / 14", "Máy H6, C3, V1"] as const;
const GROUP_OF_LINE = [0, 1, 2, 2, 3, 3, 3];
const lineIndex = (code: string) => LINES.findIndex((l) => l.test.test(code.trim()));
const groupIndex = (code: string) => {
  const i = lineIndex(code);
  return i < 0 ? GROUPS.length : GROUP_OF_LINE[i];
};
export const groupName = (code: string) => GROUPS[groupIndex(code)] ?? OTHER;
/** số cuối của mã: 155.12 → 12, D8R.10 → 10, 14M.5 → 5, G.D115A-17. → 17 */
const lastNumber = (code: string) => Number(/(\d+)\D*$/.exec(code)?.[1] ?? Number.MAX_SAFE_INTEGER);

const natural = new Intl.Collator("vi", { numeric: true, sensitivity: "base" });

/** So sánh theo thứ tự máy của sheet "Chi tiết giờ gạt": nhóm → (H6, C3, V1 cố định) → số cuối của mã → mã. */
export function compareMachines(a: string, b: string): number {
  const ga = groupIndex(a);
  const gb = groupIndex(b);
  if (ga !== gb) return ga - gb;
  if (ga === 3) return lineIndex(a) - lineIndex(b);
  return lastNumber(a) - lastNumber(b) || natural.compare(a, b);
}

/** Máy của bảng = thiết bị nhóm MÁY thuộc đơn vị Cơ khí cầu đường, chia nhóm, xếp như file. */
export function coKhiMachineItems(all: { id?: number; code?: string | null; departmentName?: string | null }[]) {
  return all
    .filter((d) => d.code && /cơ khí/i.test((d.departmentName ?? "").normalize("NFC")))
    .map((d) => ({ id: d.id, code: (d.code as string).trim(), name: "", machineTypeName: groupName(d.code as string) }))
    .sort((a, b) => compareMachines(a.code, b.code));
}

type Num = (key: string) => number | null;
const r2 = (n: number) => Math.round(n * 100) / 100;

/** Khoá cột giờ của một dòng: cột có sẵn + cột thêm (`dv_*` / `cv_*`) đang có trong dòng. */
const jobKeysOfRow = (row?: Record<string, unknown>): string[] => [...JOB_KEYS, ...Object.keys(row ?? {}).filter((k) => /^(dv|cv)_[a-z0-9]+$/.test(k))];
/** Nhóm định mức của một khoá cột giờ: cột có sẵn theo bảng BUCKET, cột đơn vị thêm như xúc, cột công việc thêm như duy tu. */
export const bucketOf = (key: string): Bucket => (BUCKET as Record<string, Bucket>)[key] ?? (key.startsWith("dv_") ? "xuc" : "duyTu");

/** Giờ duy tu = Giờ HĐ − các công việc khác (kể cả cột thêm có trong `row`); chưa có Giờ HĐ → trống. */
export function duyTuOf(num: Num, row?: Record<string, unknown>): number | null {
  const h = num("hours");
  if (h === null) return null;
  return r2(jobKeysOfRow(row).reduce((s, k) => s - (num(k) ?? 0), h));
}

/** NL định mức (lít) của một dòng theo dòng máy × K. Không biết dòng máy / chưa có K / chưa có giờ nào → trống. */
export function fuelNormOf(machine: string, num: Num, row?: Record<string, unknown>): number | null {
  return fuelNormParts(machine, num("kFactor"), [...jobKeysOfRow(row), DUY_TU_KEY].map((key) => [bucketOf(key), num(key)] as const));
}

/**
 * Tổng giờ hoạt động như cột BJ của file "Chi tiết giờ gạt" = cộng mọi cột giờ (kể cả duy tu) − Giờ → cột SOÁT, đúng thì = 0
 * (2026-12-17, chủ dự án: "xem lại công thức cột Giờ hoạt động đang sai"); chưa có giờ nào → trống.
 */
export function hoursTotalOf(num: Num, row?: Record<string, unknown>): number | null {
  const h = num("hours");
  let any = h !== null;
  let sum = -(h ?? 0);
  for (const k of [...jobKeysOfRow(row), DUY_TU_KEY]) {
    const v = k === DUY_TU_KEY ? duyTuOf(num, row) : num(k);
    if (v === null) continue;
    any = true;
    sum += v;
  }
  return any ? r2(sum) : null;
}

/** Như fuelNormOf nhưng nhận thẳng danh sách (nhóm định mức, số giờ) — dùng cho bảng tháng có cột thêm tuỳ ý. */
export function fuelNormParts(machine: string, k: number | null, parts: readonly (readonly [Bucket, number | null])[]): number | null {
  const line = lineOf(machine ?? "");
  if (!line || k === null) return null;
  let any = false;
  let sum = 0;
  for (const [bucket, h] of parts) {
    if (h === null) continue;
    any = true;
    sum += h * line.rate[bucket];
  }
  return any ? r2(sum * k) : null;
}

// ── CỘT GIỜ THEO ĐƠN VỊ / CÔNG VIỆC của bảng tháng (2026-12-16, chủ dự án: "CTKT1, CTKT2, CTKT3, STTT, CTK … chọn sẵn đơn vị nhưng
// để động để người dùng có thể thêm đơn vị khác"; "Phòng chống mưa bão, Sửa chữa, Di chuyển, … thay vì dạng chọn thì để dạng gõ
// text và có thể thêm tuỳ ý"). Cột đơn vị: tiêu đề chọn từ danh mục Đơn vị (lưu MÃ đơn vị). Cột công việc: tiêu đề gõ tự do.
// Cột có sẵn giữ khoá cũ (kt1… dvKhac) để định mức đúng nhóm như file; cột thêm: đơn vị `dv_*` tính định mức như xúc / khai thác,
// công việc `cv_*` tính như duy tu (17 lít/giờ với D155A / D8). Tên cột lưu kèm mỗi bản ghi ở khoá `lbl_<khoá cột>` (chỉ cột thêm
// và cột có sẵn đã đổi tên) — máy chủ chỉ nhận giá trị chữ / số, không nhận đối tượng lồng (DeptEntryValidator).

export interface JobCol {
  key: string;
  /** tên cột: mã đơn vị (cột đơn vị) hoặc chữ gõ (cột công việc) */
  label: string;
  kind: "unit" | "work";
  bucket: Bucket;
  /** cột có sẵn (không xoá được) */
  preset?: boolean;
}

export const UNIT_PRESETS: readonly JobCol[] = [
  { key: "kt1", label: "CTKT1", kind: "unit", bucket: "xuc", preset: true },
  { key: "kt2", label: "CTKT2", kind: "unit", bucket: "xuc", preset: true },
  { key: "kt3", label: "CTKT3", kind: "unit", bucket: "xuc", preset: true },
  { key: "sttt", label: "STTT", kind: "unit", bucket: "xuc", preset: true },
  { key: "khoan", label: "CTK", kind: "unit", bucket: "xuc", preset: true },
];
export const WORK_PRESETS: readonly JobCol[] = [
  { key: "pcmb", label: "Phòng chống mưa bão", kind: "work", bucket: "duyTu", preset: true },
  { key: "suaChua", label: "Sửa chữa", kind: "work", bucket: "duyTu", preset: true },
  { key: "diChuyen", label: "Di chuyển", kind: "work", bucket: "diChuyen", preset: true },
  { key: "baiThai", label: "Bãi thải", kind: "work", bucket: "baiThai", preset: true },
  { key: "coiCap", label: "Cơi, cạp đầu đường, mở đường, làm đường, đổ đất", kind: "work", bucket: "coiCap", preset: true },
  { key: "dvKhac", label: "Đơn vị khác", kind: "work", bucket: "xuc", preset: true },
];
export const DUY_TU_LABEL = "Gạt duy tu, sửa chữa đường, nền đường";
const PRESET_COLS = [...UNIT_PRESETS, ...WORK_PRESETS];
/** cột giờ "Đơn vị khác" (cột công việc có sẵn, định mức như xúc) — đứng ngay sau CTK */
export const OTHER_UNIT_KEY = "dvKhac";

/** khoá là cột giờ theo đơn vị / công việc (có sẵn hoặc thêm) */
export const isJobKey = (key: string) => PRESET_COLS.some((c) => c.key === key) || /^(dv|cv)_[a-z0-9]+$/.test(key);
/** tên mặc định của cột có sẵn (không phải cột có sẵn → undefined) */
export const presetLabel = (key: string) => PRESET_COLS.find((c) => c.key === key)?.label;

/** Khoá lưu tên cột trong data: `lbl_<khoá cột>`. */
export const LABEL_PREFIX = "lbl_";
export const labelKey = (key: string) => `${LABEL_PREFIX}${key}`;
/** Máy chủ nhận tối đa 60 khoá trong data mỗi bản ghi (DeptEntryValidator.MAX_KEYS). */
export const MAX_DATA_KEYS = 60;

/** Tên cột cần lưu kèm bản ghi: cột thêm luôn lưu, cột có sẵn chỉ lưu khi đã đổi khác tên mặc định. */
export const labelToStore = (key: string, label: string): string | null => {
  const t = label.trim();
  if (!t) return null;
  return presetLabel(key) === t ? null : t;
};

/** Tên cột đã lưu trong MỘT bản ghi ({khoá cột: tên}); đọc cả dạng cũ `cols` (đối tượng) nếu có. */
export function storedLabelsOf(data: Record<string, unknown> | null | undefined): Record<string, string> {
  const out: Record<string, string> = {};
  if (!data) return out;
  const cols = data.cols;
  if (cols && typeof cols === "object") for (const [k, v] of Object.entries(cols as Record<string, unknown>)) if (typeof v === "string" && v.trim()) out[k] = v.trim();
  for (const [k, v] of Object.entries(data)) if (k.startsWith(LABEL_PREFIX) && typeof v === "string" && v.trim()) out[k.slice(LABEL_PREFIX.length)] = v.trim();
  return out;
}

/**
 * Tên cột cho BẢNG DANH SÁCH / FILE EXCEL từ nhiều bản ghi: mỗi khoá lấy tên gặp nhiều nhất (cột có sẵn chưa đổi tên tính là tên
 * mặc định), cùng danh sách khoá cột thêm đã có số liệu theo thứ tự gặp.
 */
export function jobColsOfEntries(datas: readonly (Record<string, unknown> | null | undefined)[]): JobCol[] {
  const votes = new Map<string, Map<string, number>>();
  const keys: string[] = [];
  for (const d of datas) {
    if (!d) continue;
    const stored = storedLabelsOf(d);
    for (const [k, v] of Object.entries(d)) {
      if (!isJobKey(k) || v === null || v === undefined || v === "") continue;
      keys.push(k);
      const label = stored[k] ?? presetLabel(k) ?? "";
      if (!label) continue;
      const m = votes.get(k) ?? new Map<string, number>();
      m.set(label, (m.get(label) ?? 0) + 1);
      votes.set(k, m);
    }
  }
  const labels: Record<string, string> = {};
  for (const [k, m] of votes) labels[k] = [...m.entries()].sort((a, b) => b[1] - a[1])[0][0];
  return jobColsOf(labels, keys);
}

/** Cột thêm mới (khoá ngẫu nhiên ngắn, không trùng `taken`). */
export function newJobCol(kind: "unit" | "work", label: string, taken: readonly string[]): JobCol {
  let key = "";
  do key = `${kind === "unit" ? "dv" : "cv"}_${Math.random().toString(36).slice(2, 8)}`;
  while (taken.includes(key));
  return { key, label, kind, bucket: kind === "unit" ? "xuc" : "duyTu" };
}

/**
 * Bộ cột của bảng: cột có sẵn (tên đổi theo `labels` nếu đã lưu tên khác) + cột thêm đã có số liệu (`keys`), cột đơn vị trước, cột công
 * việc sau, mỗi loại: có sẵn trước rồi tới cột thêm theo thứ tự gặp.
 */
export function jobColsOf(labels: Record<string, string>, keys: readonly string[]): JobCol[] {
  const extra = (kind: "unit" | "work") =>
    keys.filter((k, i) => keys.indexOf(k) === i && k.startsWith(kind === "unit" ? "dv_" : "cv_")).map((k) => ({ ...newJobCol(kind, labels[k] ?? "", []), key: k }));
  const preset = (list: readonly JobCol[]) => list.map((c) => ({ ...c, label: labels[c.key]?.trim() || c.label }));
  // cột "Đơn vị khác" đứng NGAY SAU CTK (2026-12-22, chủ dự án: "cột Đơn vị khác để sau cột CTK"); cột đơn vị thêm đứng sau nó
  const work = preset(WORK_PRESETS);
  const other = work.filter((c) => c.key === OTHER_UNIT_KEY);
  return [...preset(UNIT_PRESETS), ...other, ...extra("unit"), ...work.filter((c) => c.key !== OTHER_UNIT_KEY), ...extra("work")];
}

/** Cột tối thiểu để căn khối dán (Col của CoKhiMonthModal). */
export interface PasteCol {
  input?: unknown;
  sumCol?: boolean;
  group?: string;
}

/**
 * Căn vị trí bắt đầu khi DÁN khối từ Excel vào biểu Cơ khí tháng (2026-12-22, chủ dự án: "copy đang bị nhảy cột, user sẽ cop cả cột
 * disable nên bạn tự nhảy nhé"). Người dùng copy từ file bắt đầu ở cột TỰ TÍNH (CỘNG, LŨY KẾ, NL định mức…) nhưng trên biểu không bấm
 * vào được ô tự tính → đặt chuột ở ô nhập ngay sau → cả khối lệch sang phải. Thử lùi điểm bắt đầu qua các cột tự tính liền bên trái ô
 * đang đứng (tối đa 8 cột), chấm điểm mỗi cách căn bằng chính số trong khối: mỗi cột CỘNG của một nhóm ca (CA1, CA2, CA3, CỘNG cùng nhóm)
 * mà CỘNG = CA1 + CA2 + CA3 được +1, khác thì −1. Chỉ lùi khi điểm CAO HƠN hẳn cách căn tại ô đang đứng; không có tín hiệu thì giữ nguyên.
 */
export function pasteStart(grid: readonly (readonly string[])[], layout: readonly PasteCol[], pos: number, num: (raw: string) => number | null): number {
  let back = 0;
  while (back < 8 && pos - back - 1 >= 0 && !layout[pos - back - 1].input) back++;
  if (!back) return pos;
  const score = (start: number) => {
    let s = 0;
    for (const line of grid) {
      for (let i = start + 3; i < start + line.length && i < layout.length; i++) {
        const c = layout[i];
        if (!c.sumCol || !c.group) continue;
        const parts = [layout[i - 3], layout[i - 2], layout[i - 1]];
        if (parts.some((p) => p.sumCol || p.group !== c.group)) continue;
        const cells = [line[i - start - 3], line[i - start - 2], line[i - start - 1]].map((v) => num(v ?? ""));
        const total = num(line[i - start] ?? "");
        if (total === null && cells.every((v) => v === null)) continue;
        const sum = cells.reduce<number>((a, v) => a + (v ?? 0), 0);
        s += Math.abs(sum - (total ?? 0)) <= 0.05 ? 1 : -1;
      }
    }
    return s;
  };
  let best = pos;
  let bestScore = score(pos);
  for (let k = 1; k <= back; k++) {
    const sc = score(pos - k);
    if (sc > bestScore) {
      best = pos - k;
      bestScore = sc;
    }
  }
  return best;
}

/**
 * Dòng CỘNG trong khối dán (2026-12-22, chủ dự án: "khi copy tôi cop cả hàng cộng ở cuối mỗi máy, bạn tự động nhảy qua cho tôi nhé").
 * Dòng cộng của file = dòng có chữ "Cộng"/"Tổng", HOẶC dòng mà số ở nhiều cột bằng tổng các dòng phía trên (từ dòng cộng trước):
 * ít nhất 2 cột khớp tổng của ≥ 2 dòng có số, và số cột khớp nhiều hơn số cột lệch (cột tồn cuối / lũy kế / hệ số của dòng cộng không phải tổng).
 * Trả chỉ số các dòng cộng trong khối.
 */
export function sumLinesOf(grid: readonly (readonly string[])[], num: (raw: string) => number | null): Set<number> {
  const out = new Set<number>();
  let runStart = 0;
  grid.forEach((line, i) => {
    // chữ chỉ xét Ô ĐẦU dòng (ô ghi chú cuối dòng có thể có chữ "tổng…")
    const text = /^(cộng|tổng)/i.test((line[0] ?? "").trim());
    let strong = 0;
    let miss = 0;
    if (!text && i - runStart >= 2) {
      const run = grid.slice(runStart, i);
      const width = Math.max(line.length, ...run.map((l) => l.length));
      for (let j = 0; j < width; j++) {
        const v = num(line[j] ?? "");
        const vals = run.map((l) => num(l[j] ?? "") ?? 0);
        const s = vals.reduce((a, b) => a + b, 0);
        const nonzero = vals.filter((x) => x !== 0).length;
        if ((v ?? 0) === 0 && s === 0) continue;
        if (Math.abs((v ?? 0) - s) <= Math.max(0.05, Math.abs(s) * 0.002)) {
          if (nonzero >= 2) strong++;
        } else miss++;
      }
    }
    if (text || (strong >= 2 && strong > miss)) {
      out.add(i);
      runStart = i + 1;
    }
  });
  // Máy KHÔNG có số cả tháng: dòng cộng toàn 0 → không nhận ra bằng số (lỗi thật 2026-12-22: "tôi copy dán vào sao chỉ được vài máy" — sau
  // máy trống 155.14 mọi dòng bị coi là ngày 32, 33… của cùng máy và bị bỏ). File có cùng số dòng mỗi máy (31 ngày + 1 dòng cộng) → bước
  // lặp = ƯCLN khoảng cách các dòng cộng đã nhận; đủ dài (≥ 20) thì điền mọi vị trí cách đều (cả trước dòng cộng đầu tiên).
  const found = [...out].sort((a, b) => a - b);
  if (found.length >= 2) {
    const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
    const step = found.slice(1).reduce((g, x, k) => gcd(g, x - found[k]), 0);
    if (step >= 20) for (let p = found[0] % step; p < grid.length; p += step) out.add(p);
  }
  return out;
}
