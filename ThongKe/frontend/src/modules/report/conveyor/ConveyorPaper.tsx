import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { fmt0, fmt3, parseQuantity, type ConveyorDoc, type ConveyorSheet } from "./conveyorLogic";

const PAPER_WIDTH = 1040;
const TD = "border border-black px-1.5 py-0.5";
const TH = `${TD} text-[14pt] font-bold text-center align-middle`;

interface Props {
  doc: ConveyorDoc;
  sheet: ConveyorSheet;
  year: number;
  month: number;
  loading: boolean;
  /** báo cáo có bảng số liệu; không thì chỉ có đầu trang, tên và người ký */
  hasData: boolean;
  /** bấm vào một chỗ trên tờ giấy → nhảy tới ô nhập tương ứng bên trái */
  onFocusField: (id: string) => void;
  /** ô đang gõ bên trái → làm sáng chỗ tương ứng trên tờ giấy */
  activeField?: string | null;
}

/** Tờ báo cáo xem trước: đổi theo từng phím gõ ở khung nhập, tự thu nhỏ vừa khung bên phải. */
const HL = "bg-sky-100 outline outline-2 outline-sky-400";

export default function ConveyorPaper({ doc, sheet, year, month, loading, hasData, onFocusField, activeField }: Props) {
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

  // chỗ được làm sáng cuộn vào tầm nhìn (tờ có thể dài hơn khung)
  useEffect(() => {
    if (activeField) frame.current?.querySelector(`[data-pf="${activeField}"]`)?.scrollIntoView({ block: "nearest" });
  }, [activeField]);
  const on = (id: string) => (activeField === id ? HL : "hover:bg-blue-50");
  const line = (id: string, value: string, className: string, empty = "") => (
    <div data-pf={id} onClick={() => onFocusField(id)} className={`cursor-pointer whitespace-pre-wrap rounded ${on(id)} ${className}`}>
      {value || <span className="text-gray-300">{empty}</span>}
    </div>
  );
  const outM3 = parseQuantity(doc.outM3);
  const outTon = parseQuantity(doc.outTon);
  const t = doc.texts;

  return (
    <div ref={frame} className="min-w-0">
      <div
        data-testid="conveyor-paper"
        className="mx-auto border bg-white px-8 py-10 text-[12pt] text-black shadow-md"
        style={{ width: PAPER_WIDTH, zoom, fontFamily: "'Times New Roman', serif" }}
      >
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

        {!hasData && (
          <div className="border border-dashed border-gray-400 py-16 text-center font-sans text-sm text-gray-500">Báo cáo này chưa có bảng số liệu — gửi mẫu để thêm.</div>
        )}
        {hasData && (
        <table className="w-full border-collapse">
          <thead>
            <tr>
              <th rowSpan={2} className={`${TH} w-9`}>TT</th>
              <th rowSpan={2} className={TH}>Khu vực</th>
              <th rowSpan={2} className={TH}>Tầng xúc</th>
              <th rowSpan={2} className={TH}>Máy xúc</th>
              <th className={TH}>V đất đá đổ vào bunke băng tải</th>
              <th className={TH}>Thể trọng</th>
              <th className={TH}>Khối lượng đất đá đổ vào bunke băng tải</th>
              <th colSpan={2} className={TH}>Khối lượng đá đã xúc ra khỏi bunke được xe Cao Sơn vận chuyển ra bãi thải</th>
              <th className={TH}>Khối lượng nghiệm thu</th>
            </tr>
            <tr>
              {["V(m³)", "(Tấn/m³)", "(Tấn)", "(m³)", "(Tấn)", "(Tấn)"].map((u, i) => (
                <th key={i} className={`${TD} text-[14pt] font-normal`}>{u}</th>
              ))}
            </tr>
            <tr className="italic">
              {["1", "2", "3", "4", "5", "6", "7=5*6", "8", "9", "10=7-9"].map((n) => (
                <th key={n} className={`${TD} font-normal`}>{n}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.lines.map((l, i) => (
              <tr key={i} className={l.kind === "floor" ? "font-bold text-red-600" : l.kind === "seam" ? "font-bold" : ""}>
                {l.kind === "seam" ? (
                  <td colSpan={4} className={`${TD} text-center`}>{l.label}</td>
                ) : (
                  <>
                    <td className={TD} />
                    <td className={`${TD} text-center font-bold`}>{l.area}</td>
                    <td className={`${TD} ${l.kind === "floor" ? "whitespace-nowrap" : "text-right"}`}>{l.floor}</td>
                    <td className={TD}>{l.excavator}</td>
                  </>
                )}
                <td className={`${TD} text-right`}>{fmt0(l.m3)}</td>
                <td className={`${TD} text-right`}>{fmt3(l.density)}</td>
                <td className={`${TD} text-right`}>{fmt0(l.ton)}</td>
                <td className={TD} />
                <td className={TD} />
                <td className={TD} />
              </tr>
            ))}
            {sheet.lines.length === 0 && (
              <tr>
                <td colSpan={10} className={`${TD} py-4 text-center font-sans text-sm text-gray-500`}>
                  {loading ? "Đang tải…" : `Chưa có chuyến DaBunKe nhận tại Băng tải trong tháng ${month}/${year}.`}
                </td>
              </tr>
            )}
            <tr className="font-bold">
              <td colSpan={4} className={`${TD} text-center`}>TỔNG SỐ</td>
              <td className={`${TD} text-right`}>{fmt0(sheet.total.m3)}</td>
              <td className={`${TD} text-right`}>{fmt3(sheet.total.density)}</td>
              <td className={`${TD} text-right`}>{fmt0(sheet.total.ton)}</td>
              <td data-pf="f-outM3" className={`${TD} cursor-pointer text-right ${on("f-outM3")}`} onClick={() => onFocusField("f-outM3")}>{fmt0(outM3)}</td>
              <td data-pf="f-outTon" className={`${TD} cursor-pointer text-right ${on("f-outTon")}`} onClick={() => onFocusField("f-outTon")}>{fmt0(outTon)}</td>
              <td className={`${TD} text-right`}>{fmt0(sheet.total.ton - (outTon ?? 0))}</td>
            </tr>
          </tbody>
        </table>
        )}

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
