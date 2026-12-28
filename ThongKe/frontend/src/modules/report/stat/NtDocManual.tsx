import { useMutation, useQuery } from "@tanstack/react-query";
import { Copy, Eye, EyeOff, Plus, Save, Trash2 } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { FormHeading } from "@/components/common/PaperHeading";
import api from "@/config/api.config";
import { parseClipboardGrid } from "@/modules/deptentry/sheetLogic";
import { conveyorService } from "../conveyor/conveyorService";
import { KT_SPECS } from "./ktForms";
import { unitChoices } from "./ntUnits";
import { CHITIEU_TABLES } from "./ntChiTieuTemplate";
import { copyPaper, NT_COUNCIL, NT_SIGN_DEPTS, ntBasis } from "./NtDocPaper";

/**
 * Biên bản nghiệm thu khối lượng thực hiện — các đơn vị CHƯA có số liệu tự động (STTT, CKCĐ): đúng khung mẫu giấy, mọi ô gõ trực tiếp được
 * (2026-12-25, chủ dự án: "đổi hết form cho tôi, cho phép nhập, copy dán nhé"). Bấm Sao chép rồi dán sang Word / Excel.
 */
interface Group { text: string; span: number }
/** Ô tiêu đề nhiều tầng: chữ, số cột và số dòng gộp (như ô gộp của Excel). */
interface HdrCell { text: string; colSpan: number; rowSpan: number }
interface Table { heading?: string; groups?: Group[]; head: string[]; /** tiêu đề nhiều tầng nhập từ Excel / do người dùng sửa; không có thì dựng từ groups + head */ hdr?: HdrCell[][]; rows: { no: string; label: string; bold?: boolean }[] }

/** Dựng ô tiêu đề từ groups + head (mẫu có sẵn): nhóm có tên → tên nhóm ở trên, từng cột ở dưới; không tên → cột gộp 2 dòng. */
function buildHdr(t: Table): HdrCell[][] {
  if (!t.groups) return [t.head.map((text) => ({ text, colSpan: 1, rowSpan: 1 }))];
  const top: HdrCell[] = [];
  const sub: HdrCell[] = [];
  let i = 0;
  for (const g of t.groups) {
    if (g.text) {
      top.push({ text: g.text, colSpan: g.span, rowSpan: 1 });
      for (let k = 0; k < g.span; k++) sub.push({ text: t.head[i + k], colSpan: 1, rowSpan: 1 });
    } else for (let k = 0; k < g.span; k++) top.push({ text: t.head[i + k], colSpan: 1, rowSpan: 2 });
    i += g.span;
  }
  return [top, sub];
}

/** Cột cuối (0-based) mà mỗi ô tiêu đề phủ tới — để kéo mép phải đổi độ rộng đúng cột. */
function hdrEnds(hdr: HdrCell[][]): number[][] {
  const taken = new Set<string>();
  return hdr.map((row, ri) => {
    let c = 0;
    return row.map((cell) => {
      while (taken.has(`${ri}:${c}`)) c++;
      for (let dr = 0; dr < cell.rowSpan; dr++) for (let dc = 0; dc < cell.colSpan; dc++) taken.add(`${ri + dr}:${c + dc}`);
      const end = c + cell.colSpan - 1;
      c += cell.colSpan;
      return end;
    });
  });
}
interface Template { /** "summary" = bảng tổng hợp toàn Công ty (không hội đồng, không người ký đơn vị; chân trang là hàng người ký) */ paper?: "summary"; labelHead?: string; foot?: [string, string][]; /** biểu chọn đơn vị: lấy danh sách đơn vị từ biểu số liệu này (không có = một đơn vị duy nhất) */ unitSpec?: string; fallbackUnits?: string[]; /** true = ô Đơn vị CHỈ gồm `fallbackUnits` (không thêm đơn vị khác có số liệu trong tháng) — tab CTKT chỉ CTKT1/2/3 (STTT, CKCĐ đã có tab riêng), tab PXVT bỏ 2, 3, 7 (2026-12-27) */ strictUnits?: boolean; unit: string; short: string; manager: string; /** tên quản đốc ghi sẵn theo mẫu giấy (sửa được) */ managerName?: string; council?: [string, string][]; depts?: string[]; note?: string; tables: Table[] }

