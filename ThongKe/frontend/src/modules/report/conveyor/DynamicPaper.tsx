import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConveyorDoc } from "./conveyorLogic";
import { cleanPivot, fmtPivot, type PivotTable } from "./dynamicLogic";
import { measureKind } from "../reportRound";

const TD = "border border-black px-1.5 py-0.5";
const HL = "bg-sky-100 outline outline-2 outline-sky-400";

interface Props {
  doc: ConveyorDoc;
  sheet: PivotTable;
  year: number;
  month: number;
  loading: boolean;
  onFocusField: (id: string) => void;
  activeField?: string | null;
}

/** Tờ Báo cáo động: đầu trang + tiêu đề + các bộ lọc đang bật + bảng tổng hợp (dòng con, dòng Tổng, Tổng cộng) + người ký. */
export default function DynamicPaper({ doc, sheet, year, month, loading, onFocusField, activeField }: Props) {
  const cfg = cleanPivot(doc.layout);
  const unitView = cfg.view === "rain" || cfg.view === "diff"; // biểu theo đơn vị: ghi chú ngay dưới bảng, có Nơi nhận
  const compact = !!sheet.compact;
  const width = Math.max(560, 40 + sheet.heads.length * (compact ? 110 : 150) + sheet.measures.length * (compact ? 44 : 110));
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => el.clientWidth && setZoom(Math.max(0.55, Math.min(1, el.clientWidth / width)));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, [width]);
  useEffect(() => {
    if (activeField) frame.current?.querySelector(`[data-pf="${activeField}"]`)?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [activeField]);
  const on = (id: string) => (activeField === id ? HL : "hover:bg-blue-50");
  const line = (id: string, value: string, className: string, empty = "") => (
    <div data-pf={id} onClick={() => onFocusField(id)} className={`cursor-pointer whitespace-pre-wrap rounded ${on(id)} ${className}`}>
      {value || <span className="text-gray-300">{empty}</span>}
    </div>
  );
  const t = doc.texts;

  return (
    <div ref={frame} className="min-w-0 overflow-x-auto">
      <div data-testid="dynamic-paper" className="mx-auto border bg-white px-8 py-10 text-[12pt] text-black shadow-md" style={{ width, zoom, fontFamily: "'Times New Roman', serif" }}>
        {(t.leftTop || t.leftOrg || t.rightTop || t.motto || t.placeDate) && (
          <div className="grid grid-cols-2 gap-8 text-center text-[12pt]">
            <div>
              {line("f-leftTop", t.leftTop, "text-[16pt]")}
              {line("f-leftOrg", t.leftOrg, "text-[14pt] font-bold underline underline-offset-4")}
            </div>
            <div>
              {line("f-rightTop", t.rightTop, "text-[16pt] font-bold")}
              {line("f-motto", t.motto, "text-[14pt] font-bold underline underline-offset-4")}
              {line("f-placeDate", t.placeDate, "mt-5 text-[12pt] italic")}
            </div>
          </div>
        )}
        <div className="my-4 text-center">
          {line("f-title", t.title, "text-[16pt] font-bold")}
          {line("f-subtitle", t.subtitle, "mt-2 text-[14pt] font-bold")}
          {!unitView && line("f-attach", t.attach, "mt-1 text-[12pt] italic text-blue-800")}
        </div>
        {sheet.filterLines.length > 0 && (
          <div className="mb-2 space-y-0.5 text-[12pt] italic" data-testid="dynamic-filters">
            {sheet.filterLines.map((l) => <div key={l}>{l}</div>)}
          </div>
        )}

        <table className={`w-full border-collapse ${compact ? "text-[9pt]" : "text-[12pt]"}`}>
          <thead>
            {sheet.groups && (
              <tr className="bg-gray-100">
                {sheet.heads.map((h) => <th key={h} rowSpan={2} className={`${TD} text-left font-bold ${compact ? "" : "text-[14pt]"}`}>{h}</th>)}
                {sheet.groups.map((g, i) => <th key={`${g.label}-${i}`} colSpan={g.span} className={`${TD} text-center font-bold ${compact ? "" : "text-[14pt]"}`}>{g.label}</th>)}
              </tr>
            )}
            <tr className="bg-gray-100">
              {!sheet.groups && sheet.heads.map((h) => <th key={h} className={`${TD} text-left font-bold ${compact ? "" : "text-[14pt]"}`}>{h}</th>)}
              {sheet.measures.map((m) => <th key={m.id} className={`${TD} text-center font-bold ${compact ? "px-0.5" : "text-[14pt]"}`}>{sheet.groups && m.id === "total" ? "" : m.label}</th>)}
            </tr>
          </thead>
          <tbody>
            {sheet.rows.map((r, i) => (
              <tr key={i} className={r.kind === "leaf" ? "" : r.kind === "subtotal" ? "bg-gray-50 font-bold" : "bg-gray-100 font-bold"}>
                {sheet.heads.map((_, c) => <td key={c} className={TD}>{r.cells[c]}</td>)}
                {sheet.measures.map((m, c) => <td key={m.id} className={`${TD} text-right tabular-nums`}>{fmtPivot(r.values[c] ?? null, m.scale, measureKind(m.id) === "distance")}</td>)}
              </tr>
            ))}
            {sheet.measures.length === 0 && <tr><td className={`${TD} text-center text-gray-500`} colSpan={Math.max(1, sheet.heads.length)}>Chưa chọn cột số liệu — thêm ở khung bên trái.</td></tr>}
          </tbody>
        </table>
        {loading && <div className="mt-2 text-center font-sans text-sm text-gray-500">Đang tải…</div>}
        {!loading && sheet.rows.length === 0 && sheet.measures.length > 0 && <div className="mt-2 text-center font-sans text-sm text-gray-500">Không có số liệu trong tháng {month}/{year} với các bộ lọc này.</div>}
        {sheet.truncated && <div className="mt-2 text-center font-sans text-sm text-red-600">Bảng quá chi tiết nên chỉ hiện phần đầu — bỏ bớt trường gom hàng hoặc thêm bộ lọc.</div>}

        {unitView && line("f-attach", t.attach, "mt-3 text-[12pt] font-bold italic text-red-600")}
        {/* biểu theo đơn vị: "Nơi nhận" bên trái, người ký bên phải — cùng một hàng như mẫu giấy (không bị che bởi bảng) */}
        <div className={`mt-5 grid gap-8 text-center text-[12pt] font-bold ${unitView && cfg.recipients ? "grid-cols-[1fr_2fr]" : "grid-cols-2"}`}>
          {unitView && cfg.recipients && (
            <div className="text-left text-[11pt] font-normal" data-testid="paper-recipients">
              <div className="font-bold italic">Nơi nhận:</div>
              <div className="whitespace-pre-wrap">{cfg.recipients}</div>
            </div>
          )}
          <div className={`grid grid-cols-2 gap-8 ${unitView && cfg.recipients ? "" : "col-span-2"}`} style={unitView && cfg.recipients ? undefined : { display: "contents" }}>
            {doc.signers.map((s, i) => (
              <div key={i} data-sign-slot={`${s.title}
${s.org}`} className="flex flex-col">
                {line(`f-signer-${i}-org`, s.org, "", "(đơn vị)")}
                {line(`f-signer-${i}-title`, s.title, "", "(chức danh)")}
                <div data-sign-name data-sign-user={s.userId ?? undefined} data-pf={`f-signer-${i}-name`} onClick={() => onFocusField(`f-signer-${i}-name`)} className={`mt-auto min-h-6 cursor-pointer rounded pt-16 ${on(`f-signer-${i}-name`)}`}>{s.name}</div>
              </div>
            ))}
          </div>
        </div>
        <div className="mt-4 space-y-1">
          {doc.reviewers.map((p, i) => (
            <div key={i} data-pf={`f-reviewer-${i}`} onClick={() => onFocusField(`f-reviewer-${i}`)} className={`cursor-pointer rounded ${on(`f-reviewer-${i}`)}`}>
              {p.title}:......................{p.name}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
