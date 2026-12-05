// Phần LOGIC THUẦN của "Nhập liệu thông minh" STD (tách khoá theo danh mục, kiểm tra ô khoá) — không phụ thuộc giao diện nên kiểm thử được (xem stdQuickParse.test.ts).
/** Thành phần (sách danh mục) dùng để đối chiếu khi tách khoá. */
export interface QuickCatalogs {
  // `name` / `code` tuỳ chọn: chỉ để gợi ý "mã - tên" trong ô nhập (khớp vẫn theo mã / tên ký hiệu bùn như cũ)
  seamGroups: { code: string; name?: string }[];
  excavators: { code: string; name?: string }[];
  excavationAreas: { code: string; name?: string }[];
  mudMarks: { name: string; code?: string }[];
  suffixes: { suffix: string }[];
}

/** Một cột số liệu của bảng STD (khoá + nhãn) — thứ tự quyết định số dán kèm rơi vào cột nào. */
export interface QuickValueCol {
  key: string;
  label: string;
  /** Nhóm cột (vd "Đất CN", "Than SX"): các cột liền nhau cùng nhóm nằm dưới MỘT ô tiêu đề lớn trong bảng xem trước. */
  group?: string;
  /** Nhãn ngắn hiện dưới tiêu đề nhóm (bỏ phần tên nhóm lặp lại), vd "m3", "Clech". Mặc định = label. */
  short?: string;
}

/** Một dòng đã tách — giá trị đúng như ô nhập của bảng STD (nhóm vỉa/máy xúc/khu vực = MÃ, ký hiệu bùn/hậu tố = chuỗi). */
export interface QuickRow {
  fields: {
    seamGroup: string;
    benchGroup: string;
    excavator: string;
    mudMark: string;
    excavationArea: string;
    suffix: string;
  };
  /** Số liệu đã chốt (đã bỏ ô trống), khoá theo cột số liệu của bảng STD. */
  values: Record<string, string>;
}

/** Một dòng đang chờ nhập: chữ khoá (sửa được) + các ô số liệu theo vị trí cột (sửa được, có thể trống). */
export interface Item {
  /** Kiểu "khoá ghép": chữ khoá (a_b_c_d) đã tách khi dán. */
  text: string;
  /** Kiểu "khoá ghép": các ô số liệu đi sau khoá. */
  nums: string[];
  /** Mọi ô của dòng dán (tách theo Tab/dấu cách) — dùng cho kiểu "tích từng cột khoá": các ô đầu là cột khoá đã tích, còn lại là số liệu. */
  cells: string[];
  /** Kiểu tích từng cột khoá: khoá do người dùng sửa tay trong bảng xem trước (thay cho khoá ghép từ các ô). */
  textOverride?: string;
  /** Người dùng gõ tay đè lên kết quả máy tách cho từng ô khoá (nhóm vỉa, nhóm tầng, máy xúc, ký hiệu bùn, khu vực xúc, hậu tố). */
  fieldOv?: Partial<Record<keyof QuickRow["fields"], string>>;
}

/** Các cột khoá của bảng STD, theo thứ tự ghép khoá (nhóm vỉa_nhóm tầng_máy xúc_[ký hiệu bùn_]khu vực[_hậu tố]). */
export const KEY_PARTS: { key: string; label: string; required?: boolean }[] = [
  { key: "seamGroup", label: "Nhóm vỉa", required: true },
  { key: "benchGroup", label: "Nhóm tầng", required: true },
  { key: "excavator", label: "Máy xúc", required: true },
  { key: "mudMark", label: "Ký hiệu bùn" },
  { key: "excavationArea", label: "Khu vực xúc", required: true },
  { key: "suffix", label: "Hậu tố" },
];
/** Khi bỏ tích "khoá ghép" thì mặc định tích 4 cột khoá bắt buộc. */
export const DEFAULT_PARTS = KEY_PARTS.filter((p) => p.required).map((p) => p.key);

/** Tách dòng dán thành các ô: có Tab (dán từ Excel) thì tách theo Tab và GIỮ ô trống; không thì tách theo dấu cách. */
export const splitCells = (line: string): string[] => (line.includes("\t") ? line.replace(/[\r\n]+$/, "").split("\t").map((c) => c.trim()) : line.trim().split(/\s+/).filter(Boolean));