const PCT = ["Tồn đầu kỳ", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Tự làm", "C.ty 25-10 (+90)", "Sàng Ngọc Long (+126)", "Tổng", "Than tiêu thụ", "Xuất chuyển tải", "Nhập chuyển tải", "Than tồn cuối kỳ"];

const R = (rows: (string | number)[][]) => rows.map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b }));
const PLAN_VT = ["M3 đất / tấn than", "Cung độ", "TKM"];
const DONE_VT = ["M3 đất / tấn than", "Thể trọng", "Cung độ", "TKM"];
const CMP_VT = ["Sản lượng", "Tkm"];

export const NT_TEMPLATES: Record<string, Template> = {
  chitieu: {
    paper: "summary", labelHead: "NỘI DUNG", unit: "", short: "", manager: "",
    foot: [["LẬP BIỂU", "Nguyễn Thị Thanh Bình"], ["P KẾ TOÁN", "Đặng Thanh Hải"], ["P TCLĐ", "Trần Đức Hạnh"], ["P KH&QTCP", "Lê Tiến Nam"], ["P KCS", "Nguyễn Hồng Quang"], ["P KTKT", "Bùi Sỹ Tiến"], ["P TĐ-ĐC", "Tô Văn Muôn"], ["P GIÁM ĐỐC", "Nguyễn Ngọc Dũng"]],
    tables: CHITIEU_TABLES as Table[],
  },
  ctkt: {
    unitSpec: "KT-B1", fallbackUnits: ["CTKT1", "CTKT2", "CTKT3"], strictUnits: true,
    unit: "Công trường khai thác", short: "CTKT", manager: "Quản đốc CTKT",
    tables: [{
      groups: [{ text: "Kế hoạch theo QĐ số 8701", span: 2 }, { text: "Sản lượng nghiệm thu", span: 10 }, { text: "", span: 1 }],
      head: ["Đất bốc xúc (m3)", "Than sản xuất (tấn)", "Đất sản xuất (m3)", "Trong đó KL xử lý bùn moong nằm trong đất SX", "Tổng đất công nghệ xúc xe (m3)", "Đất CN gia cố đường do sụt lún (m3)", "Đất công nghệ (m3)", "Đất P.A xử lý sụt lún (m3)", "Đá NK loại từ nhà sàng (m3)", "Đá loại từ ĐĐLT (m3)", "Than sản xuất (tấn)", "V/chuyển công nghệ (tấn)", "Ghi chú"],
      rows: R([["", "Tổng", 1], [1, "Máy xúc ………"], [2, "Máy xúc ………"], [3, "Máy xúc ………"], [4, "Máy xúc ………"], [5, "Máy xúc ………"], [6, "Máy xúc ………"], [7, "Máy xúc ………"], [8, "Máy xúc ………"]]),
    }],
  },
  vt: {
    unitSpec: "KT-B3A", fallbackUnits: ["PXVT1", "PXVT4", "PXVT5", "PXVT6", "PXVT9"], strictUnits: true, // bỏ PXVT2, 3, 7 (2026-12-27), PXVT8 (2026-12-28)
    unit: "Phân xưởng vận tải", short: "PXVT", manager: "Quản đốc PXVT", managerName: "Hà Tất Thắng",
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
    unit: "Công trường Sàng tuyển Tiêu thụ", short: "STTT", manager: "Quản đốc CT Sàng tuyển Tiêu thụ", managerName: "Ngô Đình Đức",
    council: [["Ông Nguyễn Ngọc Dũng", "PGĐ công ty"], ["Ông Bùi Sỹ Tiến", "T.Phòng KTKT"], ["Ông Tô Văn Muôn", "T.Phòng TĐ ĐC"], ["Ông Nguyễn Hồng Quang", "T.Phòng KCS"], ["Ông Lê Tiến Nam", "T.Phòng KH"], ["Ông Phạm Đăng Linh", "P.P KT"], ["Ông Trần Mạnh Tùng", "P.PTĐ - Phụ trách Địa chất"]],
    depts: ["Phòng KTKT", "Phòng TĐ", "Phòng KCS", "Phòng KH", "Phòng KT", "Phòng TĐ - Phụ trách địa chất"],
    note: "Ghi chú: ",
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
    unit: "Cơ Khí Cầu Đường", short: "CKCĐ", manager: "Quản đốc CT CKCĐ", managerName: "Lưu Quốc Thọ",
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
        head: ["Đất sản xuất (m3)", "PA Bùn moong (m3)", "Đất P.A (m3)", "Đất CN gia cố đường do sụt lún (m3)", "Đá NK loại từ nhà sàng (tấn/m3)", "Đá loại từ ĐĐLT (tấn/m3)", "V/c công nghệ (tấn/m3)"],
        rows: [["", "Tổng", 1], ["1", "Máy xúc V1"], ["2", "Máy xúc H6"]].map(([no, label, b]) => ({ no: String(no), label: String(label), bold: !!b })),
      },
    ] as Table[],
  },
};
const TD = "border border-black px-1.5 py-1 min-w-[56px]";

