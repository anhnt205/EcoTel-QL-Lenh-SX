import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConveyorDoc } from "./conveyorLogic";
import { fmtQty, type ChiTieuSheet } from "./chiTieuLogic";

const TD = "border border-black px-1 py-0.5";
const TH = `${TD} font-bold text-center align-middle`;
const HL = "bg-sky-100 outline outline-2 outline-sky-400";

interface Props {
  doc: ConveyorDoc;
  sheet: ChiTieuSheet;
  year: number;
  month: number;
  loading: boolean;
  onFocusField: (id: string) => void;
  activeField?: string | null;
}

/** Tờ "Các chỉ tiêu khối lượng thực hiện": dòng chỉ tiêu × cột đơn vị (bốc xúc / vận chuyển), thu nhỏ vừa khung rồi cuộn ngang. */
export default function ChiTieuPaper({ doc, sheet, year, month, loading, onFocusField, activeField }: Props) {
  const exc = sheet.columns.filter((c) => c.group === "exc");
  const veh = sheet.columns.filter((c) => c.group === "veh");
  const width = 120 + 60 + 90 + sheet.columns.length * 78 + 260 + 64;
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
      <div data-testid="chitieu-paper" className="mx-auto border bg-white px-8 py-10 text-[14px] text-black shadow-md" style={{ width, zoom, fontFamily: "'Times New Roman', serif" }}>
        {(t.leftTop || t.leftOrg || t.rightTop || t.motto || t.placeDate) && (
          <div className="grid grid-cols-2 gap-8 text-center text-[15px]">
            <div>
              {line("f-leftTop", t.leftTop, "")}
              {line("f-leftOrg", t.leftOrg, "font-bold underline underline-offset-4")}
            </div>
            <div>
              {line("f-rightTop", t.rightTop, "font-bold")}
              {line("f-motto", t.motto, "font-bold underline underline-offset-4")}
              {line("f-placeDate", t.placeDate, "mt-1 italic")}
            </div>
          </div>
        )}
        <div className="my-4 text-center">
          {line("f-title", t.title, "text-lg font-bold")}
          {line("f-subtitle", t.subtitle, "text-[15px] font-bold")}
          {line("f-attach", t.attach, "mt-1 text-[15px] italic text-blue-800")}
        </div>

        <table className="w-full border-collapse text-[12.5px]">
          <thead>
            <tr>
              <th rowSpan={2} className={TH}>TT</th>
              <th rowSpan={2} className={TH}>NỘI DUNG</th>
              <th rowSpan={2} className={TH}>ĐVT</th>
              <th rowSpan={2} className={TH}>Tổng cộng</th>
              <th colSpan={exc.length} className={TH}>Bốc xúc</th>
              <th colSpan={veh.length} className={TH}>Vận chuyển</th>
              <th rowSpan={2} className={TH}>Ghi chú</th>
            </tr>
            <tr>
              {sheet.columns.map((c) => (
                <th key={`${c.group}${c.key}`} className={TH}>{c.label}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.lines.map((l) => {
              const sectionLike = l.kind === "section" || l.level === 0;
              return (
                <tr key={l.id} className={sectionLike ? "font-bold" : ""}>
                  <td className={`${TD} text-center`}>{l.tt}</td>
                  <td className={TD} style={{ paddingLeft: 4 + l.level * 14 }}>{l.label}</td>
                  <td className={`${TD} text-center`}>{l.unit}</td>
                  <td className={`${TD} text-right font-bold`}>{l.kind === "section" ? "" : fmtQty(l.total, l.unit)}</td>
                  {sheet.columns.map((c) => (
                    <td key={`${c.group}${c.key}`} className={`${TD} text-right`}>{l.kind !== "section" && c.group === l.group ? fmtQty(l.values[c.key] ?? null, l.unit) : ""}</td>
                  ))}
                  <td className={`${TD} whitespace-pre-wrap text-[11px] font-normal`}>{l.note}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
        {loading && <div className="mt-2 text-center font-sans text-sm text-gray-500">Đang tải…</div>}
        {!loading && sheet.options.products.length === 0 && <div className="mt-2 text-center font-sans text-sm text-gray-500">Chưa có kết quả tính sản lượng trong tháng {month}/{year}.</div>}

        <div className="mt-5 grid grid-cols-2 gap-8 text-center text-[15px] font-bold">
          {doc.signers.map((s, i) => (
            <div key={i} className="flex flex-col">
              {line(`f-signer-${i}-org`, s.org, "", "(đơn vị)")}
              {line(`f-signer-${i}-title`, s.title, "", "(chức danh)")}
              <div data-pf={`f-signer-${i}-name`} onClick={() => onFocusField(`f-signer-${i}-name`)} className={`mt-auto min-h-6 cursor-pointer rounded pt-16 ${on(`f-signer-${i}-name`)}`}>{s.name}</div>
            </div>
          ))}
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
