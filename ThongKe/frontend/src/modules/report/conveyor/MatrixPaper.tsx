import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { ConveyorDoc } from "./conveyorLogic";
import { fmtM3, type MatrixSheet } from "./matrixLogic";

const TD = "border border-black px-1 py-0.5";
const TH = `${TD} text-[14pt] font-bold text-center align-middle`;
const HL = "bg-sky-100 outline outline-2 outline-sky-400";

interface Props {
  doc: ConveyorDoc;
  sheet: MatrixSheet;
  year: number;
  month: number;
  loading: boolean;
  onFocusField: (id: string) => void;
  activeField?: string | null;
}

/** Tờ "Tổng hợp số liệu thống kê băng tải": bảng máy xúc × chủng loại × ngày rộng theo số ngày có số liệu, tờ thu nhỏ vừa khung (tối thiểu 55%) rồi cuộn ngang. */
export default function MatrixPaper({ doc, sheet, year, month, loading, onFocusField, activeField }: Props) {
  const width = Math.max(1040, 200 + (sheet.days.length + 1) * 62);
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
      <div data-testid="matrix-paper" className="mx-auto border bg-white px-8 py-10 text-[12pt] text-black shadow-md" style={{ width, zoom, fontFamily: "'Times New Roman', serif" }}>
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
        <div className="mb-1 text-right italic">ĐVT: m3</div>

        <table className="w-full border-collapse text-[12pt]">
          <thead>
            <tr>
              <th rowSpan={2} className={TH}>Máy xúc</th>
              <th rowSpan={2} className={TH}>Chủng loại hàng</th>
              <th colSpan={Math.max(1, sheet.days.length)} className={TH}>Ngày</th>
              <th rowSpan={2} className={TH}>Cộng (m3)</th>
            </tr>
            <tr>
              {sheet.days.length === 0 && <th className={TD} />}
              {sheet.days.map((d) => (
                <th key={d} className={`${TD} text-[14pt] font-bold`}>{d}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.groups.map((g) =>
              g.lines.map((l, i) => (
                <tr key={`${g.excavator}-${l.cargo}`}>
                  {i === 0 && <td rowSpan={g.lines.length} className={`${TD} text-center font-bold`}>{g.excavator}</td>}
                  <td className={TD}>{l.cargo}</td>
                  {sheet.days.map((d) => (
                    <td key={d} className={`${TD} text-right`}>{l.cells[d] ? fmtM3(l.cells[d]) : ""}</td>
                  ))}
                  <td className={`${TD} text-right font-bold`}>{fmtM3(l.total)}</td>
                </tr>
              )),
            )}
            {sheet.groups.length === 0 && (
              <tr>
                <td colSpan={sheet.days.length + 3} className={`${TD} py-4 text-center font-sans text-sm text-gray-500`}>
                  {loading ? "Đang tải…" : `Chưa có chuyến nào theo nguồn đã chọn trong tháng ${month}/${year}.`}
                </td>
              </tr>
            )}
            <tr className="font-bold">
              <td colSpan={2} className={`${TD} text-center`}>Tổng Cộng</td>
              {sheet.days.map((d) => (
                <td key={d} className={`${TD} text-right`}>{fmtM3(sheet.dayTotals[d] ?? 0)}</td>
              ))}
              {sheet.days.length === 0 && <td className={TD} />}
              <td className={`${TD} text-right`}>{fmtM3(sheet.grandTotal)}</td>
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
