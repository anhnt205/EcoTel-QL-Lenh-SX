import { memo, useMemo, useRef, useState, type CSSProperties } from "react";
import { evaluator, formatValue, keyOf, parseNumber, prepare, rawOf, type Overrides, type SheetModel } from "./sheetModel";

const PX_PER_CHAR = 7;
const colPx = (w: number) => Math.round(w * PX_PER_CHAR + 5);
const GRID = "1px solid #e2e8f0";
const INK = "1px solid #111";

function cellCss(model: SheetModel, si: number, input: boolean): CSSProperties {
  const s = si ? model.styles[si - 1] : {};
  const bd = s.bd ?? 0;
  return {
    fontFamily: "'Times New Roman', serif",
    fontSize: s.sz ? Math.round(s.sz * 1.28) : 14,
    fontWeight: s.b ? 700 : 400,
    fontStyle: s.i ? "italic" : "normal",
    textDecoration: s.u ? "underline" : undefined,
    color: s.fc,
    background: s.bg ?? (input ? "#fffdf0" : undefined),
    textAlign: s.h === "justify" || s.h === "fill" ? "left" : s.h,
    verticalAlign: s.v === "top" ? "top" : s.v === "bottom" ? "bottom" : "middle",
    whiteSpace: s.w ? "pre-wrap" : "nowrap",
    overflow: "hidden",
    padding: "1px 3px",
    borderTop: bd & 1 ? INK : GRID,
    borderRight: bd & 2 ? INK : GRID,
    borderBottom: bd & 4 ? INK : GRID,
    borderLeft: bd & 8 ? INK : GRID,
  };
}

interface Props {
  model: SheetModel;
  overrides: Overrides;
  year: number;
  month: number;
  readOnly?: boolean;
  /** true: hiện cả các cột mà file mẫu đang ẩn */
  showHidden?: boolean;
  /** ô có số điền tự động (chưa bị gõ đè) — tô nền xanh */
  boundKeys?: ReadonlySet<string>;
  onChange?: (key: string, value: string | number) => void;
}

/** Bảng tính hiển thị đúng bố cục sheet mẫu; bấm ô để nhập, ô công thức tự tính lại. */
function SheetGrid({ model, overrides, year, month, readOnly, showHidden, boundKeys, onChange }: Props) {
  const prepared = useMemo(() => prepare(model), [model]);
  const get = useMemo(() => evaluator(prepared, overrides, year, month), [prepared, overrides, year, month]);
  const [edit, setEdit] = useState<{ r: number; c: number; draft: string } | null>(null);
  const hiddenCols = useMemo(() => new Set(showHidden ? [] : model.hiddenCols), [model, showHidden]);
  const hiddenRows = useMemo(() => new Set(model.hiddenRows), [model]);
  const cols = useMemo(() => Array.from({ length: model.cols }, (_, i) => i + 1).filter((c) => !hiddenCols.has(c)), [model, hiddenCols]);
  const rowsList = useMemo(() => Array.from({ length: model.rows }, (_, i) => i + 1).filter((r) => !hiddenRows.has(r)), [model, hiddenRows]);

  const editRef = useRef(edit);
  editRef.current = edit;
  const draftOf = (r: number, c: number) => {
    const raw = rawOf(prepared, overrides, r, c, year, month);
    return raw.kind === "formula" ? `=${raw.text}` : raw.kind === "num" ? String(raw.num).replace(".", ",") : raw.kind === "text" ? raw.text : "";
  };
  const startEdit = (r: number, c: number) => {
    if (!readOnly) setEdit({ r, c, draft: draftOf(r, c) });
  };
  const commit = (move?: "down" | "right") => {
    if (!edit) return;
    const { r, c, draft } = edit;
    if (draft !== draftOf(r, c)) {
      const n = draft.startsWith("=") ? null : parseNumber(draft);
      onChange?.(keyOf(r, c), draft.startsWith("=") ? draft : n !== null && !draft.trim().endsWith("%") ? n : draft);
    }
    if (!move) return setEdit(null);
    const nr = move === "down" ? Math.min(r + 1, model.rows) : r;
    const nc = move === "right" ? Math.min(c + 1, model.cols) : c;
    setEdit({ r: nr, c: nc, draft: draftOf(nr, nc) });
  };

  return (
    <div className="max-h-[78vh] overflow-auto rounded border border-slate-300 bg-white">
      <table style={{ borderCollapse: "collapse", tableLayout: "fixed", width: cols.reduce((s, c) => s + colPx(model.widths[c - 1] ?? 9), 0) }}>
        <colgroup>
          {cols.map((c) => (
            <col key={c} style={{ width: colPx(model.widths[c - 1] ?? 9) }} />
          ))}
        </colgroup>
        <tbody>
          {rowsList.map((r) => (
            <tr key={r} style={{ height: model.heights[r] ? Math.round(model.heights[r] * 1.34) : 20 }}>
              {cols.map((c) => {
                const i = r * 4096 + c;
                if (prepared.covered.has(i)) return null;
                const rec = prepared.tpl.get(i);
                const sp = prepared.span.get(i);
                const raw = rawOf(prepared, overrides, r, c, year, month);
                const isInput = r >= model.dataStart && c > 1 && (raw.kind !== "formula" || raw.user);
                const editing = edit && edit.r === r && edit.c === c;
                const v = get(r, c);
                const css = cellCss(model, rec?.[2] ?? 0, isInput && !readOnly);
                if (typeof v === "number" && !css.textAlign) css.textAlign = "right";
                const auto = boundKeys?.has(keyOf(r, c)) ?? false;
                if (auto && !editing) css.background = "#e8f7ee";
                // chữ dài tràn sang ô trống bên phải như Excel (chỉ khi các ô kế tiếp đều trống)
                if (typeof v === "string" && !editing && css.whiteSpace === "nowrap" && (!css.textAlign || css.textAlign === "left")) {
                  const wide = (sp?.[1] ?? 1) - 1;
                  let free = true;
                  for (let k = 1; k <= 6 && free; k++) {
                    const j = c + wide + k;
                    if (j > model.cols) break;
                    free = !prepared.covered.has(r * 4096 + j) && rawOf(prepared, overrides, r, j, year, month).kind === "empty";
                  }
                  if (free) css.overflow = "visible";
                }
                return (
                  <td key={c} rowSpan={sp?.[0]} colSpan={sp?.[1]} style={css} title={auto ? "Số tự động từ kết quả tính sản lượng — gõ để ghi đè" : undefined} onClick={() => !editing && startEdit(r, c)} data-r={r} data-c={c}>
                    {editing ? (
                      <input
                        autoFocus
                        value={edit.draft}
                        onChange={(e) => setEdit({ ...edit, draft: e.target.value })}
                        onBlur={() => editRef.current?.r === r && editRef.current.c === c && commit()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); commit("down"); }
                          else if (e.key === "Tab") { e.preventDefault(); commit("right"); }
                          else if (e.key === "Escape") setEdit(null);
                        }}
                        className="w-full min-w-0 border-0 bg-sky-50 p-0 outline outline-2 outline-sky-400"
                        style={{ font: "inherit", textAlign: css.textAlign }}
                      />
                    ) : (
                      formatValue(v, rec?.[2] ? model.styles[rec[2] - 1].nf : undefined)
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
export default memo(SheetGrid);
