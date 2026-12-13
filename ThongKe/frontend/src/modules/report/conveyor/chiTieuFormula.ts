/**
 * Công thức kiểu Excel cho cột "Tổng cộng" / "Công thức" của báo cáo chỉ tiêu (2026-12-13).
 *   [Tên cột]            giá trị ô của cột đó, ở CÙNG DÒNG ([Nhóm.Tên cột] nếu trùng tên ở hai nhóm)
 *   [KT1]:[STTT]         dải cột, theo thứ tự trên tờ (dùng trong SUM, AVERAGE, MIN, MAX)
 *   {Bốc xúc}            mọi cột số liệu của nhóm cột đó
 *   + - * /  ( )  >  <  >=  <=  =  <>     SUM  AVERAGE  MIN  MAX  ROUND  ABS  IF
 * Cùng một cây cú pháp dùng để tính trên màn hình và để ghi công thức THẬT ra Excel.
 */
export type Ast =
  | { t: "num"; v: number }
  | { t: "ref"; n: string }
  | { t: "range"; a: string; b: string }
  | { t: "group"; n: string }
  | { t: "call"; f: string; a: Ast[] }
  | { t: "bin"; op: string; l: Ast; r: Ast }
  | { t: "neg"; x: Ast };

export class FormulaError extends Error {}

type Tok = { k: "num"; v: number } | { k: "name"; v: string } | { k: "brace"; v: string } | { k: "id"; v: string } | { k: "op"; v: string };

/** Chấp nhận cả ký hiệu toán học người dùng hay gõ hoặc dán: × ÷ − – và dấu ; ngăn tham số. */
const normalize = (src: string) => src.replace(/[×·]/g, "*").replace(/÷/g, "/").replace(/[−–—]/g, "-").replace(/;/g, ",");

function tokenize(raw: string): Tok[] {
  const src = normalize(raw);
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === "[" || ch === "{") {
      const close = ch === "[" ? "]" : "}";
      const j = src.indexOf(close, i + 1);
      if (j < 0) throw new FormulaError(`Thiếu dấu ${close}`);
      const name = src.slice(i + 1, j).trim();
      if (!name) throw new FormulaError("Tên cột trống");
      out.push({ k: ch === "[" ? "name" : "brace", v: name });
      i = j + 1;
      continue;
    }
    const num = /^\d+(?:\.\d+)?/.exec(src.slice(i));
    if (num) { out.push({ k: "num", v: Number(num[0]) }); i += num[0].length; continue; }
    const id = /^[A-Za-z_][A-Za-z0-9_]*/.exec(src.slice(i));
    if (id) { out.push({ k: "id", v: id[0].toUpperCase() }); i += id[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (two === ">=" || two === "<=" || two === "<>") { out.push({ k: "op", v: two }); i += 2; continue; }
    if ("+-*/(),:<>=".includes(ch)) { out.push({ k: "op", v: ch }); i++; continue; }
    throw new FormulaError(`Ký tự lạ "${ch}"`);
  }
  return out;
}

const FUNCS: Record<string, [number, number]> = { SUM: [1, 99], AVERAGE: [1, 99], MIN: [1, 99], MAX: [1, 99], ROUND: [1, 2], ABS: [1, 1], IF: [3, 3] };

