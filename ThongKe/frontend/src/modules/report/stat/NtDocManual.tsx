import { Copy } from "lucide-react";
import { useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { FormHeading } from "@/components/common/PaperHeading";
import { NT_COUNCIL, NT_SIGN_DEPTS, ntBasis } from "./NtDocPaper";

/**
 * Biên bản nghiệm thu khối lượng thực hiện — các đơn vị CHƯA có số liệu tự động (STTT, CKCĐ): đúng khung mẫu giấy, mọi ô gõ trực tiếp được
 * (2026-12-25, chủ dự án: "đổi hết form cho tôi, cho phép nhập, copy dán nhé"). Bấm Sao chép rồi dán sang Word / Excel.
 */
interface Group { text: string; span: number }
interface Table { heading?: string; groups?: Group[]; head: string[]; rows: { no: string; label: string; bold?: boolean }[] }
interface Template { unit: string; short: string; manager: string; tables: Table[] }

const PCT = ["Tồn đầu kỳ", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Than tiêu thụ", "Xuất chuyển tải", "Nhập chuyển tải", "Than tồn cuối kỳ"];

export const NT_TEMPLATES: Record<string, Template> = {
  sttt: {
    unit: "Công trường Sàng tuyển Tiêu thụ", short: "STTT", manager: "Quản đốc CT Sàng tuyển Tiêu thụ",
    tables: [{
      groups: [{ text: "", span: 1 }, { text: "Than sạch sản xuất từ NK", span: 4 }, { text: "Than khai thác lại", span: 4 }, { text: "", span: 1 }, { text: "Nhập xuất chuyển tải", span: 2 }, { text: "", span: 1 }],
      head: PCT,
      rows: [
        ["A", "Sản phẩm than", 1], ["1", "Than sạch", 1], ["1.1", "Than cám", 1], ["", "Cám 4A"], ["", "Cám 7B"], ["", "Cám 7C"], ["", "Cám 8A"], ["1.2", "Than cục", 1], ["", "Cục xô 1b"], ["2", "Than nguyên khai", 1],
        ["B", "Sản phẩm khác", 1], ["1", "Máy xúc phục vụ (giờ)"], ["1.1", "Máy xúc Dosan + Hyundai"], ["1.2", "Máy xúc Volvo + Kawasaki"], ["2", "Đất công nghệ (m3)"],
        ["3", "Đá NK loại từ nhà sàng (tấn/m3)"], ["", "- Trong đó (xúc máy - tấn)"], ["4", "Đá loại từ NK v/c công nghệ (tấn/m3)"], ["", "- Trong đó (xúc máy - tấn)"],
        ["5", "Đá loại từ ĐĐLT (tấn/m3)"], ["", "- Trong đó (xúc máy - tấn)"], ["6", "Đất đá lẫn than xúc dọn"], ["", "- Trong đó (xúc máy - tấn)"],
        ["7", "Xúc than công nghệ (tấn)"], ["8", "Nguyên khai vào sàng (tấn)"], ["9", "Than qua máng ga"], ["10", "Than qua băng tải TKC"],
      ].map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b })),
    }],
  },
  ckcd: {
    unit: "Cơ Khí Cầu Đường", short: "CKCĐ", manager: "Quản đốc CT CKCĐ",
    tables: [
      {
        heading: "1. Giờ hoạt động xe gạt và máy xúc",
        head: ["Gạt bãi thải (h)", "Gạt cơi cạp đầu đường, mở đường (h)", "Gạt nền khoan, xúc STTT, phục vụ khác (h)", "Gạt duy tu, sửa chữa đường, PCMB (h)", "Xúc phục vụ, làm bờ an toàn, mương rãnh (h)", "Di chuyển, pv (h)", "Tổng giờ"],
        rows: [["I", "Tổng giờ gạt", 1], ["1", "D155 A-6"], ["2", "D8R"], ["3", "D8T"], ["4", "CAT 14M"], ["II", "Tổng giờ xúc", 1], ["5", "Máy xúc H6"], ["6", "Máy xúc C3"], ["7", "Máy xúc V1"], ["III", "Máy phát", 1], ["", "Tổng cộng (I+II+III)", 1]].map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b })),
      },
      {
        heading: "2. Các chỉ tiêu thực hiện",
        groups: [{ text: "", span: 1 }, { text: "Sản lượng", span: 3 }, { text: "", span: 1 }],
        head: ["ĐVT", "Ngày thường", "Ngày lễ", "Tổng cộng", "Ghi chú"],
        rows: [["1", "Đất đá", 1], ["1.1", "Đất sản xuất", 1], ["", "- Công ty bốc xúc"], ["", "- Thuê ngoài bốc xúc"], ["", "Trong đó khối lượng đất đá đổ bunke băng tải"], ["1.2", "Đất PA xử lý trụ sạt"], ["1.3", "Đất công nghệ"], ["2", "Than sản xuất", 1]].map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b })),
      },
      {
        groups: [{ text: "Sản lượng nghiệm thu", span: 7 }],
        head: ["Đất sản xuất (m3)", "PA Bùn moong (m3)", "Đất P.A (m3)", "Đất công nghệ PCMB (m3)", "Đá NK loại từ nhà sàng (tấn/m3)", "Đá loại từ ĐĐLT (tấn/m3)", "V/c công nghệ (tấn/m3)"],
        rows: [["", "Tổng", 1], ["1", "Máy xúc V1"], ["2", "Máy xúc H6"]].map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b })),
      },
    ] as Table[],
  },
};
const TD = "border border-black px-1.5 py-1 min-w-[56px]";

