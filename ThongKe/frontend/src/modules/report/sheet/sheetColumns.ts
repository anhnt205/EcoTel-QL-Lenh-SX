/**
 * Cột tự thêm của báo cáo bảng tính (2026-12-22, chủ dự án về mẫu PA: "KT3-CN-PCMB, ĐCN-H6-CKCĐ, CTNB/KT3-P19 3 cột này nhé, cho người dùng chỉnh
 * được tiêu đề 3 cột này, và có thể thêm cột khác chỗ vị trí ấy"). Mỗi cột MỐC của mẫu là một nhóm: cột đầu là cột của mẫu, các cột thêm chèn ngay
 * bên phải, cùng kiểu ô. Công thức của cột khác đang cộng cột mốc (vd Tổng đất CN = …+J) thì cộng luôn các cột thêm; dòng TỔNG của cột thêm cộng
 * như cột mốc. Ô đã nhập, nguồn số tự động… đều theo toạ độ của tờ ĐÃ chèn cột; đổi số cột thì dời theo (remapCol).
 */
import type { CellRec, Overrides, SheetModel } from "./sheetModel";
import { colLetter } from "./sheetModel";
import type { SourcesConfig } from "./sheetSources";

/** Mã đầu báo cáo → các cột mốc (1 = A) */
export const FLEX_COLUMNS: Record<string, number[]> = { "KSX-P-A": [10, 12, 14] };

export type ColumnGroups = Record<string, string[]>;

const colNum = (s: string) => [...s.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

/** Dòng tiêu đề của cột mốc: dòng chữ thấp nhất phía trên vùng số liệu (ô gộp dọc tính theo ô đầu). */
export function titleRow(model: SheetModel, col: number): number | null {
  let row: number | null = null;
  for (const x of model.cells) if (x[1] === col && x[0] < model.dataStart && x[3] === "t" && String(x[4] ?? "").trim() && (row === null || x[0] > row)) row = x[0];
  return row;
}

/** Tiêu đề từng cột của mỗi nhóm: cấu hình đã lưu, thiếu thì lấy chữ của mẫu. */
export function resolveGroups(model: SheetModel, anchors: number[], groups?: ColumnGroups): ColumnGroups {
  const out: ColumnGroups = {};
  for (const a of anchors) {
    const own = groups?.[String(a)];
    if (own && own.length) out[String(a)] = [...own];
    else {
      const r = titleRow(model, a);
      const t = r === null ? undefined : model.cells.find((x) => x[0] === r && x[1] === a)?.[4];
      out[String(a)] = [t === undefined ? "" : String(t)];
    }
  }
  return out;
}

interface Layout {
  count: (c: number) => number;
  /** cột mẫu → cột của tờ đã chèn */
  at: (c: number) => number;
  cols: number;
}
function layout(model: SheetModel, anchors: number[], groups: ColumnGroups): Layout {
  const n = new Map(anchors.map((a) => [a, Math.max(1, groups[String(a)]?.length ?? 1)]));
  const count = (c: number) => n.get(c) ?? 1;
  const at = (c: number) => {
    let x = c;
    for (const [a, k] of n) if (a < c) x += k - 1;
    return x;
  };
  return { count, at, cols: at(model.cols) + count(model.cols) - 1 };
}

/**
 * Viết lại tham chiếu ô trong công thức theo cột đã chèn. ownCol = cột mẫu của ô chứa công thức; slotOf: tham chiếu cột mốc của chính ô đó trỏ sang cột
 * thêm (ô chép từ cột mốc). Tham chiếu đơn tới cột mốc khác (vd +J7) thành (J7+K7) khi nhóm có nhiều cột; dải kết thúc ở cột mốc thì kéo dài tới cột thêm cuối.
 */
function rewrite(text: string, lay: Layout, ownCol: number, slot: number | null): string {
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
      const m = /^(\$?)([A-Z]{1,3})(\$?\d+)(?::(\$?)([A-Z]{1,3})(\$?\d+))?(?![A-Za-z0-9_(])/i.exec(text.slice(i));
      if (m) {
        const ref = (abs: string, col: number, row: string) => `${abs}${colLetter(col)}${row}`;
        const c1 = colNum(m[2]);
        const own = (c: number) => (c === ownCol && slot !== null ? slot : lay.at(c));
        if (m[5]) {
          const c2 = colNum(m[5]);
          const end = c2 === ownCol ? own(c2) : lay.at(c2) + lay.count(c2) - 1;
          out += `${ref(m[1], own(c1), m[3])}:${ref(m[4], end, m[6])}`;
        } else if (c1 !== ownCol && lay.count(c1) > 1) {
          const k = lay.count(c1);
          out += `(${Array.from({ length: k }, (_, j) => ref(m[1], lay.at(c1) + j, m[3])).join("+")})`;
        } else out += ref(m[1], own(c1), m[3]);
        i += m[0].length;
        continue;
      }
    }
    out += ch;
    i++;
  }
  return out;
}

