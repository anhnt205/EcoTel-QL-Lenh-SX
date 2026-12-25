import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Save } from "lucide-react";
import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { FormHeading } from "@/components/common/PaperHeading";
import api from "@/config/api.config";
import { copyPaper, NT_COUNCIL, NT_SIGN_DEPTS, ntBasis } from "./NtDocPaper";

/**
 * Biên bản nghiệm thu khối lượng thực hiện — các đơn vị CHƯA có số liệu tự động (STTT, CKCĐ): đúng khung mẫu giấy, mọi ô gõ trực tiếp được
 * (2026-12-25, chủ dự án: "đổi hết form cho tôi, cho phép nhập, copy dán nhé"). Bấm Sao chép rồi dán sang Word / Excel.
 */
interface Group { text: string; span: number }
interface Table { heading?: string; groups?: Group[]; head: string[]; rows: { no: string; label: string; bold?: boolean }[] }
interface Template { unit: string; short: string; manager: string; tables: Table[] }

const PCT = ["Tồn đầu kỳ", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Than tiêu thụ", "Xuất chuyển tải", "Nhập chuyển tải", "Than tồn cuối kỳ"];

const R = (rows: (string | number)[][]) => rows.map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b }));
const PLAN_VT = ["M3 đất / tấn than", "Cung độ", "TKM"];
const DONE_VT = ["M3 đất / tấn than", "Thể trọng", "Cung độ", "TKM"];
const CMP_VT = ["Sản lượng", "Tkm"];