export function parseFormula(src: string): { ast: Ast } | { error: string } {
  try {
    const toks = tokenize(src);
    if (!toks.length) throw new FormulaError("Công thức trống");
    let p = 0;
    const peek = () => toks[p];
    const eat = (v?: string) => {
      const t = toks[p];
      if (!t || (v !== undefined && !(t.k === "op" && t.v === v))) throw new FormulaError(v ? `Thiếu "${v}"` : "Công thức chưa đầy đủ");
      p++;
      return t;
    };
    /** hai giá trị đứng liền nhau không có dấu giữa → báo đúng chỗ thiếu thay vì "thiếu )" */
    const missingSeparator = () => {
      const t = peek();
      if (t && t.k !== "op") throw new FormulaError(`Thiếu dấu phẩy "," hoặc phép tính (+ − * /) trước ${t.k === "name" ? `[${t.v}]` : t.k === "brace" ? `{${t.v}}` : String(t.v)}`);
    };
    const isOp = (v: string) => peek()?.k === "op" && (peek() as { v: string }).v === v;
    const primary = (): Ast => {
      const t = peek();
      if (!t) throw new FormulaError("Công thức chưa đầy đủ");
      if (t.k === "num") { p++; return { t: "num", v: t.v }; }
      if (t.k === "brace") { p++; return { t: "group", n: t.v }; }
      if (t.k === "name") {
        p++;
        if (isOp(":")) {
          p++;
          const b = peek();
          if (!b || b.k !== "name") throw new FormulaError("Sau dấu ':' phải là [tên cột]");
          p++;
          return { t: "range", a: t.v, b: b.v };
        }
        return { t: "ref", n: t.v };
      }
      if (t.k === "id") {
        p++;
        const f = t.v;
        if (!FUNCS[f]) throw new FormulaError(`Chưa có hàm ${f} (có: ${Object.keys(FUNCS).join(", ")})`);
        eat("(");
        const args: Ast[] = [];
        if (!isOp(")")) { args.push(cmp()); while (isOp(",")) { p++; args.push(cmp()); } }
        missingSeparator();
        eat(")");
        const [lo, hi] = FUNCS[f];
        if (args.length < lo || args.length > hi) throw new FormulaError(`Hàm ${f} cần ${lo === hi ? lo : `${lo}–${hi}`} tham số`);
        return { t: "call", f, a: args };
      }
      if (t.k === "op" && t.v === "(") { p++; const e = cmp(); eat(")"); return e; }
      throw new FormulaError(`Không hiểu "${(t as { v: string }).v}"`);
    };
    const unary = (): Ast => (isOp("-") ? (p++, { t: "neg", x: unary() }) : isOp("+") ? (p++, unary()) : primary());
    const mul = (): Ast => {
      let l = unary();
      while (isOp("*") || isOp("/")) { const op = (toks[p++] as { v: string }).v; l = { t: "bin", op, l, r: unary() }; }
      return l;
    };
    const add = (): Ast => {
      let l = mul();
      while (isOp("+") || isOp("-")) { const op = (toks[p++] as { v: string }).v; l = { t: "bin", op, l, r: mul() }; }
      return l;
    };
    function cmp(): Ast {
      const l = add();
      const t = peek();
      if (t && t.k === "op" && [">", "<", ">=", "<=", "=", "<>"].includes(t.v)) { p++; return { t: "bin", op: t.v, l, r: add() }; }
      return l;
    }
    const ast = cmp();
    missingSeparator();
    if (p < toks.length) throw new FormulaError(`Thừa "${(toks[p] as { v: string | number }).v}"`);
    return { ast };
  } catch (e) {
    return { error: e instanceof FormulaError ? e.message : "Công thức không hợp lệ" };
  }
}

/** Ô trống (null) bị bỏ qua trong AVERAGE/MIN/MAX/SUM giống Excel. */
export interface Env {
  cell: (name: string) => number | null;
  span: (a: string, b: string) => (number | null)[];
  group: (name: string) => (number | null)[];
}

export function evalAst(ast: Ast, env: Env): number {
  const flat = (a: Ast): (number | null)[] => (a.t === "range" ? env.span(a.a, a.b) : a.t === "group" ? env.group(a.n) : [num(a)]);
  const num = (a: Ast): number => {
    switch (a.t) {
      case "num": return a.v;
      case "ref": return env.cell(a.n) ?? 0;
      case "range": case "group": throw new FormulaError("Dải cột chỉ dùng trong SUM/AVERAGE/MIN/MAX");
      case "neg": return -num(a.x);
      case "bin": {
        const x = num(a.l), y = num(a.r);
        switch (a.op) {
          case "+": return x + y;
          case "-": return x - y;
          case "*": return x * y;
          case "/": return y === 0 ? 0 : x / y;
          case ">": return +(x > y);
          case "<": return +(x < y);
          case ">=": return +(x >= y);
          case "<=": return +(x <= y);
          case "=": return +(x === y);
          default: return +(x !== y);
        }
      }
      case "call": {
        if (a.f === "IF") return num(a.a[0]) !== 0 ? num(a.a[1]) : num(a.a[2]);
        if (a.f === "ABS") return Math.abs(num(a.a[0]));
        if (a.f === "ROUND") {
          const d = a.a[1] ? num(a.a[1]) : 0, k = 10 ** d, v = num(a.a[0]) * k;
          return (Math.sign(v) * Math.round(Math.abs(v) + 1e-9)) / k;
        }
        const vals = a.a.flatMap(flat).filter((v): v is number => v !== null);
        if (a.f === "SUM") return vals.reduce((s, v) => s + v, 0);
        if (!vals.length) return 0;
        if (a.f === "AVERAGE") return vals.reduce((s, v) => s + v, 0) / vals.length;
        return a.f === "MIN" ? Math.min(...vals) : Math.max(...vals);
      }
    }
  };
  return num(ast);
}

/** Địa chỉ Excel của cột/ dải ở dòng đang xét. */
export interface XEnv {
  cell: (name: string) => string;
  span: (a: string, b: string) => string;
  group: (name: string) => string;
}
export function toExcel(ast: Ast, x: XEnv): string {
  switch (ast.t) {
    case "num": return String(ast.v);
    case "ref": return x.cell(ast.n);
    case "range": return x.span(ast.a, ast.b);
    case "group": return x.group(ast.n);
    case "neg": return `-${paren(ast.x, x)}`;
    case "bin": return `${paren(ast.l, x)}${ast.op}${paren(ast.r, x)}`;
    case "call": return `${ast.f}(${ast.a.map((a) => toExcel(a, x)).join(",")})`;
  }
}
const paren = (a: Ast, x: XEnv) => (a.t === "bin" ? `(${toExcel(a, x)})` : toExcel(a, x));