/** Danh mục có thể tạo thẳng từ cửa sổ này khi giá trị chưa có (Máy xúc = thiết bị thuộc danh mục Máy, chủng loại "Máy xúc"). */
export type MissingKind = "seamGroup" | "excavator" | "excavationArea" | "mudMark" | "suffix";
export interface MissingItem {
  kind: MissingKind;
  value: string;
}

export const MISSING_LABEL: Record<MissingKind, string> = {
  seamGroup: "Nhóm vỉa",
  excavator: "Máy xúc",
  excavationArea: "Khu vực xúc",
  mudMark: "Ký hiệu bùn",
  suffix: "Hậu tố",
};

/**
 * Một lỗi của dòng KÈM ô liên quan — 2026-12-05 (chủ dự án: "trường nào chưa nhận được cũng nháy đỏ", "tương tự … nhập liệu thông minh
 * nữa"): để bảng xem trước tô đỏ đúng ô theo mẫu báo lỗi chung. `msg` giống hệt chuỗi trong `problems`.
 */
export interface ParseIssue {
  msg: string;
  /** ô khoá liên quan; "key" = ô khoá ghép (chữ a_b_c_d) */
  fields?: (keyof QuickRow["fields"] | "key")[];
  /** vị trí ô số liệu liên quan (theo `valueCols`) */
  nums?: number[];
}

export interface Parsed {
  ok: boolean;
  problems: string[];
  /** `problems` kèm ô liên quan (cùng thứ tự, cùng chữ). */
  issues: ParseIssue[];
  /** Các giá trị chưa có trong danh mục tạo được (để hiện nút Tạo). */
  missing: MissingItem[];
  /** Ô số liệu nào không phải số (theo vị trí). */
  badNums: Set<number>;
  row: QuickRow;
}

export const norm = (s: string) => s.trim().toLowerCase().replace(/[.\s]+$/, "");
export const NUM = /^-?\d+([.,]\d+)?$/;

/** Tìm mã trong danh mục, không phân biệt hoa/thường và bỏ dấu chấm cuối (OCR/Excel hay thừa) → trả mã CHUẨN của danh mục. */
export const findCode = <T,>(list: T[], pick: (x: T) => string, token: string): string | null => {
  const t = norm(token);
  if (!t) return null;
  const hit = list.find((x) => norm(pick(x)) === t);
  return hit ? pick(hit) : null;
};

/**
 * Sửa lỗi hay gặp khi đọc ảnh/dán: các mảnh của khoá bị ngăn bằng dấu cách hoặc ", " thay vì "_"
 * (vd "13-1._75_p24, CS" → "13-1._75_p24_CS", "13-1._75_P9. CS" → "13-1._75_P9._CS").
 */
export const repairKey = (text: string): string => {
  const toks = text.trim().split(/\s+/).filter(Boolean);
  if (toks.length <= 1) return toks[0] ?? "";
  return toks.map((t) => t.replace(/,+$/, "")).filter(Boolean).join("_");
};

/** Tách một mã/khoá thành các token (dấu "_" hoặc dấu cách đều là ngăn cách) — để so khớp mã danh mục có chứa "_" hoặc dấu cách. */
export const toks = (s: string): string[] => repairKey(s).split("_").filter(Boolean);
/** `b` (token của một mã danh mục) có khớp `a` bắt đầu từ vị trí `at` không — mỗi token so không phân biệt hoa/thường, bỏ dấu chấm cuối. */
export const tokEq = (a: string[], b: string[], at: number): boolean => b.length > 0 && a.length >= at + b.length && b.every((t, i) => norm(a[at + i]) === norm(t));

/**
 * Tách MỘT dòng chữ thành khoá + các ô số: các mảnh đầu thuộc khoá cho tới khi khoá đủ 4 phần (nhóm vỉa_nhóm tầng_máy xúc_khu vực) và gặp ô số;
 * mọi mảnh còn lại là ô số theo đúng vị trí — mảnh không phải số (OCR đọc nhầm) thành ô TRỐNG để giữ nguyên thẳng hàng cột.
 */
export const splitLine = (line: string): Pick<Item, "text" | "nums"> => {
  const toks = line.trim().split(/\s+/).filter(Boolean);
  const keyToks: string[] = [];
  let i = 0;
  for (; i < toks.length; i++) {
    const parts = repairKey(keyToks.join(" ")).split("_").filter(Boolean).length;
    if (i > 0 && parts >= 4 && NUM.test(toks[i])) break;
    keyToks.push(toks[i]);
  }
  const nums = toks.slice(i).map((t) => (NUM.test(t) ? t.replace(",", ".") : ""));
  while (nums.length > 0 && nums[nums.length - 1] === "") nums.pop();
  return { text: repairKey(keyToks.join(" ")), nums };
};