/** Tiêu đề 2 tầng: cột thuộc nhóm không tên thì gộp dọc 2 dòng, nhóm có tên thì tên nhóm ở dòng trên, từng cột ở dòng dưới. */
function groupCells(t: Table) {
  const top: ReactNode[] = [];
  const sub: ReactNode[] = [];
  let i = 0;
  for (const g of t.groups!) {
    if (g.text) {
      top.push(<th key={`g${i}`} colSpan={g.span} className={`${TD} bg-[#dbe5f1]`}>{g.text}</th>);
      for (let k = 0; k < g.span; k++) sub.push(<th key={`s${i + k}`} className={`${TD} bg-[#dbe5f1] text-[10.5pt]`}>{t.head[i + k]}</th>);
    } else for (let k = 0; k < g.span; k++) top.push(<th key={`g${i + k}`} rowSpan={2} className={`${TD} bg-[#dbe5f1] text-[10.5pt]`}>{t.head[i + k]}</th>);
    i += g.span;
  }
  return { top, sub };
}

function ManualTable({ t }: { t: Table }) {
  const cols = t.head.length;
  return (
    <div className="mb-4">
      {t.heading && <p className="mb-1 font-bold">{t.heading}</p>}
      <table className="w-full border-collapse text-[11pt]">
        <thead>
          <tr>
            <th rowSpan={t.groups ? 2 : 1} className={`${TD} w-10 bg-[#dbe5f1]`}>TT</th>
            <th rowSpan={t.groups ? 2 : 1} className={`${TD} min-w-[150px] bg-[#dbe5f1]`}>Chỉ tiêu</th>
            {t.groups ? groupCells(t).top : t.head.map((h, i) => <th key={i} className={`${TD} bg-[#dbe5f1] text-[10.5pt]`}>{h}</th>)}
          </tr>
          {t.groups ? <tr>{groupCells(t).sub}</tr> : null}
        </thead>
        <tbody>
          {t.rows.map((r, i) => (
            <tr key={i} className={r.bold ? "font-bold" : ""}>
              <td className={`${TD} text-center`}>{r.no}</td>
              <td className={TD}>{r.label}</td>
              {Array.from({ length: cols }, (_, c) => <td key={c} className={`${TD} text-right`} />)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export default function NtDocManual({ template }: { template: string }) {
  const t = NT_TEMPLATES[template];
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() === 0 ? 12 : now.getMonth());
  const [year, setYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const paperRef = useRef<HTMLDivElement>(null);
  const title = `BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN THÁNG ${String(month).padStart(2, "0")} NĂM ${year}`;
  const copy = async () => {
    const el = paperRef.current;
    if (!el) return;
    try {
      await navigator.clipboard.write([new ClipboardItem({ "text/html": new Blob([el.outerHTML], { type: "text/html" }), "text/plain": new Blob([el.innerText], { type: "text/plain" })})]);
      toast.success("Đã sao chép biên bản — dán (Ctrl+V) vào Word hoặc Excel.");
    } catch { toast.error("Trình duyệt không cho sao chép. Hãy bôi đen tờ biên bản rồi nhấn Ctrl+C."); }
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Năm <input type="number" className="h-8 w-20 rounded-md border border-slate-300 px-2" value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
        <label className="flex items-center gap-1">Tháng <input type="number" min={1} max={12} className="h-8 w-16 rounded-md border border-slate-300 px-2" value={month} onChange={(e) => setMonth(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} /></label>
        <span className="text-slate-500">Bấm vào ô để nhập trực tiếp (chưa có số liệu tự động cho đơn vị này).</span>
        <Button size="sm" variant="outline" className="ml-auto" onClick={() => void copy()}><Copy className="h-4 w-4" /> Sao chép</Button>
        <PrintButton target={paperRef} title={title} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} contentEditable suppressContentEditableWarning spellCheck={false} className="mx-auto min-w-[900px] max-w-[1200px] border bg-white px-8 py-8 text-[12pt] text-black shadow-md outline-none" style={{ fontFamily: "'Times New Roman', serif" }}>
          <FormHeading title={title} />
          <p className="mb-2 font-bold">Đơn vị: {t.unit}</p>
          <p className="font-bold">I. Thành phần hội đồng nghiệm thu Công ty</p>
          <table className="mb-2 w-full border-collapse"><tbody>{NT_COUNCIL.map(([n, r], i) => <tr key={n}><td className="w-[45%] py-0.5">{i + 1}/. {n}</td><td>{r}</td></tr>)}</tbody></table>
          <p className="font-bold">II/ Đại diện đơn vị</p>
          <p className="mb-2">1/. Ông ………………………… — {t.manager}</p>
          <p className="mb-3 italic">* {ntBasis(month, year, t.short)}</p>
          {t.tables.map((tb, i) => <ManualTable key={i} t={tb} />)}
          <div className="mt-6 grid grid-cols-3 gap-4 text-center">
            <div><div className="font-bold">ĐẠI DIỆN ĐƠN VỊ</div><div className="font-bold">QUẢN ĐỐC</div></div>
            <div className="space-y-3 text-left">{NT_SIGN_DEPTS.map((d, i) => <div key={d}>{i + 2}. {d}:………………</div>)}</div>
            <div><div className="font-bold">HỘI ĐỒNG NGHIỆM THU CÔNG TY</div><div className="font-bold">PHÓ GIÁM ĐỐC</div><div className="mt-16 font-bold">NGUYỄN NGỌC DŨNG</div></div>
          </div>
        </div>
      </div>
    </div>
  );
}