/** Ô nhập gõ tay. Dán từ Excel (như Thẻ kho): nhiều ô điền lần lượt từ ô đang đứng sang phải và xuống dưới; Enter / mũi tên lên xuống đổi dòng. */
function Cell({ k, value, onChange, onPaste, align = "right" }: { k: string; value: string; onChange: (k: string, v: string) => void; onPaste: (k: string, grid: string[][]) => void; align?: "left" | "right" }) {
  return (
    <input
      data-cell={k}
      data-col={k.split(":")[2]}
      value={value}
      onChange={(e) => onChange(k, e.target.value)}
      onKeyDown={(e) => {
        const go = (d: number) => {
          const same = Array.from(e.currentTarget.closest("table")?.querySelectorAll<HTMLInputElement>(`input[data-col="${k.split(":")[2]}"]`) ?? []);
          same[same.indexOf(e.currentTarget) + d]?.focus();
        };
        if (e.key === "Enter" || e.key === "ArrowDown") { e.preventDefault(); go(1); }
        else if (e.key === "ArrowUp") { e.preventDefault(); go(-1); }
      }}
      onPaste={(e) => {
        const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
        if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
        e.preventDefault();
        onPaste(k, grid);
      }}
      className={`w-full bg-transparent outline-none focus:bg-yellow-50 ${align === "right" ? "text-right" : "text-left"}`}
      style={{ font: "inherit" }}
    />
  );
}

interface Grid {
  get: (k: string, dflt?: string) => string;
  set: (k: string, v: string) => void;
  paste: (k: string, grid: string[][]) => void;
  /** độ rộng cột / chiều cao dòng người dùng kéo (px) */
  w: (k: string) => number | undefined;
  setW: (k: string, v: number) => void;
  h: (k: string) => number | undefined;
  setH: (k: string, v: number) => void;
  /** mã các dòng đang hiện của bảng, theo thứ tự */
  rowsOf: (ti: number) => number[];
  isHidden: (ti: number, id: number) => boolean;
  addRow: (ti: number, afterId: number | null) => void;
  toggleHide: (ti: number, id: number) => void;
  /** xóa hẳn dòng (kể cả dòng mẫu / dòng nhập từ Excel) */
  delRow: (ti: number, id: number) => void;
  setHdr: (ti: number, r: number, c: number, text: string) => void;
}

const W_TT = 44, W_LABEL = 230, W_DATA = 100, H_MIN = 24;

/** Kéo chuột: `start` = cỡ lúc bấm, `onSize` nhận cỡ mới theo độ dời chuột. */
function drag(e: React.MouseEvent, axis: "x" | "y", start: number, onSize: (v: number) => void) {
  e.preventDefault();
  e.stopPropagation();
  const p0 = axis === "x" ? e.clientX : e.clientY;
  const move = (ev: MouseEvent) => onSize(Math.max(axis === "x" ? 36 : H_MIN, Math.round(start + (axis === "x" ? ev.clientX : ev.clientY) - p0)));
  const up = () => { window.removeEventListener("mousemove", move); window.removeEventListener("mouseup", up); };
  window.addEventListener("mousemove", move);
  window.addEventListener("mouseup", up);
}