/** Tìm mã trong danh mục theo token (mã có "_"/dấu cách vẫn khớp, không phân biệt hoa/thường) → mã CHUẨN của danh mục. */
export const findByToks = <T,>(list: T[], pick: (x: T) => string, value: string): string | null => {
  const vt = toks(value);
  if (vt.length === 0) return null;
  const hit = list.find((x) => {
    const ct = toks(pick(x));
    return ct.length === vt.length && tokEq(vt, ct, 0);
  });
  return hit ? pick(hit) : null;
};

/**
 * Kiểm tra lại 6 ô khoá do NGƯỜI DÙNG gõ tay (ghi đè kết quả máy tách) với danh mục: ô nào khớp thì đổi về mã chuẩn của danh mục.
 */
export function validateFields(f: QuickRow["fields"], cat: QuickCatalogs): { problems: string[]; issues: ParseIssue[]; missing: MissingItem[]; fields: QuickRow["fields"] } {
  const problems: string[] = [];
  const issues: ParseIssue[] = [];
  const add = (msg: string, field: keyof QuickRow["fields"]) => {
    problems.push(msg);
    issues.push({ msg, fields: [field] });
  };
  const missing: MissingItem[] = [];
  const out = { ...f };
  const check = (key: keyof QuickRow["fields"], label: string, kind: MissingKind, found: string | null, required: boolean) => {
    const v = f[key].trim();
    if (!v) {
      if (required) add(`Thiếu ${label.toLowerCase()}`, key);
      return;
    }
    if (found) out[key] = found;
    else {
      add(`${label} "${v}" chưa có trong danh mục`, key);
      missing.push({ kind, value: v });
    }
  };
  check("seamGroup", "Nhóm vỉa", "seamGroup", findByToks(cat.seamGroups, (x) => x.code, f.seamGroup), true);
  if (f.benchGroup.trim() === "") add("Thiếu nhóm tầng", "benchGroup");
  else if (!NUM.test(f.benchGroup.trim())) add(`Nhóm tầng "${f.benchGroup.trim()}" không phải số`, "benchGroup");
  else out.benchGroup = f.benchGroup.trim().replace(",", ".");
  check("excavator", "Máy xúc", "excavator", findByToks(cat.excavators, (x) => x.code, f.excavator), true);
  check("mudMark", "Ký hiệu bùn", "mudMark", findByToks(cat.mudMarks, (x) => x.name, f.mudMark), false);
  check("excavationArea", "Khu vực xúc", "excavationArea", findByToks(cat.excavationAreas, (x) => x.code, f.excavationArea), true);
  // hậu tố: một hậu tố trong danh mục, hoặc NHIỀU hậu tố nối bằng "_" (vd BK_dthai) — mỗi đoạn phải có trong danh mục Hậu tố
  const sufWhole = findByToks(cat.suffixes, (x) => x.suffix, f.suffix);
  if (sufWhole || !f.suffix.trim()) check("suffix", "Hậu tố", "suffix", sufWhole, false);
  else {
    const parts = toks(f.suffix);
    const canon = parts.map((p) => findByToks(cat.suffixes, (x) => x.suffix, p));
    if (canon.every((c) => c !== null)) out.suffix = canon.join("_");
    else
      parts.forEach((p, i) => {
        if (canon[i] === null) {
          add(`Hậu tố "${p}" chưa có trong danh mục`, "suffix");
          missing.push({ kind: "suffix", value: p });
        }
      });
  }
  return { problems, issues, missing, fields: out };
}

/**
 * Tách một dòng đã có: khoá `nhóm vỉa_nhóm tầng_máy xúc[_ký hiệu bùn]_khu vực[_hậu tố]` + các ô số.
 * Mỗi thành phần đối chiếu với danh mục; thành phần nào không khớp thì dòng bị đánh dấu lỗi (kèm lý do) để người dùng sửa.
 */
