import { findSignSlots, type FootCell, type SheetSlot } from "./sheetSignSlots";
import { memo, useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties } from "react";
import { Minus, Plus, ScanLine } from "lucide-react";
import { cellFormat, evaluator, formatValue, keyOf, noFrame, parseNumber, pasteBlock, prepare, rawOf, strayCols, tableBox, visibleMerges, type Overrides, type SheetModel } from "./sheetModel";
import { sheetHeadingNeed } from "./sheetHeading";
import { NATION_LINES, ORG_LINES, placeLine } from "@/lib/paperHeading";
import type { HeadTexts } from "./sheetPaperHead";
import type { SheetSign } from "./sheetSign";

const PX_PER_CHAR = 7;
const colPx = (w: number) => Math.round(w * PX_PER_CHAR + 5);
/** khổ A4 ngang (297 mm) theo px màn hình */
const A4_LANDSCAPE_PX = 1123;
// không kẻ lưới mờ: chỉ hiện đúng đường kẻ của mẫu, như báo cáo 1. Phải là "none" (không phải "1px solid transparent"): bảng gộp viền
// (border-collapse) lấy viền của ô TRÊN khi hai viền cùng cỡ — viền trong suốt của dòng tiêu đề / tháng che mất đường kẻ trên cùng của bảng
// (chủ dự án 2026-12-22: "gạch ngang đâu, kẻ cho tôi").
const GRID = "none";
const INK = "1px solid #111";