function ManualTable({ t, ti, g, showHidden, labelHead = "Chỉ tiêu" }: { t: Table; ti: number; g: Grid; showHidden: boolean; labelHead?: string }) {
  const cols = t.head.length;
  const hdr = t.hdr ?? buildHdr(t);
  const ends = hdrEnds(hdr);
  const nh = hdr.length;
  const wT = g.w(`${ti}:T`) ?? W_TT, wL = g.w(`${ti}:L`) ?? W_LABEL;
  const wD = (c: number) => g.w(`${ti}:${c}`) ?? W_DATA;
  const total = wT + wL + Array.from({ length: cols }, (_, c) => wD(c + 1)).reduce((a, b) => a + b, 0);
  const grip = (ck: string, now: number) => (
    <span data-no-print title="Kéo để đổi độ rộng cột" onMouseDown={(e) => drag(e, "x", (e.currentTarget.parentElement as HTMLElement).offsetWidth || now, (v) => g.setW(ck, v))} className="absolute right-0 top-0 h-full w-1.5 cursor-col-resize hover:bg-blue-400" />
  );
  return (
    <div className="mb-4">
      {t.heading && <p className="mb-1 font-bold">{t.heading}</p>}
      <table data-grid-paste="off" className="border-collapse text-[11pt]" style={{ width: total, tableLayout: "fixed" }}>
        <colgroup>
          <col style={{ width: wT }} />
          <col style={{ width: wL }} />
          {Array.from({ length: cols }, (_, c) => <col key={c} style={{ width: wD(c + 1) }} />)}
        </colgroup>
        <thead>
          {hdr.map((row, ri) => (
            <tr key={ri}>
              {ri === 0 && <th rowSpan={nh} className={`${TD} relative bg-[#dbe5f1]`}>TT{grip(`${ti}:T`, wT)}</th>}
              {ri === 0 && <th rowSpan={nh} className={`${TD} relative bg-[#dbe5f1]`}>{labelHead}{grip(`${ti}:L`, wL)}</th>}
              {row.map((cell, ci) => (
                <th key={ci} colSpan={cell.colSpan} rowSpan={cell.rowSpan} className={`${TD} relative bg-[#dbe5f1] text-[10.5pt]`}>
                  <span
                    contentEditable
                    suppressContentEditableWarning
                    spellCheck={false}
                    title="Bấm để sửa chữ tiêu đề"
                    className="block outline-none focus:bg-yellow-50"
                    onBlur={(e) => { const v = e.currentTarget.innerText.trim(); if (v !== cell.text) g.setHdr(ti, ri, ci, v); }}
                  >{cell.text}</span>
                  {grip(`${ti}:${ends[ri][ci] + 1}`, wD(ends[ri][ci] + 1))}
                </th>
              ))}
              {ri === 0 && <th data-no-print rowSpan={nh} className="w-14 border-0" />}
            </tr>
          ))}
        </thead>
        <tbody>
          {g.rowsOf(ti).map((i) => {
            const hid = g.isHidden(ti, i);
            if (hid && !showHidden) return null;
            const r = t.rows[i] ?? { no: "", label: "", bold: false };
            return (
            <tr key={i} data-no-print={hid ? "" : undefined} className={`${r.bold ? "font-bold" : ""} ${hid ? "opacity-40" : ""}`} style={{ height: g.h(`${ti}:${i}`) }}>
              <td className={`${TD} text-center`}>{r.no}</td>
              <td className={`${TD} relative`}>
                <Cell k={`${ti}:${i}:0`} value={g.get(`${ti}:${i}:0`, r.label)} onChange={g.set} onPaste={g.paste} align="left" />
                <span data-no-print title="Kéo để đổi chiều cao dòng" onMouseDown={(e) => drag(e, "y", (e.currentTarget.closest("tr") as HTMLElement).offsetHeight, (v) => g.setH(`${ti}:${i}`, v))} className="absolute bottom-0 left-0 h-1.5 w-full cursor-row-resize hover:bg-blue-400" />
              </td>
              {Array.from({ length: cols }, (_, c) => (
                <td key={c} className={TD}><Cell k={`${ti}:${i}:${c + 1}`} value={g.get(`${ti}:${i}:${c + 1}`)} onChange={g.set} onPaste={g.paste} /></td>
              ))}
              <td data-no-print className="border-0 pl-1 align-middle">
                <span className="flex gap-0.5">
                  <button type="button" title="Thêm dòng ngay dưới dòng này" onClick={() => g.addRow(ti, i)} className="rounded p-0.5 text-slate-500 hover:bg-slate-200"><Plus className="h-3.5 w-3.5" /></button>
                  <button type="button" title="Xóa dòng này" onClick={() => g.delRow(ti, i)} className="rounded p-0.5 text-red-500 hover:bg-red-50"><Trash2 className="h-3.5 w-3.5" /></button>
                  <button type="button" title={hid ? "Hiện lại dòng này" : "Ẩn dòng này"} onClick={() => g.toggleHide(ti, i)} className="rounded p-0.5 text-slate-500 hover:bg-slate-200">{hid ? <Eye className="h-3.5 w-3.5" /> : <EyeOff className="h-3.5 w-3.5" />}</button>
                </span>
              </td>
            </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

/** Ô chữ sửa được ngay trên tờ (tên hội đồng, chức danh, tên người ký…). */
function Txt({ value, onChange, className = "", placeholder }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string }) {
  return <input value={value} placeholder={placeholder} onChange={(e) => onChange(e.target.value)} className={`bg-transparent outline-none focus:bg-yellow-50 ${className}`} style={{ font: "inherit", fontWeight: "inherit" }} />;
}

/** Dữ liệu lưu theo tháng: ô (khóa "bảng:dòng:cột", cột 0 = tên dòng) + tên người ký. */
interface Saved { /** hàng người ký chân trang (chức danh, họ tên) */ foot?: [string, string][]; /** bảng riêng của đơn vị (tiêu đề, dòng) — nhập từ Excel hoặc sau khi sửa tiêu đề; không có thì dùng bảng mẫu */ tables?: Table[]; council?: [string, string][]; depts?: string[]; managerRole?: string; unitTitle?: string; basisShort?: string; rightSigner?: string; cells: Record<string, string>; manager: string; signer: string; note: string; colW: Record<string, number>; rowH: Record<string, number>; /** mã dòng đang ẩn của từng bảng (kiểu Hide/Unhide của Excel) */ hidden: Record<string, number[]>; /** thứ tự dòng từng bảng (mã dòng; mã >= số dòng mẫu = dòng thêm) */ order: Record<string, number[]> }
const EMPTY: Saved = { cells: {}, manager: "", signer: "", note: "", colW: {}, rowH: {}, hidden: {}, order: {} };

/** Mã các dòng đang hiện của bảng `ti`: đã sắp / thêm / xóa thì theo bản lưu, chưa thì đúng dòng mẫu. */
function orderOf(d: Saved, ti: number, n: number): number[] {
  return d.order[ti] ?? Array.from({ length: n }, (_, i) => i);
}
/** Dòng đang hiện (không ẩn) theo thứ tự. */
const visibleOf = (d: Saved, ti: number, n: number) => orderOf(d, ti, n).filter((id) => !(d.hidden[ti] ?? []).includes(id));
const nextId = (order: number[], templateRows: number) => Math.max(templateRows - 1, ...order) + 1;

export default function NtDocManual({ template }: { template: string }) {
  const t = NT_TEMPLATES[template];
  const now = new Date();
  const [month, setMonth] = useState(now.getMonth() === 0 ? 12 : now.getMonth());
  const [year, setYear] = useState(now.getMonth() === 0 ? now.getFullYear() - 1 : now.getFullYear());
  const [store, setStore] = useState<Record<string, Saved>>({});
  const [unit, setUnit] = useState("");
  const base = useMemo<Saved>(() => ({ ...EMPTY, manager: t.managerName ?? "", signer: t.managerName ?? "", note: t.note ?? "" }), [t]);
  const data = store[unit] ?? base;
  const tt = useMemo(() => ({ ...t, tables: data.tables ?? t.tables }), [t, data.tables]);
  const setData = useCallback((f: Saved | ((d: Saved) => Saved)) => setStore((s) => { const cur = s[unit] ?? base; return { ...s, [unit]: typeof f === "function" ? f(cur) : f }; }), [unit, base]);
  const [dirty, setDirty] = useState(false);
  const setInfo = useCallback((p: Partial<Saved>) => { setData((d) => ({ ...d, ...p })); setDirty(true); }, [setData]);
  const [showHidden, setShowHidden] = useState(false);
  const hiddenCount = Object.values(data.hidden).reduce((s, l) => s + l.length, 0);
  const [savedAt, setSavedAt] = useState<string | null>(null);
  const paperRef = useRef<HTMLDivElement>(null);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const key = `nt-${template}`;
  const summary = t.paper === "summary";
  const title = summary ? "BÁO CÁO CÁC CHỈ TIÊU KHỐI LƯỢNG THỰC HIỆN" : `BIÊN BẢN NGHIỆM THU KHỐI LƯỢNG THỰC HIỆN THÁNG ${String(month).padStart(2, "0")} NĂM ${year}`;

  // danh sách đơn vị của tab (CTKT, PXVT): đơn vị có số liệu trong tháng; chưa có thì dùng danh sách mặc định
  const uSpec = t.unitSpec ? KT_SPECS[t.unitSpec] : undefined;
  const unitQ = useQuery({
    queryKey: ["nt-manual-units", template, year, month],
    enabled: !!uSpec,
    queryFn: () => conveyorService.dynamicValues(year, month, uSpec!.unitDim, uSpec!.fixedFilters ?? {}),
    staleTime: 60_000,
  });
  const unitOptions = useMemo(() => {
    if (!uSpec) return [] as string[];
    return unitChoices(t.fallbackUnits, unitQ.data ?? [], t.strictUnits);
  }, [uSpec, unitQ.data, t]);
  useEffect(() => {
    if (uSpec && !unitOptions.includes(unit)) setUnit(unitOptions[0] ?? "");
  }, [uSpec, unitOptions, unit]);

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
    const fill = (x: Partial<Saved> | undefined): Saved => ({ foot: x?.foot, tables: x?.tables, council: x?.council, depts: x?.depts, managerRole: x?.managerRole, unitTitle: x?.unitTitle, basisShort: x?.basisShort, rightSigner: x?.rightSigner, cells: x?.cells ?? {}, manager: x?.manager ?? base.manager, signer: x?.signer ?? base.signer, note: x?.note ?? base.note, colW: x?.colW ?? {}, rowH: x?.rowH ?? {}, order: x?.order ?? {}, hidden: x?.hidden ?? {} });
    const raw = d as unknown as { units?: Record<string, Partial<Saved>> } | null;
    setStore(raw?.units ? Object.fromEntries(Object.entries(raw.units).map(([u, x]) => [u, fill(x)])) : d ? { "": fill(d) } : {});
    setSavedAt(d && doc.data.updatedAt ? `${new Date(doc.data.updatedAt).toLocaleString("vi-VN")}${doc.data.updatedByName ? ` — ${doc.data.updatedByName}` : ""}` : null);
    setDirty(false);
  }, [doc.data, period, base]);

  const save = useMutation({
    mutationFn: async () => (await api.put(`/report-documents/${key}`, { units: { ...store, [unit]: data } }, { params: { period } })).data?.data,
    onSuccess: () => { setDirty(false); setSavedAt(new Date().toLocaleString("vi-VN")); toast.success("Đã lưu biên bản tháng này."); },
    onError: () => toast.error("Không lưu được (có thể tài khoản chưa có quyền sửa Báo cáo)."),
  });

  const grid: Grid = useMemo(() => {
    const put = (cells: Record<string, string>, k: string, v: string) => ({ ...cells, [k]: v });
    return {
      get: (k, dflt = "") => data.cells[k] ?? dflt,
      w: (k) => data.colW[k],
      setW: (k, v) => { setData((d) => ({ ...d, colW: { ...d.colW, [k]: v } })); setDirty(true); },
      h: (k) => data.rowH[k],
      setH: (k, v) => { setData((d) => ({ ...d, rowH: { ...d.rowH, [k]: v } })); setDirty(true); },
      set: (k, v) => { setData((d) => ({ ...d, cells: put(d.cells, k, v) })); setDirty(true); },
      rowsOf: (ti) => orderOf(data, ti, tt.tables[ti].rows.length),
      isHidden: (ti, id) => (data.hidden[ti] ?? []).includes(id),
      addRow: (ti, afterId) => {
        setData((d) => {
          const order = [...orderOf(d, ti, tt.tables[ti].rows.length)];
          const at = afterId === null ? order.length : order.indexOf(afterId) + 1;
          order.splice(at, 0, nextId(order, tt.tables[ti].rows.length));
          return { ...d, order: { ...d.order, [ti]: order } };
        });
        setDirty(true);
      },
      delRow: (ti, id) => {
        setData((d) => {
          const n = tt.tables[ti].rows.length;
          const cells = Object.fromEntries(Object.entries(d.cells).filter(([ck]) => !ck.startsWith(`${ti}:${id}:`)));
          return { ...d, cells, order: { ...d.order, [ti]: orderOf(d, ti, n).filter((x) => x !== id) }, hidden: { ...d.hidden, [ti]: (d.hidden[ti] ?? []).filter((x) => x !== id) } };
        });
        setDirty(true);
      },
      setHdr: (ti, r, c, text) => {
        setData((d) => {
          const tables = (d.tables ?? t.tables).map((x) => ({ ...x }));
          const hdr = (tables[ti].hdr ?? buildHdr(tables[ti])).map((row) => row.map((x) => ({ ...x })));
          hdr[r][c].text = text;
          tables[ti] = { ...tables[ti], hdr };
          return { ...d, tables };
        });
        setDirty(true);
      },
      toggleHide: (ti, id) => {
        setData((d) => {
          const cur = d.hidden[ti] ?? [];
          return { ...d, hidden: { ...d.hidden, [ti]: cur.includes(id) ? cur.filter((x) => x !== id) : [...cur, id] } };
        });
        setDirty(true);
      },
      paste: (k, lines) => {
        const [ti, id, ci] = k.split(":").map(Number);
        const tb = tt.tables[ti];
        setData((d) => {
          let cells = d.cells;
          const all = [...orderOf(d, ti, tb.rows.length)];
          const order = visibleOf(d, ti, tb.rows.length); // chỉ dán vào các dòng đang hiện
          const pos0 = Math.max(0, order.indexOf(id));
          lines.forEach((line, dr) => {
            // dán nhiều dòng hơn bảng: tự thêm dòng mới ở cuối
            while (pos0 + dr >= order.length) { const nid = nextId(all, tb.rows.length); all.push(nid); order.push(nid); }
            line.forEach((v, dc) => {
              const c = ci + dc;
              if (c <= tb.head.length) cells = put(cells, `${ti}:${order[pos0 + dr]}:${c}`, v.trim());
            });
          });
          return { ...d, cells, order: { ...d.order, [ti]: all } };
        });
        setDirty(true);
        toast.success(`Đã dán ${lines.length} dòng × ${Math.max(...lines.map((l) => l.length))} cột.`);
      },
    };
  }, [data, tt, t, setData]);

  const copy = async () => {
    if (paperRef.current) await copyPaper(paperRef.current);
  };
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm">
        <label className="flex items-center gap-1">Năm <input type="number" className="h-8 w-20 rounded-md border border-slate-300 px-2" value={year} onChange={(e) => setYear(Number(e.target.value))} /></label>
        {uSpec && (
          <label className="flex items-center gap-1">Đơn vị
            <select className="h-8 rounded-md border border-slate-300 bg-white px-2" value={unit} onChange={(e) => setUnit(e.target.value)}>
              {unitOptions.map((u) => <option key={u} value={u}>{u}</option>)}
            </select>
          </label>
        )}
        <label className="flex items-center gap-1">Tháng <input type="number" min={1} max={12} className="h-8 w-16 rounded-md border border-slate-300 px-2" value={month} onChange={(e) => setMonth(Math.min(12, Math.max(1, Number(e.target.value) || 1)))} /></label>
        <span className="text-slate-500">Kéo mép cột / mép dưới dòng để chỉnh độ rộng, chiều cao. Gõ trực tiếp vào ô, hoặc copy vùng số trong Excel rồi bấm ô đầu và Ctrl+V (điền sang phải, xuống dưới). Nhớ bấm Lưu.</span>
        <span className="ml-auto text-xs text-slate-500">{dirty ? "Có thay đổi chưa lưu" : savedAt ? `Đã lưu ${savedAt}` : "Chưa lưu"}</span>
        <Button size="sm" disabled={!dirty || save.isPending} onClick={() => save.mutate()}><Save className="h-4 w-4" /> Lưu</Button>
        <Button size="sm" variant={showHidden ? "default" : "outline"} onClick={() => setShowHidden((v) => !v)} title="Hiện / giấu các dòng đã ẩn (dòng ẩn không in, không sao chép)">{showHidden ? <Eye className="h-4 w-4" /> : <EyeOff className="h-4 w-4" />} Dòng ẩn ({hiddenCount})</Button>
        <Button size="sm" variant="outline" onClick={() => void copy()}><Copy className="h-4 w-4" /> Sao chép</Button>
        <PrintButton target={paperRef} title={title} />
      </div>
      <div className="overflow-x-auto bg-slate-100 p-4">
        <div ref={paperRef} data-nt-paper className="mx-auto w-max min-w-[900px] border bg-white px-8 py-8 text-[12pt] text-black shadow-md" style={{ fontFamily: "'Times New Roman', serif" }}>
          <FormHeading title={title} period={summary ? `Tháng ${month} năm ${year}` : undefined} />
          {!summary && <>
          <p className="mb-2 font-bold">Đơn vị: <Txt value={data.unitTitle ?? (unit || t.unit)} onChange={(v) => setInfo({ unitTitle: v })} className="w-[70%]" /></p>
          <p className="font-bold">I. Thành phần hội đồng nghiệm thu Công ty</p>
          <table className="mb-2 w-full border-collapse"><tbody>{(data.council ?? t.council ?? NT_COUNCIL).map(([n, r], i, all) => (
            <tr key={i}>
              <td className="w-[45%] py-0.5">{i + 1}/. <Txt value={n} onChange={(v) => setInfo({ council: all.map((x, j) => (j === i ? [v, x[1]] : x)) as [string, string][] })} className="w-[80%]" /></td>
              <td><Txt value={r} onChange={(v) => setInfo({ council: all.map((x, j) => (j === i ? [x[0], v] : x)) as [string, string][] })} className="w-full" /></td>
            </tr>
          ))}</tbody></table>
          <p className="font-bold">II/ Đại diện đơn vị</p>
          <p className="mb-2 flex gap-1">1/. Ông <input value={data.manager} placeholder="………………………" onChange={(e) => { setData((d) => ({ ...d, manager: e.target.value })); setDirty(true); }} className="w-56 bg-transparent outline-none focus:bg-yellow-50" style={{ font: "inherit" }} /> — <Txt value={data.managerRole ?? t.manager} onChange={(v) => setInfo({ managerRole: v })} className="w-80" /></p>
          <p className="mb-3 italic">* {ntBasis(month, year, data.basisShort ?? (unit || t.short))}</p>
          </>}
          {tt.tables.map((tb, i) => <ManualTable key={i} t={tb} ti={i} g={grid} showHidden={showHidden} labelHead={t.labelHead} />)}
          {!summary && <>
          {t.note !== undefined && <input value={data.note} onChange={(e) => { setData((d) => ({ ...d, note: e.target.value })); setDirty(true); }} className="mb-2 w-full bg-transparent italic outline-none focus:bg-yellow-50" style={{ font: "inherit" }} />}
          <div className="mt-6 grid grid-cols-3 gap-4 text-center">
            <div>
              <div className="font-bold">ĐẠI DIỆN ĐƠN VỊ</div>
              <div className="font-bold">QUẢN ĐỐC</div>
              <input value={data.signer} placeholder="Họ tên" onChange={(e) => { setData((d) => ({ ...d, signer: e.target.value })); setDirty(true); }} className="mt-16 w-full bg-transparent text-center font-bold uppercase outline-none focus:bg-yellow-50" style={{ font: "inherit", fontWeight: 700 }} />
            </div>
            <div className="space-y-3 text-left">{(data.depts ?? t.depts ?? NT_SIGN_DEPTS).map((d, i, all) => <div key={i}>{i + 2}. <Txt value={d} onChange={(v) => setInfo({ depts: all.map((x, j) => (j === i ? v : x)) })} className="w-[70%]" />:………………</div>)}</div>
            <div><div className="font-bold">HỘI ĐỒNG NGHIỆM THU CÔNG TY</div><div className="font-bold">PHÓ GIÁM ĐỐC</div><Txt value={data.rightSigner ?? "NGUYỄN NGỌC DŨNG"} onChange={(v) => setInfo({ rightSigner: v })} className="mt-16 w-full text-center font-bold" /></div>
          </div>
          </>}
          {summary && (
            <div className="mt-6 flex justify-around gap-4 text-center">
              {(data.foot ?? t.foot ?? []).map(([role, name], i, all) => (
                <div key={i}>
                  <Txt value={role} onChange={(v) => setInfo({ foot: all.map((x, j) => (j === i ? [v, x[1]] : x)) as [string, string][] })} className="w-32 text-center font-bold" />
                  <div className="h-16" />
                  <Txt value={name} onChange={(v) => setInfo({ foot: all.map((x, j) => (j === i ? [x[0], v] : x)) as [string, string][] })} className="w-32 text-center font-bold" />
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