export const NT_TEMPLATES: Record<string, Template> = {
  ctkt: {
    unit: "Công trường khai thác", short: "CTKT", manager: "Quản đốc CTKT",
    tables: [{
      groups: [{ text: "Sản lượng nghiệm thu", span: 8 }, { text: "", span: 1 }],
      head: ["Đất sản xuất (m3)", "Đất trôi lấp (m3)", "Đất bx thuê cho Đèo Nai (m3)", "Đất công nghệ (m3)", "Đất xúc tải công nghệ (m3)", "Đá lọc (m3)", "Than sản xuất (tấn)", "Than V/c công nghệ (tấn)", "Ghi chú"],
      rows: R([["", "Tổng", 1], ["I", "Xúc thủy lực", 1], [1, "Máy xúc ………"], [2, "Máy xúc ………"], [3, "Máy xúc ………"], [4, "Máy xúc ………"], [5, "Máy xúc ………"], [6, "Máy xúc ………"], ["II", "Xúc Công nghệ", 1], ["", "Tổng", 1]]),
    }],
  },
  vt: {
    unit: "Phân xưởng vận tải", short: "PXVT", manager: "Quản đốc PXVT",
    tables: [
      {
        heading: "A. Chỉ tiêu sản lượng:",
        groups: [{ text: "Kế hoạch theo QĐ số 8701", span: 3 }, { text: "Thực hiện", span: 4 }, { text: "So sánh (%)", span: 2 }],
        head: [...PLAN_VT, ...DONE_VT, ...CMP_VT],
        rows: R([["", "Tổng cộng", 1], ["I", "Vận chuyển đất đá", 1], [1, "Tổng đất CBSX", 1], ["", "Đất bóc hệ số"], ["", "Trong đó (đất đá lẫn trong than N.khai)"], ["", "V/c đất đá quá cỡ từ Bunke ra bãi thải"], ["", "V/c đất đá đổ bồi trộn bùn (xử lý bùn moong)"], [2, "Tổng đất công nghệ", 1], ["a", "Đất công nghệ"], ["b", "Đất CN PCMB"], ["c", "Đất CN gia cố đường do sụt lún"], [3, "PA xử lý sụt lún"], [4, "Đá NK loại từ nhà sàng"], ["II", "Vận chuyển than + chuyển tải CN", 1], [1, "Than nguyên khai vỉa"], [2, "Than cám các loại (công nghệ, …)"], [3, "Vận chuyển máng ga + tuyến 4"], ["III", "Vận chuyển xít + xúc dọn", 1], [1, "Đá loại từ ĐĐLT"], [2, "Đá loại từ NK v/c công nghệ"]]),
      },
      {
        heading: "B. Khối lượng vận chuyển theo chủng loại thiết bị",
        groups: [{ text: "Kế hoạch theo QĐ số 8701", span: 3 }, { text: "Thực hiện", span: 3 }, { text: "So sánh (%)", span: 2 }],
        head: [...PLAN_VT, ...PLAN_VT, ...CMP_VT],
        rows: R([["", "Tổng cộng KLVC", 1], ["I", "Vận chuyển đất đá", 1], ["", "Loại CAT773E (loại C)"], ["", "CAT 777 (loại B)"], ["", "CAT 777E (loại C)"], ["", "CAT 777D (loại C)"], ["II", "Vận chuyển than + chuyển tải CN", 1], ["", "Loại CAT773E (loại C)"]]),
      },
    ],
  },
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

/** Ô nhập gõ tay. Dán từ Excel: nhiều ô (TAB / xuống dòng) điền lần lượt từ ô đang đứng sang phải và xuống dưới. */
function Cell({ k, value, onChange, onPaste, align = "right" }: { k: string; value: string; onChange: (k: string, v: string) => void; onPaste: (k: string, text: string) => void; align?: "left" | "right" }) {
  return (
    <input
      data-cell={k}
      value={value}
      onChange={(e) => onChange(k, e.target.value)}
      onPaste={(e) => {
        const text = e.clipboardData.getData("text/plain");
        if (!text || !/[\t\n]/.test(text.replace(/\n$/, ""))) return; // một giá trị: dán bình thường
        e.preventDefault();
        onPaste(k, text);
      }}
      className={`w-full bg-transparent outline-none focus:bg-yellow-50 ${align === "right" ? "text-right" : "text-left"}`}
      style={{ font: "inherit" }}
    />
  );
}

interface Grid { get: (k: string, dflt?: string) => string; set: (k: string, v: string) => void; paste: (k: string, text: string) => void }

function ManualTable({ t, ti, g }: { t: Table; ti: number; g: Grid }) {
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
              <td className={TD}><Cell k={`${ti}:${i}:0`} value={g.get(`${ti}:${i}:0`, r.label)} onChange={g.set} onPaste={g.paste} align="left" /></td>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c} className={TD}><Cell k={`${ti}:${i}:${c + 1}`} value={g.get(`${ti}:${i}:${c + 1}`)} onChange={g.set} onPaste={g.paste} /></td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Dữ liệu lưu theo tháng: ô (khóa "bảng:dòng:cột", cột 0 = tên dòng) + tên người ký. */
interface Saved { cells: Record<string, string>; manager: string; signer: string }
const EMPTY: Saved = { cells: {}, manager: "", signer: "" };

export default function NtDocManual({ template }: { template: string }) {
  const t = NT_TEMPLATES[template];
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() === 0 ? 12 : now.getMonth());
  const [year, setYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const [data, setData] = useState<Saved>(EMPTY);
  const [dirty, setDirty] = useState(false);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const key = `nt-${template}`;
  const title = `BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN THÁNG ${String(month).padStart(2, "0")} NĂM ${year}`;

  const doc = useQuery({
    queryKey: ["nt-manual", key, period],
    queryFn: async () => {
      const res = await api.get(`/report-documents/${key}`, { params: { period } });
      return res.data?.data as { savedPeriod: string | null; data: Partial<Saved> | null; updatedAt: string | null; updatedByName: string | null };
    },
  });
  // chỉ nhận bản lưu đúng tháng đang xem (máy chủ trả cả bản của tháng trước để mang sang — số nghiệm thu thì không mang)
  useEffect(() => {
    if (!doc.data) return;
    const d = doc.data.savedPeriod === period ? doc.data.data : null;
    setData({ cells: d?.cells ?? {}, manager: d?.manager ?? "", signer: d?.signer ?? "" });
    setSavedAt(d && doc.data.updatedAt ? `${new Date(doc.data.updatedAt).toLocaleString("vi-VN")}${doc.data.updatedByName ? ` — ${doc.data.updatedByName}` : ""}` : null);
    setDirty(false);
  }, [doc.data, period]);

  const save = useMutation({
    mutationFn: async () => (await api.put(`/report-documents/${key}`, data, { params: { period } })).data?.data,
    onSuccess: () => { setDirty(false); setSavedAt(new Date().toLocaleString("vi-VN")); toast.success("Đã lưu biên bản tháng này."); },
    onError: () => toast.error("Không lưu được (có thể tài khoản chưa có quyền sửa Báo cáo)."),
  });

  const grid: Grid = useMemo(() => {
    const put = (cells: Record<string, string>, k: string, v: string) => ({ ...cells, [k]: v });
    return {
      get: (k, dflt = "") => data.cells[k] ?? dflt,
      set: (k, v) => { setData((d) => ({ ...d, cells: put(d.cells, k, v) })); setDirty(true); },
      paste: (k, text) => {
        const [ti, ri, ci] = k.split(":").map(Number);
        const tb = t.tables[ti];
        const lines = text.replace(/\r/g, "").replace(/\n$/, "").split("\n").map((l) => l.split("\t"));
        setData((d) => {
          let cells = d.cells;
          lines.forEach((line, dr) => line.forEach((v, dc) => {
            const r = ri + dr, c = ci + dc;
            if (r < tb.rows.length && c <= tb.head.length) cells = put(cells, `${ti}:${r}:${c}`, v.trim());
          }));
          return { ...d, cells };
        });
        setDirty(true);
        toast.success(`Đã dán ${lines.length} dòng × ${Math.max(...lines.map((l) => l.length))} cột.`);
      },
    };
  }, [data.cells, t]);

  const copy = async () => {
    if (paperRef.current) await copyPaper(paperRef.current);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Năm <input type="number" className="h-8 w-20 rounded-md border border-slate-300 px-2" value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
        <label className="flex items-center gap-1">Tháng <input type="number" min={1} max={12} className="h-8 w-16 rounded-md border border-slate-300 px-2" value={month} onChange={(e) => setMonth(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} /></label>
        <span className="text-slate-500">Gõ trực tiếp vào ô, hoặc copy vùng số trong Excel rồi bấm ô đầu và Ctrl+V (điền sang phải, xuống dưới). Nhớ bấm Lưu.</span>
        <span className="ml-auto text-xs text-slate-500">{dirty ? "Có thay đổi chưa lưu" : savedAt ? `Đã lưu ${savedAt}` : "Chưa lưu"}</span>
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" /> Lưu</Button>
        <Button size="sm" variant="outline" onClick={() => void copy()}><Copy className="h-4 w-4" /> Sao chép</Button>
        <PrintButton target={paperRef} title={title} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} className="mx-auto min-w-[900px] max-w-[1200px] border bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ fontFamily: "'Times New Roman', serif" }}>
          <FormHeading title={title} />
          <p className="mb-2 font-bold">Đơn vị: {t.unit}</p>
          <p className="font-bold">I. Thành phần hội đồng nghiệm thu Công ty</p>
          <table className="mb-2 w-full border-collapse"><tbody>{NT_COUNCIL.map(([n, r], i) => <tr key={n}><td className="w-[45%] py-0.5">{i + 1}/. {n}</td><td>{r}</td></tr>)}</tbody></table>
          <p className="font-bold">II/ Đại diện đơn vị</p>
          <p className="mb-2 flex gap-1">1/. Ông <input value={data.manager} placeholder="………………………" onChange={(e) => { setData((d) => ({ ...d, manager: e.target.value })); setDirty(true); }} className="w-56 bg-transparent outline-none focus:bg-yellow-50" style={{ font: "inherit" }} /> — {t.manager}</p>
          <p className="mb-3 italic">* {ntBasis(month, year, t.short)}</p>
          {t.tables.map((tb, i) => <ManualTable key={i} t={tb} ti={i} g={grid} />)}
          <div className="mt-6 grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="font-bold">ĐẠI DIỆN ĐƠN VỊ</div>
              <div className="font-bold">QUẢN ĐỐC</div>
              <input value={data.signer} placeholder="Họ tên" onChange={(e) => { setData((d) => ({ ...d, signer: e.target.value })); setDirty(true); }} className="mt-16 w-full bg-transparent text-center font-bold uppercase outline-none focus:bg-yellow-50" style={{ font: "inherit", fontWeight: 700 }} />
            </div>
            <div className="space-y-3 text-left">{NT_SIGN_DEPTS.map((d, i) => <div key={d}>{i + 2}. {d}:………………</div>)}</div>
            <div><div className="font-bold">HỘI ĐỒNG NGHIỆM THU CÔNG TY</div><div className="font-bold">PHÓ GIÁM ĐỐC</div><div className="mt-16 font-bold">NGUYỄN NGỌC DŨNG</div></div>
          </div>
        </div>
      </div>
    </div>
  );
}
