/**
 * Bộ tính công thức Excel nhỏ cho báo cáo "bảng tính": + - * / ^ %, so sánh, &, ô / vùng ô cùng sheet, SUM, IF, IFERROR, ROUND, ABS, MAX, MIN, AVERAGE, COUNT,
 * AND, OR. Công thức tham chiếu sheet khác không được hỗ trợ (cột đó trong mẫu được đổi thành ô nhập tay).
 */
export type SheetError = { err: string };
export type Value = number | string | boolean | null | SheetError;
export const isErr = (v: Value): v is SheetError => typeof v === "object" && v !== null;
const E = (err: string): SheetError => ({ err });

/** Nơi tra giá trị ô: trả giá trị đã tính của ô (r, c), 1-based. */
export type Lookup = (r: number, c: number) => Value;

type Node = (get: Lookup) => Value;
type Tok = { t: "num" | "str" | "ref" | "name" | "op"; v: string };

const colNum = (s: string) => [...s].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0);

function tokenize(src: string): Tok[] {
  const out: Tok[] = [];
  let i = 0;
  while (i < src.length) {
    const ch = src[i];
    if (/\s/.test(ch)) { i++; continue; }
    if (ch === '"') {
      let j = i + 1;
      let s = "";
      while (j < src.length && !(src[j] === '"' && src[j + 1] !== '"')) { if (src[j] === '"') j++; s += src[j]; j++; }
      out.push({ t: "str", v: s });
      i = j + 1;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)(E[+-]?\d+)?/i.exec(src.slice(i));
    if (num && !/[A-Za-z_$]/.test(src[i - 1] ?? "")) { out.push({ t: "num", v: num[0] }); i += num[0].length; continue; }
    const ref = /^\$?[A-Z]{1,3}\$?\d+(?::\$?[A-Z]{1,3}\$?\d+)?(?![A-Za-z0-9_(])/i.exec(src.slice(i));
    if (ref) { out.push({ t: "ref", v: ref[0].replace(/\$/g, "").toUpperCase() }); i += ref[0].length; continue; }
    const name = /^[A-Za-z_][A-Za-z0-9_.]*/.exec(src.slice(i));
    if (name) { out.push({ t: "name", v: name[0].toUpperCase() }); i += name[0].length; continue; }
    const two = src.slice(i, i + 2);
    if (["<=", ">=", "<>"].includes(two)) { out.push({ t: "op", v: two }); i += 2; continue; }
    out.push({ t: "op", v: ch });
    i++;
  }
  return out;
}

const toNum = (v: Value): number | SheetError => {
  if (isErr(v)) return v;
  if (v === null || v === "") return 0;
  if (typeof v === "number") return v;
  if (typeof v === "boolean") return v ? 1 : 0;
  const n = Number(v.replace(",", "."));
  return Number.isFinite(n) ? n : E("#VALUE!");
};
const toText = (v: Value): string => (isErr(v) ? v.err : v === null ? "" : typeof v === "boolean" ? (v ? "TRUE" : "FALSE") : String(v));
const truthy = (v: Value): boolean | SheetError => {
  if (isErr(v)) return v;
  if (typeof v === "string") return v.toUpperCase() === "TRUE";
  return !!toNum(v);
};

/** Tập giá trị của một đối số (ô lẻ, vùng ô hoặc biểu thức); trả lỗi nếu có ô lỗi */
type Arg = { kind: "scalar"; node: Node } | { kind: "range"; r1: number; c1: number; r2: number; c2: number };

function parse(src: string): Node {
  const toks = tokenize(src);
  let p = 0;
  const peek = () => toks[p];
  const eat = (v?: string) => { const t = toks[p]; if (v !== undefined && (!t || t.v !== v)) throw new Error("expected " + v); p++; return t; };

  const rangeOf = (s: string) => {
    const [a, b = s.split(":")[0]] = s.split(":");
    const pa = /([A-Z]+)(\d+)/.exec(a)!;
    const pb = /([A-Z]+)(\d+)/.exec(b)!;
    return { r1: Math.min(+pa[2], +pb[2]), c1: Math.min(colNum(pa[1]), colNum(pb[1])), r2: Math.max(+pa[2], +pb[2]), c2: Math.max(colNum(pa[1]), colNum(pb[1])) };
  };
  const cellsOf = (a: Arg, get: Lookup): Value[] => {
    if (a.kind === "scalar") return [a.node(get)];
    const out: Value[] = [];
    for (let r = a.r1; r <= a.r2; r++) for (let c = a.c1; c <= a.c2; c++) out.push(get(r, c));
    return out;
  };
  const numbersOf = (args: Arg[], get: Lookup): number[] | SheetError => {
    const out: number[] = [];
    for (const a of args)
      for (const v of cellsOf(a, get)) {
        if (isErr(v)) return v;
        if (a.kind === "range") { if (typeof v === "number") out.push(v); }
        else { const n = toNum(v); if (isErr(n)) return n; out.push(n); }
      }
    return out;
  };

  const parseArgs = (): Arg[] => {
    const args: Arg[] = [];
    if (peek()?.v === ")") { eat(")"); return args; }
    for (;;) {
      const t = peek();
      if (t?.v === "," || t?.v === ")") args.push({ kind: "scalar", node: () => null }); // đối số trống, vd SUM(E11,E17,,E24) của Excel
      else if (t?.t === "ref" && t.v.includes(":") && (toks[p + 1]?.v === "," || toks[p + 1]?.v === ")")) { args.push({ kind: "range", ...rangeOf(t.v) }); p++; }
      else args.push({ kind: "scalar", node: expr() });
      if (peek()?.v === ",") { eat(","); continue; }
      eat(")");
      return args;
    }
  };
  const scalar = (a: Arg | undefined): Node => (!a ? () => null : a.kind === "scalar" ? a.node : () => E("#VALUE!"));

  const call = (name: string, args: Arg[]): Node => {
    switch (name) {
      case "SUM": return (g) => { const n = numbersOf(args, g); return Array.isArray(n) ? n.reduce((s, x) => s + x, 0) : n; };
      case "MAX": return (g) => { const n = numbersOf(args, g); return Array.isArray(n) ? (n.length ? Math.max(...n) : 0) : n; };
      case "MIN": return (g) => { const n = numbersOf(args, g); return Array.isArray(n) ? (n.length ? Math.min(...n) : 0) : n; };
      case "AVERAGE": return (g) => { const n = numbersOf(args, g); return Array.isArray(n) ? (n.length ? n.reduce((s, x) => s + x, 0) / n.length : E("#DIV/0!")) : n; };
      case "COUNT": return (g) => args.flatMap((a) => cellsOf(a, g)).filter((v) => typeof v === "number").length;
      case "ABS": return (g) => { const n = toNum(scalar(args[0])(g)); return typeof n === "number" ? Math.abs(n) : n; };
      case "ROUND": return (g) => {
        const n = toNum(scalar(args[0])(g));
        const d = toNum(args[1] ? scalar(args[1])(g) : 0);
        if (typeof n !== "number") return n;
        if (typeof d !== "number") return d;
        const k = 10 ** d;
        return (Math.sign(n) * Math.round(Math.abs(n) * k + 1e-9)) / k;
      };
      case "IF": return (g) => {
        const c = truthy(scalar(args[0])(g));
        if (typeof c !== "boolean") return c;
        return c ? scalar(args[1])(g) : args[2] ? scalar(args[2])(g) : false;
      };
      case "IFERROR": return (g) => { const v = scalar(args[0])(g); return isErr(v) ? scalar(args[1])(g) : v; };
      case "AND": return (g) => { for (const v of args.flatMap((a) => cellsOf(a, g))) { const t = truthy(v); if (typeof t !== "boolean") return t; if (!t) return false; } return true; };
      case "OR": return (g) => { for (const v of args.flatMap((a) => cellsOf(a, g))) { const t = truthy(v); if (typeof t !== "boolean") return t; if (t) return true; } return false; };
      default: return () => E("#NAME?");
    }
  };

  const primary = (): Node => {
    const t = eat();
    if (!t) throw new Error("eof");
    if (t.t === "num") { const n = Number(t.v); return () => n; }
    if (t.t === "str") return () => t.v;
    if (t.t === "ref") {
      if (t.v.includes(":")) return () => E("#VALUE!");
      const m = /([A-Z]+)(\d+)/.exec(t.v)!;
      const c = colNum(m[1]);
      const r = Number(m[2]);
      return (g) => g(r, c);
    }
    if (t.t === "name") {
      if (peek()?.v === "(") { eat("("); return call(t.v, parseArgs()); }
      if (t.v === "TRUE") return () => true;
      if (t.v === "FALSE") return () => false;
      return () => E("#NAME?");
    }
    if (t.v === "(") { const n = expr(); eat(")"); return n; }
    throw new Error("unexpected " + t.v);
  };
  const postfix = (): Node => {
    let n = primary();
    while (peek()?.v === "%") { eat("%"); const a = n; n = (g) => { const x = toNum(a(g)); return typeof x === "number" ? x / 100 : x; }; }
    return n;
  };
  const power = (): Node => {
    let n = unary();
    while (peek()?.v === "^") {
      eat("^");
      const a = n;
      const b = unary();
      n = (g) => { const x = toNum(a(g)); const y = toNum(b(g)); return typeof x !== "number" ? x : typeof y !== "number" ? y : x ** y; };
    }
    return n;
  };
  const unary = (): Node => {
    const t = peek();
    if (t?.t === "op" && (t.v === "-" || t.v === "+")) {
      eat();
      const a = unary();
      return t.v === "-" ? (g) => { const x = toNum(a(g)); return typeof x === "number" ? -x : x; } : a;
    }
    return postfix();
  };
  const bin = (next: () => Node, ops: string[], fn: (op: string, a: number, b: number) => Value): (() => Node) => () => {
    let n = next();
    while (peek()?.t === "op" && ops.includes(peek()!.v)) {
      const op = eat().v;
      const a = n;
      const b = next();
      n = (g) => { const x = toNum(a(g)); if (typeof x !== "number") return x; const y = toNum(b(g)); if (typeof y !== "number") return y; return fn(op, x, y); };
    }
    return n;
  };
  const mul = bin(power, ["*", "/"], (op, a, b) => (op === "*" ? a * b : b === 0 ? E("#DIV/0!") : a / b));
  const add = bin(mul, ["+", "-"], (op, a, b) => (op === "+" ? a + b : a - b));
  const concat = (): Node => {
    let n = add();
    while (peek()?.v === "&") { eat("&"); const a = n; const b = add(); n = (g) => { const x = a(g); const y = b(g); return isErr(x) ? x : isErr(y) ? y : toText(x) + toText(y); }; }
    return n;
  };
  const expr = (): Node => {
    let n = concat();
    while (peek()?.t === "op" && ["=", "<", ">", "<=", ">=", "<>"].includes(peek()!.v)) {
      const op = eat().v;
      const a = n;
      const b = concat();
      n = (g) => {
        const x = a(g); const y = b(g);
        if (isErr(x)) return x;
        if (isErr(y)) return y;
        const cmp = typeof x === "string" || typeof y === "string" ? toText(x).localeCompare(toText(y)) : (toNum(x) as number) - (toNum(y) as number);
        return op === "=" ? cmp === 0 : op === "<>" ? cmp !== 0 : op === "<" ? cmp < 0 : op === ">" ? cmp > 0 : op === "<=" ? cmp <= 0 : cmp >= 0;
      };
    }
    return n;
  };
  const root = expr();
  if (p < toks.length) throw new Error("trailing");
  return root;
}

/**
 * Công thức NGƯỜI DÙNG GÕ vào ô (2026-12-24, chủ dự án gõ "=78701,406 - 0,2" mà Enter không ra số): đổi cách viết số kiểu Việt Nam sang cú pháp
 * công thức (dấu chấm thập phân, dấu phẩy ngăn đối số) trước khi tính — công thức sẵn trong mẫu Excel thì không qua đây.
 * - Có dấu ";" (Excel tiếng Việt ngăn đối số bằng ";"): mọi "," là dấu thập phân, ";" là dấu ngăn đối số.
 * - Không có ";": "số,số" (số đứng riêng, không phải ô như A1) là số thập phân; "," còn lại vẫn là dấu ngăn đối số (vd SUM(E11,E17)).
 * - Số có cả dấu chấm và dấu phẩy ("78.701,406") thì dấu chấm là phân cách hàng nghìn.
 */
export function localFormula(text: string): string {
  const thousands = (s: string) => s.replace(/(^|[^A-Za-z0-9$.,])(\d{1,3}(?:\.\d{3})+),(\d+)/g, (_m, pre: string, int: string, dec: string) => `${pre}${int.replace(/\./g, "")},${dec}`);
  const t = thousands(text);
  if (t.includes(";")) return t.replace(/,/g, ".").replace(/;/g, ",");
  return t.replace(/(^|[^A-Za-z0-9$.,])(\d+),(\d+)/g, (_m, pre: string, int: string, dec: string) => `${pre}${int}.${dec}`);
}

const cache = new Map<string, Node>();
/** Biên dịch (có nhớ) một công thức, không kèm dấu "=". Cú pháp sai → ô báo #NAME?. */
export function compileFormula(text: string): Node {
  let n = cache.get(text);
  if (!n) {
    try {
      n = text.includes("!") ? () => E("#REF!") : parse(text);
    } catch {
      n = () => E("#NAME?");
    }
    cache.set(text, n);
  }
  return n;
}
