/**
 * Đầu biểu chuẩn cho báo cáo "bảng tính" mà file Excel gốc KHÔNG có Quốc hiệu (2026-12-20, chủ dự án: "Rà soát các báo cáo đưa header,
 * tiêu đề vào cho đủ" — 4 tờ của KSX: P-A, BC Khai thác, Vận chuyển nội bộ, Bùn moong CN). Không chèn dòng vào mẫu (công thức, ô ghi
 * đè đã lưu và nguồn số liệu đều bám theo số dòng): màn hình vẽ khối đầu biểu phía trên tờ; file Excel dời cả tờ xuống HEADING_ROWS
 * dòng và dời theo các tham chiếu ô trong công thức (shiftFormulaRows).
 */
import { tableRegion, type Overrides, type SheetModel } from "./sheetModel";

export const HEADING_ROWS = 4;

/** Chữ ở phần đầu trang (các dòng trên thân bảng), đã tính ô người dùng ghi đè. */
function headerTexts(model: SheetModel, overrides: Overrides = {}): string[] {
  const top = tableRegion(model)?.top ?? model.dataStart;
  const out: string[] = [];
  for (const x of model.cells) if (x[0] < top && x[3] === "t" && x[4] !== undefined) out.push(String(x[4]));
  for (const [k, v] of Object.entries(overrides)) {
    const r = Number(k.split(",")[0]);
    if (r < top && typeof v === "string") out.push(v);
  }
  return out;
}

export interface SheetHeadingNeed {
  /** tờ chưa có Quốc hiệu → cần khối đầu biểu */
  needed: boolean;
  /** tờ đã có dòng tên công ty → khối đầu biểu không lặp lại dòng đó */
  hasCompany: boolean;
}

export function sheetHeadingNeed(model: SheetModel, overrides?: Overrides): SheetHeadingNeed {
  const texts = headerTexts(model, overrides);
  const norm = texts.map((t) => t.normalize("NFC"));
  const needed = !norm.some((t) => /CỘNG\s+H[OÒ]/i.test(t));
  const hasCompany = norm.some((t) => /CÔNG\s*TY/i.test(t));
  return { needed, hasCompany };
}

/**
 * Dời số dòng của mọi tham chiếu ô trong công thức đi k dòng (A5 → A9, $B$3:C10 → $B$7:C14). Bỏ qua chuỗi trong ngoặc kép và tên hàm
 * (LOG10(…) không phải ô). Cùng cách nhận ô với bộ tính sheetFormula.tokenize.
 */
export function shiftFormulaRows(text: string, k: number): string {
  if (!k) return text;
  let out = "";
  let i = 0;
  while (i < text.length) {
    const ch = text[i];
    if (ch === '"') {
      let j = i + 1;
      while (j < text.length && !(text[j] === '"' && text[j + 1] !== '"')) j += text[j] === '"' ? 2 : 1;
      out += text.slice(i, j + 1);
      i = j + 1;
      continue;
    }
    const prev = text[i - 1] ?? "";
    if (!/[A-Za-z0-9_.$]/.test(prev)) {
      const m = /^(\$?[A-Z]{1,3})(\$?)(\d+)(?::(\$?[A-Z]{1,3})(\$?)(\d+))?(?![A-Za-z0-9_(])/i.exec(text.slice(i));
      if (m) {
        const one = (col: string, abs: string, row: string) => `${col}${abs}${Number(row) + k}`;
        out += one(m[1], m[2], m[3]) + (m[4] ? `:${one(m[4], m[5], m[6])}` : "");
        i += m[0].length;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}
