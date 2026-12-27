import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConveyorDoc } from "./conveyorLogic";
import { fmt3 } from "./conveyorLogic";
import { fmtTrips, fmtVolume, parseDensity, type OutSheet } from "./outLogic";

const PAPER_WIDTH = 1040;
const TD = "border border-black px-1.5 py-0.5";
const TH = `${TD} text-[14pt] font-bold text-center align-middle`;
const HL = "bg-sky-100 outline outline-2 outline-sky-400";

interface Props {
  doc: ConveyorDoc;
  sheet: OutSheet;
  year: number;
  month: number;
  loading: boolean;
  onFocusField: (id: string) => void;
  activeField?: string | null;
}

/** Tờ "Đá xúc ra khỏi bunke băng tải" xem trước: bố cục theo file Excel mẫu, đổi theo từng phím gõ, tự thu nhỏ vừa khung. */
export default function OutPaper({ doc, sheet, year, month, loading, onFocusField, activeField }: Props) {
  const frame = useRef<HTMLDivElement>(null);
  const [zoom, setZoom] = useState(1);
  useLayoutEffect(() => {
    const el = frame.current;
    if (!el) return;
    const fit = () => el.clientWidth && setZoom(Math.min(1, el.clientWidth / PAPER_WIDTH));
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(el);
    return () => watch.disconnect();
  }, []);
  useEffect(() => {
    if (activeField) frame.current?.querySelector(`[data-pf="${activeField}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeField]);
  const on = (id: string) => (activeField === id ? HL : "hover:bg-blue-50");
  const line = (id: string, value: string, className: string, empty = "") => (
    <div data-pf={id} onClick={() => onFocusField(id)} className={`cursor-pointer whitespace-pre-wrap rounded ${on(id)} ${className}`}>
      {value || <span className="text-gray-300">{empty}</span>}
    </div>
  );
  const t = doc.texts;
  const density = parseDensity(doc.density);

  return (
    <div ref={frame} className="min-w-0">
      <div data-testid="out-paper" className="mx-auto border bg-white px-8 py-10 text-[12pt] text-black shadow-md" style={{ width: PAPER_WIDTH, zoom, fontFamily: "'Times New Roman', serif" }}>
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
        <div className="my-4 text-center">
          {line("f-title", t.title, "text-[16pt] font-bold")}
          {line("f-subtitle", t.subtitle, "mt-2 text-[14pt] font-bold")}
          {line("f-attach", t.attach, "mt-1 text-[12pt] italic text-blue-800")}
        </div>

        <table className="w-full border-collapse">
          <thead>
            <tr>
              {["NGÀY", "MÁY XÚC", "PXVT", "SỐ XE", "SỐ CHUYẾN", "M3"].map((h) => (
                <th key={h} className={TH}>{h}</th>
              ))}
              <th data-pf="f-density" onClick={() => onFocusField("f-density")} className={`${TH} cursor-pointer ${on("f-density")}`}>THỂ TRỌNG<br />(tấn/m3)</th>
              <th className={TH}>KHỐI LƯỢNG<br />(tấn)</th>
            </tr>
          </thead>
          <tbody>
            {sheet.lines.map((l, i) => (
              <tr key={i} className={l.kind === "day" ? "font-bold" : ""}>
                {l.kind === "day" ? (
                  <td colSpan={4} className={`${TD} text-center`}>{l.day}</td>
                ) : (
                  <>
                    <td className={`${TD} text-center`}>{l.day}</td>
                    <td className={TD}>{l.excavator}</td>
                    <td className={`${TD} text-center`}>{l.unit}</td>
                    <td className={`${TD} text-center`}>{l.vehicle}</td>
                  </>
                )}
                <td className={`${TD} text-right`}>{fmtTrips(l.trips)}</td>
                <td className={`${TD} text-right`}>{fmtVolume(l.m3)}</td>
                <td className={`${TD} text-right`}>{density === null ? "" : fmt3(density)}</td>
                <td className={`${TD} text-right`}>{fmtTrips(l.ton)}</td>
              </tr>
            ))}
            {sheet.lines.length === 0 && (
              <tr>
                <td colSpan={8} className={`${TD} py-4 text-center font-sans text-sm text-gray-500`}>
                  {loading ? "Đang tải…" : `Chưa có chuyến nào theo nguồn đã chọn trong tháng ${month}/${year}.`}
                </td>
              </tr>
            )}
            <tr className="font-bold">
              <td colSpan={4} className={`${TD} text-center`}>Tổng cộng</td>
              <td className={`${TD} text-right`}>{fmtTrips(sheet.total.trips)}</td>
              <td className={`${TD} text-right`}>{fmtVolume(sheet.total.m3)}</td>
              <td className={`${TD} text-right`}>{density === null ? "" : fmt3(density)}</td>
              <td className={`${TD} text-right`}>{fmtTrips(sheet.total.ton)}</td>
            </tr>
          </tbody>
        </table>

        <div className="mt-5 grid grid-cols-2 gap-8 text-center text-[12pt] font-bold">
          {doc.signers.map((s, i) => (
            <div key={i} data-sign-slot={`${s.title}
${s.org}`} className="flex flex-col">
              {line(`f-signer-${i}-org`, s.org, "", "(đơn vị)")}
              {line(`f-signer-${i}-title`, s.title, "", "(chức danh)")}
              <div data-sign-name data-sign-user={s.userId ?? undefined} data-pf={`f-signer-${i}-name`} onClick={() => onFocusField(`f-signer-${i}-name`)} className={`mt-auto min-h-6 cursor-pointer rounded pt-16 ${on(`f-signer-${i}-name`)}`}>{s.name}</div>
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
