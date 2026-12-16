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

type Bucket = "xuc" | "duyTu" | "baiThai" | "coiCap" | "diChuyen";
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

/** Giờ duy tu = Giờ HĐ − các công việc khác; chưa có Giờ HĐ → trống. */
export function duyTuOf(num: Num): number | null {
  const h = num("hours");
  if (h === null) return null;
  return r2(JOB_KEYS.reduce((s, k) => s - (num(k) ?? 0), h));
}

/** NL định mức (lít) của một dòng theo dòng máy × K. Không biết dòng máy / chưa có K / chưa có giờ nào → trống. */
export function fuelNormOf(machine: string, num: Num): number | null {
  const line = lineOf(machine ?? "");
  const k = num("kFactor");
  if (!line || k === null) return null;
  let any = false;
  let sum = 0;
  for (const key of [...JOB_KEYS, DUY_TU_KEY] as const) {
    const h = num(key);
    if (h === null) continue;
    any = true;
    sum += h * line.rate[BUCKET[key]];
  }
  return any ? r2(sum * k) : null;
}