/** Tờ đã chèn các cột thêm của từng nhóm, tiêu đề lấy theo cấu hình. */
export function expandColumns(model: SheetModel, anchors: number[], groups: ColumnGroups): SheetModel {
  const lay = layout(model, anchors, groups);
  const titles = new Map(anchors.map((a) => [a, titleRow(model, a)]));
  const cells: CellRec[] = [];
  for (const x of model.cells) {
    const [r, c, st, kind, v] = x;
    const title = titles.get(c);
    const value = kind === "f" ? rewrite(String(v), lay, c, null) : title === r ? (groups[String(c)]?.[0] ?? v) : v;
    cells.push(kind === undefined ? [r, lay.at(c), st] : [r, lay.at(c), st, kind, value]);
  }
  const merges = model.merges.map(([r1, c1, r2, c2]): [number, number, number, number] => [r1, lay.at(c1), r2, c1 === c2 ? lay.at(c2) : lay.at(c2) + lay.count(c2) - 1]);
  for (const a of anchors) {
    const k = lay.count(a);
    if (k < 2) continue;
    const base = lay.at(a);
    const titleR = titles.get(a);
    for (let j = 1; j < k; j++) {
      const col = base + j;
      for (const [r, c, st, kind, v] of model.cells) {
        if (c !== a) continue;
        if (r === titleR) cells.push([r, col, st, "t", groups[String(a)][j] ?? ""]);
        else if (kind === "f") cells.push([r, col, st, "f", rewrite(String(v), lay, a, col)]);
        else if (kind === "i" || kind === "n") cells.push([r, col, st, "i"]);
        else cells.push([r, col, st]);
      }
      // ô gộp dọc của cột mốc (vd tiêu đề 2 dòng) → cột thêm gộp như vậy
      for (const [r1, c1, r2, c2] of model.merges) if (c1 === a && c2 === a) merges.push([r1, col, r2, col]);
    }
    // chữ đầu nhóm không phải tiêu đề cột (vd "CTNB" trên "KT3-p19"): gộp ngang qua cả nhóm
    for (const [r, c, , kind, v] of model.cells) {
      if (c !== a || r === titleR || r >= model.dataStart || kind !== "t" || !String(v ?? "").trim()) continue;
      if (model.merges.some(([r1, c1, r2, c2]) => r >= r1 && r <= r2 && a >= c1 && a <= c2)) continue;
      merges.push([r, base, r, base + k - 1]);
    }
  }
  cells.sort((p, q) => p[0] - q[0] || p[1] - q[1]);
  const widths: number[] = [];
  model.widths.forEach((w, i) => {
    const c = i + 1;
    for (let j = 0; j < lay.count(c); j++) widths.push(w);
  });
  const hiddenCols = model.hiddenCols.flatMap((c) => Array.from({ length: lay.count(c) }, (_, j) => lay.at(c) + j));
  return { ...model, cols: lay.cols, widths, hiddenCols, merges, cells };
}

/** Cột đầu của nhóm có cột mốc `anchor` trên tờ đã chèn. */
export const groupStart = (model: SheetModel, anchors: number[], groups: ColumnGroups, anchor: number) => layout(model, anchors, groups).at(anchor);

/** Cột của tờ theo cấu hình `from` → cột tương ứng theo cấu hình `to`; cột thêm bị bỏ thì null. */
export function remapCol(model: SheetModel, anchors: number[], from: ColumnGroups, to: ColumnGroups, col: number): number | null {
  const a = layout(model, anchors, from);
  const b = layout(model, anchors, to);
  for (let c = 1; c <= model.cols; c++) {
    const start = a.at(c);
    if (col < start || col >= start + a.count(c)) continue;
    const j = col - start;
    return j < b.count(c) ? b.at(c) + j : null;
  }
  return col > a.cols ? col - a.cols + b.cols : null;
}

export function remapOverrides(cells: Overrides, map: (c: number) => number | null): Overrides {
  const out: Overrides = {};
  for (const [k, v] of Object.entries(cells)) {
    const [r, c] = k.split(",").map(Number);
    const n = map(c);
    if (n !== null) out[`${r},${n}`] = v;
  }
  return out;
}

export function remapSources(cfg: SourcesConfig, map: (c: number) => number | null): SourcesConfig {
  const items = cfg.items.flatMap((s) => {
    const n = map(s.col);
    return n === null ? [] : [{ ...s, col: n }];
  });
  return { ...cfg, items, dayCol: map(cfg.dayCol) ?? cfg.dayCol };
}

/**
 * Tiêu đề cột lấy TÊN ĐƠN VỊ trong danh mục (2026-12-22, PA: "hiện tên đơn vị như trong danh mục"): ô "hàng,cột" của mẫu → mã đơn vị. Danh mục
 * chưa tải được hoặc không có mã thì giữ chữ của mẫu.
 */
export const UNIT_HEADERS: Record<string, Record<string, string>> = {
  "KSX-P-A": {
    "6,2": "CTKT1", "6,3": "CTKT2", "6,4": "CTKT3", // Đất SX
    "6,7": "CTKT1", "6,8": "CTKT2", "6,9": "CTKT3", // Đất CN
    "6,26": "CTKT1", "6,27": "CTKT2", "6,28": "CTKT3", // Than SX (tiêu đề hàng 6, cùng hàng tiêu đề đất)
  },
};

export function withUnitNames(model: SheetModel, heads: Record<string, string>, units: { code?: string | null; name?: string | null }[]): SheetModel {
  const name = new Map(units.filter((u) => u.code && u.name?.trim()).map((u) => [String(u.code).trim().toUpperCase(), String(u.name).replace(/\s+/g, " ").trim()]));
  let changed = false;
  const cells = model.cells.map((x): CellRec => {
    const code = heads[`${x[0]},${x[1]}`];
    const n = code ? name.get(code.toUpperCase()) : undefined;
    if (!n) return x;
    changed = true;
    return [x[0], x[1], x[2], "t", n];
  });
  return changed ? { ...model, cells } : model;
}