function cellCss(model: SheetModel, si: number): CSSProperties {
  const s = si ? model.styles[si - 1] : {};
  const bd = s.bd ?? 0;
  return {
    fontFamily: "'Times New Roman', serif",
    fontSize: s.sz ? Math.round(s.sz * 1.28) : 14,
    fontWeight: s.b ? 700 : 400,
    fontStyle: s.i ? "italic" : "normal",
    textDecoration: s.u ? "underline" : undefined,
    color: "#000", // một màu mực đen như báo cáo 1 (không đỏ/xanh của mẫu)
    background: undefined,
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
  /** ô đang được chọn ở khung bên trái — tô nổi và cuộn tới */
  activeCell?: { r: number; c: number } | null;
  /** đầu trang chuẩn báo cáo động (sheetPaperHead) — có thì vẽ thay khối Tập đoàn / Quốc hiệu cũ */
  head?: HeadTexts;
  /** khối Người ký / Ký nháy (sheetSign) — tờ mẫu chưa có chỗ ký; vẽ dưới bảng */
  sign?: SheetSign;
}

/** Bảng tính hiển thị đúng bố cục sheet mẫu; bấm ô để nhập, ô công thức tự tính lại. */
function SheetGrid({ model, overrides, year, month, readOnly, showHidden, boundKeys, onChange, activeCell, head, sign }: Props) {
  const prepared = useMemo(() => prepare(model), [model]);
  const get = useMemo(() => evaluator(prepared, overrides, year, month), [prepared, overrides, year, month]);
  const [edit, setEdit] = useState<{ r: number; c: number; draft: string } | null>(null);
  // cột chỉ để nhập (model.inputCols): hiện khi đang nhập, ẩn khi chỉ xem
  const hiddenCols = useMemo(() => {
    if (showHidden) return new Set<number>();
    const input = new Set(readOnly ? [] : (model.inputCols ?? []));
    return new Set([...model.hiddenCols, ...strayCols(model)].filter((c) => !input.has(c)));
  }, [model, showHidden, readOnly]);
  const box = useMemo(() => tableBox(model), [model]);
  const hiddenRows = useMemo(() => new Set(model.hiddenRows), [model]);
  const cols = useMemo(() => Array.from({ length: model.cols }, (_, i) => i + 1).filter((c) => !hiddenCols.has(c)), [model, hiddenCols]);
  const rowsList = useMemo(() => Array.from({ length: model.rows }, (_, i) => i + 1).filter((r) => !hiddenRows.has(r)), [model, hiddenRows]);
  // ô gộp chỉ đếm cột / dòng đang hiện (mẫu gộp cả cột ẩn thì trước đây tiêu đề lấn sang phải, bảng vỡ cột)
  const layout = useMemo(() => visibleMerges(model, hiddenCols, hiddenRows), [model, hiddenCols, hiddenRows]);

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

  // dán cả khối ô chép từ Excel (2026-12-28): bắt đầu từ ô đang nhập, đi theo cột / dòng đang hiện; ô công thức của mẫu giữ nguyên
  const paste = (r: number, c: number, text: string): boolean => {
    const block = pasteBlock(text);
    if (!block) return false;
    const top = rowsList.indexOf(r);
    const left = cols.indexOf(c);
    if (top < 0 || left < 0) return false;
    block.forEach((line, i) => {
      const rr = rowsList[top + i];
      if (rr === undefined) return;
      line.forEach((value, j) => {
        const cc = cols[left + j];
        if (cc === undefined || layout.covered.has(rr * 4096 + cc)) return;
        const raw = rawOf(prepared, overrides, rr, cc, year, month);
        if ((raw.kind === "formula" && !raw.user) || (!value && raw.kind === "empty")) return;
        const n = parseNumber(value);
        onChange?.(keyOf(rr, cc), n !== null && !value.endsWith("%") ? n : value);
      });
    });
    setEdit(null);
    return true;
  };

  // chỗ ký có sẵn của mẫu (khi tờ không dùng khối ký riêng `sign`): đánh dấu để Trình duyệt chọn người theo đúng chức danh
  const slots = useMemo(() => {
    const none = { byName: new Map<number, SheetSlot>(), empty: [] as SheetSlot[] };
    if (sign || !box) return none;
    const cells: FootCell[] = [];
    for (const r of rowsList) {
      if (r <= box.bottom) continue;
      cols.forEach((vc, col) => {
        const i = r * 4096 + vc;
        if (layout.covered.has(i)) return;
        const sp = layout.at.get(i);
        const src = sp ? sp[2] : i;
        const v = get(Math.floor(src / 4096), src % 4096);
        if (typeof v === "string" && v.trim()) cells.push({ id: i, row: r, col, span: sp?.[1] ?? 1, text: v });
      });
    }
    for (const slot of findSignSlots(cells)) {
      if (slot.nameId != null) none.byName.set(slot.nameId, slot);
      else none.empty.push(slot);
    }
    return none;
  }, [sign, box, rowsList, cols, layout, get]);

  const rowPx = (r: number) => (model.heights[r] ? Math.round(model.heights[r] * 1.34) : 20);
  // chỗ trống (px) giữa chức danh và tên — chữ ký co cho vừa khoảng này, không đè lên chức danh
  const signRoom = (s: SheetSlot) => rowsList.reduce((sum, r) => (r > s.titleEnd && r < s.nameRow ? sum + rowPx(r) : sum), 0);

  const heading = useMemo(() => sheetHeadingNeed(model, overrides), [model, overrides]);
  const tableWidth = cols.reduce((s, c) => s + colPx(model.widths[c - 1] ?? 9), 0);
  // 2026-12-23 (chủ dự án: "sao to thế này", "bạn đồng bộ như tôi bảo chưa"): mọi tờ chung MỘT tỉ lệ xem theo khổ A4 ngang — chữ các tờ to bằng
  // nhau trên màn hình; tờ hẹp nằm giữa trang A4, tờ rộng hơn A4 thì cuộn ngang ("Vừa khổ" co cả tờ cho vừa khung)
  const paperWidth = Math.max(tableWidth + 64, A4_LANDSCAPE_PX);
  const frame = useRef<HTMLDivElement>(null);
  const [fitZoom, setFitZoom] = useState(1);
  // người dùng bấm + / − thì giữ cỡ đó; "Vừa khổ" trả về tự co vừa khung
  const [userZoom, setUserZoom] = useState<number | null>(null);
  const zoom = userZoom ?? fitZoom;
  const step = (d: number) => setUserZoom(Math.min(2.5, Math.max(0.3, Math.round(((userZoom ?? fitZoom) + d) * 10) / 10)));
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => el.clientWidth && setFitZoom(Math.max(0.5, Math.min(1, el.clientWidth / A4_LANDSCAPE_PX)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [paperWidth]);
  useEffect(() => {
    if (activeCell) frame.current?.querySelector(`[data-r="${activeCell.r}"][data-c="${activeCell.c}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeCell]);

  // tờ giấy trắng như báo cáo 1: viền mảnh, bóng đổ, chữ đen; thu nhỏ vừa khung rồi cuộn ngang
  return (
    <div className="min-w-0">
    <div className="mb-2 flex items-center justify-end gap-1 text-xs" data-testid="sheet-zoom" data-no-print>
      <button type="button" className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" onClick={() => step(-0.1)} title="Thu nhỏ" aria-label="Thu nhỏ"><Minus className="h-4 w-4" /></button>
      <span className="w-12 text-center font-semibold tabular-nums text-slate-700">{Math.round(zoom * 100)}%</span>
      <button type="button" className="flex h-7 w-7 items-center justify-center rounded border border-slate-300 bg-white text-slate-700 hover:bg-slate-50" onClick={() => step(0.1)} title="Phóng to" aria-label="Phóng to"><Plus className="h-4 w-4" /></button>
      <button type="button" className="ml-1 flex h-7 items-center gap-1 rounded border border-slate-300 bg-white px-2 font-semibold text-slate-700 hover:bg-slate-50" onClick={() => setUserZoom(frame.current?.clientWidth ? Math.max(0.3, Math.min(1, frame.current.clientWidth / paperWidth)) : null)} title="Co cả tờ vừa khung xem" aria-label="Vừa khổ"><ScanLine className="h-4 w-4" />Vừa khổ</button>
    </div>
    <div ref={frame} className="min-w-0 overflow-x-auto">
    <div data-testid="sheet-paper" className="mx-auto border bg-white px-8 py-10 text-black shadow-md" style={{ width: paperWidth, zoom }}>
      {head && <PaperHead texts={head} />}
      {!head && heading.needed && (
        <div data-testid="sheet-heading" className="mb-2 flex items-start justify-between gap-6 text-center text-[12pt] leading-snug" style={{ fontFamily: "'Times New Roman', serif" }}>
          <div>
            <div>{ORG_LINES[0]}</div>
            <div>{ORG_LINES[1]}</div>
            {!heading.hasCompany && <div className="text-[16pt] font-bold underline underline-offset-2">{ORG_LINES[2]}</div>}
          </div>
          <div>
            <div className="text-[16pt] font-bold">{NATION_LINES[0]}</div>
            <div className="text-[14pt] font-bold underline underline-offset-2">{NATION_LINES[1]}</div>
            <div className="mt-1 italic">{placeLine(year)}</div>
          </div>
        </div>
      )}
      <table style={{ borderCollapse: "collapse", tableLayout: "fixed", width: tableWidth, margin: "0 auto" }}>
        <colgroup>
          {cols.map((c) => (
            <col key={c} style={{ width: colPx(model.widths[c - 1] ?? 9) }} />
          ))}
        </colgroup>
        <tbody>
          {rowsList.map((r) => (
            <tr key={r} style={{ height: rowPx(r) }}>
              {cols.map((vc) => {
                const i = r * 4096 + vc;
                if (layout.covered.has(i)) return null;
                const sp = layout.at.get(i);
                // ô gộp có ô gốc ở cột / dòng ẩn: vẽ ở ô hiện đầu tiên, nội dung + kiểu lấy theo ô gốc
                const src = sp ? sp[2] : i;
                const c = src % 4096;
                const rr = Math.floor(src / 4096);
                const rec = prepared.tpl.get(src);
                const raw = rawOf(prepared, overrides, rr, c, year, month);
                const isInput = rr >= model.dataStart && c > 1 && (raw.kind !== "formula" || raw.user);
                const editing = edit && edit.r === rr && edit.c === c;
                const v = get(rr, c);
                const css = cellCss(model, rec?.[2] ?? 0);
                // mọi ô trong khung bảng đủ 4 đường kẻ (kể cả ô trống mẫu không có kiểu)
                if (box && rr >= box.top && rr <= box.bottom && c >= box.left && c <= box.right && !noFrame(model, rec?.[2])) css.borderTop = css.borderRight = css.borderBottom = css.borderLeft = INK;
                // ngoài khung bảng KHÔNG có đường kẻ nào (đầu / cuối trang): bỏ viền thừa của file gốc
                else if (box) css.borderTop = css.borderRight = css.borderBottom = css.borderLeft = GRID;
                const active = activeCell?.r === rr && activeCell?.c === c;
                if (typeof v === "number" && !css.textAlign) css.textAlign = "right";
                const auto = boundKeys?.has(keyOf(rr, c)) ?? false;
                if (active && !editing) { css.background = "#e0f2fe"; css.outline = "2px solid #38bdf8"; }
                // chữ dài tràn sang ô trống bên phải như Excel (chỉ khi các ô kế tiếp đều trống)
                if (typeof v === "string" && !editing && css.whiteSpace === "nowrap" && (!css.textAlign || css.textAlign === "left")) {
                  const wide = (sp?.[1] ?? 1) - 1;
                  let free = true;
                  for (let k = 1; k <= 6 && free; k++) {
                    const j = c + wide + k;
                    if (j > model.cols) break;
                    free = !layout.covered.has(rr * 4096 + j) && rawOf(prepared, overrides, rr, j, year, month).kind === "empty";
                  }
                  if (free) css.overflow = "visible";
                }
                // ô tên người ký: ô có tên của mẫu, hoặc ô trống đúng chỗ khi mẫu chưa ghi tên
                const column = cols.indexOf(vc);
                const slot = slots.byName.get(i) ?? slots.empty.find((s) => s.nameRow === r && column <= s.col && s.col < column + (sp?.[1] ?? 1));
                return (
                  <td data-sign-slot={slot?.title} data-sign-room={slot ? signRoom(slot) : undefined} key={vc} rowSpan={sp?.[0]} colSpan={sp?.[1]} style={css} className={isInput && !readOnly && !active ? "cursor-text hover:bg-blue-50" : undefined} title={auto ? "Số tự động từ kết quả tính sản lượng — gõ để ghi đè" : undefined} onClick={() => !editing && startEdit(rr, c)} data-r={rr} data-c={c}>
                    {editing ? (
                      <input
                        autoFocus
                        value={edit.draft}
                        onChange={(e) => setEdit({ ...edit, draft: e.target.value })}
                        onPaste={(e) => {
                          if (paste(rr, c, e.clipboardData.getData("text"))) e.preventDefault();
                        }}
                        onBlur={() => editRef.current?.r === rr && editRef.current.c === c && commit()}
                        onKeyDown={(e) => {
                          if (e.key === "Enter") { e.preventDefault(); commit("down"); }
                          else if (e.key === "Tab") { e.preventDefault(); commit("right"); }
                          else if (e.key === "Escape") setEdit(null);
                        }}
                        className="w-full min-w-0 border-0 bg-sky-50 p-0 outline outline-2 outline-sky-400"
                        style={{ font: "inherit", textAlign: css.textAlign }}
                      />
                    ) : slot ? (
                      <span data-sign-name>{formatValue(v, cellFormat(model, rr, c, rec?.[2] ? model.styles[rec[2] - 1].nf : undefined))}</span>
                    ) : (
                      formatValue(v, cellFormat(model, rr, c, rec?.[2] ? model.styles[rec[2] - 1].nf : undefined))
                    )}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
      {sign && <SignFoot sign={sign} />}
    </div>
    </div>
    </div>
  );
}
export default memo(SheetGrid);

/** Khối ký dưới bảng — như báo cáo động (DynamicPaper / MatrixPaper): người ký chia 2 cột, dưới cùng các dòng ký nháy. */
function SignFoot({ sign }: { sign: SheetSign }) {
  return (
    <div data-testid="sheet-sign" className="mt-5 text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
      <div className="grid grid-cols-2 gap-8 text-center text-[12pt] font-bold">
        {sign.signers.map((s, i) => (
          <div key={i} data-sign-slot={`${s.title}
${s.org}`} className="flex flex-col">
            <div className="whitespace-pre-wrap">{s.org}</div>
            <div className="whitespace-pre-wrap">{s.title}</div>
            <div data-sign-name data-sign-user={s.userId ?? undefined} className="mt-auto min-h-6 pt-16">{s.name}</div>
          </div>
        ))}
      </div>
      {sign.reviewers.length > 0 && (
        <div className="mt-4 space-y-1 text-[12pt]">
          {sign.reviewers.map((p, i) => (
            <div key={i}>{p.title}:......................{p.name}</div>
          ))}
        </div>
      )}
    </div>
  );
}

/** Đầu trang theo chuẩn báo cáo động (DynamicPaper): trái Công ty / Đơn vị, phải Quốc hiệu / Tiêu ngữ / nơi ngày; giữa Tiêu đề / Nội dung / Đính kèm. */
function PaperHead({ texts: t }: { texts: HeadTexts }) {
  const line = (v: string, cls: string) => (v.trim() ? <div className={`whitespace-pre-wrap ${cls}`}>{v}</div> : null);
  return (
    <div data-testid="sheet-paper-head" className="text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
      <div className="grid grid-cols-2 gap-8 text-center text-[12pt]">
        <div>
          {line(t.leftTop, "text-[16pt]")}
          {line(t.leftOrg, "text-[14pt] font-bold underline underline-offset-4")}
        </div>
        <div>
          {line(t.rightTop, "text-[16pt] font-bold")}
          {line(t.motto, "text-[14pt] font-bold underline underline-offset-4")}
          {line(t.placeDate, "mt-5 text-[12pt] italic")}
        </div>
      </div>
      <div className="my-4 text-center">
        {line(t.title, "text-[16pt] font-bold")}
        {line(t.subtitle, "mt-2 text-[14pt] font-bold")}
        {line(t.attach, "mt-1 text-[12pt] italic")}
      </div>
    </div>
  );
}