export function parseQuickItem(item: Pick<Item, "text" | "nums">, cat: QuickCatalogs, valueCols: QuickValueCol[]): Parsed {
  const values: Record<string, string> = {};
  const badNums = new Set<number>();
  const problems: string[] = [];
  const issues: ParseIssue[] = [];
  const add = (msg: string, fields?: ParseIssue["fields"], nums?: number[]) => {
    problems.push(msg);
    issues.push({ msg, fields, nums });
  };
  item.nums.forEach((n, i) => {
    const v = n.trim();
    if (!v) return;
    if (!NUM.test(v)) {
      badNums.add(i);
      return;
    }
    if (i < valueCols.length) values[valueCols[i].key] = v.replace(",", ".");
  });
  if (badNums.size > 0) add(`Ô số liệu không phải số: cột ${[...badNums].map((i) => valueCols[i]?.label ?? i + 1).join(", ")}`, undefined, [...badNums]);
  if (item.nums.length > valueCols.length) add(`Thừa số liệu: có ${item.nums.length} ô nhưng bảng chỉ có ${valueCols.length} cột số`);

  const row: QuickRow = { fields: { seamGroup: "", benchGroup: "", excavator: "", mudMark: "", excavationArea: "", suffix: "" }, values };
  const missing: MissingItem[] = [];
  const keyText = repairKey(item.text);
  // bỏ token rỗng ("__" = ô trống ở giữa, vd không có ký hiệu bùn) để không làm lệch ký hiệu bùn/khu vực/hậu tố
  const tokens = keyText.split("_").filter((t) => t.trim() !== "");
  if (tokens.length < 4) {
    const msg = "Khoá phải có ít nhất 4 phần ngăn bằng dấu _ (nhóm vỉa_nhóm tầng_máy xúc_khu vực)";
    problems.unshift(msg);
    issues.unshift({ msg, fields: ["key"] });
    return { ok: false, problems, issues, missing, badNums, row };
  }

  // TÁCH DỰA VÀO DANH MỤC: mã nhóm vỉa / máy xúc / khu vực xúc / hậu tố / ký hiệu bùn có thể TỰ chứa dấu "_" hoặc dấu cách
  // (vd nhóm vỉa "PAXlyBunMoong2026_13-1.", "Ngoài Ktr") nên không cắt cứng ở từng dấu _. Mỗi thành phần lấy cụm token DÀI NHẤT khớp danh mục
  // (không phân biệt hoa/thường); thành phần nào không khớp danh mục thì mới đoán theo cấu trúc (nhóm tầng là SỐ, khu vực là token cuối…).
  // Cấu trúc: nhóm vỉa _ nhóm tầng(SỐ) _ máy xúc _ [ký hiệu bùn _] khu vực [_ hậu tố]
  const maxSeam = tokens.length - 3; // còn lại ít nhất: nhóm tầng, máy xúc, khu vực
  let seamLen = 0;
  let seamCode: string | null = null;
  for (const x of cat.seamGroups) {
    const ct = toks(x.code);
    if (ct.length >= 1 && ct.length <= maxSeam && ct.length > seamLen && tokEq(tokens, ct, 0) && NUM.test(tokens[ct.length].trim())) {
      seamLen = ct.length;
      seamCode = x.code;
    }
  }
  if (seamLen === 0) {
    // không nhóm vỉa nào trong danh mục khớp: lấy cụm token tới SỐ đầu tiên (nhóm tầng)
    seamLen = 1;
    for (let k = 1; k <= maxSeam; k++) {
      if (NUM.test(tokens[k].trim())) {
        seamLen = k;
        break;
      }
    }
  }
  const seamT = tokens.slice(0, seamLen).join("_");
  const benchT = tokens[seamLen];
  // máy xúc: mã dài nhất trong danh mục bắt đầu ngay sau nhóm tầng (còn ≥ 1 token cho khu vực); không khớp thì lấy 1 token
  const exAt = seamLen + 1;
  let exLen = 0;
  let exCode: string | null = null;
  for (const x of cat.excavators) {
    const ct = toks(x.code);
    if (ct.length >= 1 && ct.length > exLen && exAt + ct.length < tokens.length && tokEq(tokens, ct, exAt)) {
      exLen = ct.length;
      exCode = x.code;
    }
  }
  if (exLen === 0) exLen = 1;
  const exT = tokens.slice(exAt, exAt + exLen).join("_");
  const rest = tokens.slice(exAt + exLen);

  const seam = seamCode ?? findCode(cat.seamGroups, (x) => x.code, seamT);
  row.fields.seamGroup = seam ?? seamT;
  if (!seam) {
    add(`Nhóm vỉa "${seamT}" chưa có trong danh mục`, ["seamGroup"]);
    missing.push({ kind: "seamGroup", value: seamT.trim() });
  }

  if (NUM.test(benchT.trim())) row.fields.benchGroup = benchT.trim().replace(",", ".");
  else {
    row.fields.benchGroup = benchT;
    add(`Nhóm tầng "${benchT}" không phải số`, ["benchGroup"]);
  }

  const ex = exCode ?? findCode(cat.excavators, (x) => x.code, exT);
  row.fields.excavator = ex ?? exT;
  if (!ex) {
    add(`Máy xúc "${exT}" chưa có trong danh mục`, ["excavator"]);
    if (exT.trim()) missing.push({ kind: "excavator", value: exT.trim() });
  }

  // phần còn lại: [ký hiệu bùn…]_khu vực[_hậu tố]
  const tail = [...rest];
  /** Mã DÀI NHẤT trong danh mục khớp phần CUỐI của `tail` (đã cắt bớt `drop` token cuối), chừa lại ≥ `keep` token phía trước. */
  const endMatch = <T,>(list: T[], pick: (x: T) => string, drop: number, keep: number): { len: number; code: string } | null => {
    const end = tail.length - drop;
    let best: { len: number; code: string } | null = null;
    for (const x of list) {
      const ct = toks(pick(x));
      if (ct.length >= 1 && end - ct.length >= keep && (!best || ct.length > best.len) && tokEq(tail, ct, end - ct.length)) best = { len: ct.length, code: pick(x) };
    }
    return best;
  };
  let suffixT = "";
  let suffixCode: string | null = null;
  if (tail.length >= 2) {
    // Hậu tố có thể là NHIỀU hậu tố nối bằng "_" theo thứ tự chuẩn (vd "BK_dthai" = BK + dthai) → bóc dần từ cuối khi từng đoạn có trong danh mục Hậu tố
    const sufParts: string[] = [];
    while (tail.length >= 2) {
      const h = endMatch(cat.suffixes, (x) => x.suffix, 0, 1);
      if (!h) break;
      sufParts.unshift(h.code);
      tail.length -= h.len;
    }
    if (sufParts.length > 0) {
      suffixT = sufParts.join("_");
      suffixCode = suffixT;
    } else {
      const last = tail[tail.length - 1];
      const secondLastIsArea = findCode(cat.excavationAreas, (x) => x.code, tail[tail.length - 2]) !== null;
      const lastIsArea = findCode(cat.excavationAreas, (x) => x.code, last) !== null;
      // hậu tố lạ (không có trong danh mục Hậu tố): phần đứng trước nó là khu vực còn chính nó không phải khu vực
      if (!lastIsArea && secondLastIsArea) {
        suffixT = last;
        tail.pop();
      }
    }
  }
  // khu vực xúc: mã dài nhất trong danh mục ở cuối phần còn lại; không khớp thì lấy token cuối
  const areaHit = endMatch(cat.excavationAreas, (x) => x.code, 0, 0);
  const areaLen = areaHit ? areaHit.len : tail.length > 0 ? 1 : 0;
  const areaT = tail.slice(tail.length - areaLen).join("_");
  const mudT = tail.slice(0, tail.length - areaLen).join("_");

  const area = areaHit?.code ?? findCode(cat.excavationAreas, (x) => x.code, areaT);
  row.fields.excavationArea = area ?? areaT;
  if (!areaT) add("Thiếu khu vực xúc", ["excavationArea"]);
  else if (!area) {
    add(`Khu vực xúc "${areaT}" chưa có trong danh mục`, ["excavationArea"]);
    missing.push({ kind: "excavationArea", value: areaT.trim() });
  }

  if (mudT) {
    const mudTk = toks(mudT);
    const mud = cat.mudMarks.find((m) => tokEq(mudTk, toks(m.name), 0) && toks(m.name).length === mudTk.length)?.name ?? null;
    row.fields.mudMark = mud ?? mudT;
    if (!mud) {
      add(`Ký hiệu bùn "${mudT}" chưa có trong danh mục`, ["mudMark"]);
      missing.push({ kind: "mudMark", value: mudT.trim() });
    }
  }
  if (suffixT) {
    const suf = suffixCode ?? findCode(cat.suffixes, (x) => x.suffix, suffixT);
    row.fields.suffix = suf ?? suffixT;
    if (!suf) {
      add(`Hậu tố "${suffixT}" chưa có trong danh mục`, ["suffix"]);
      missing.push({ kind: "suffix", value: suffixT.trim() });
    }
  }
  return { ok: problems.length === 0, problems, issues, missing, badNums, row };
}

