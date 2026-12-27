import React, { useMemo, useRef, useState } from "react";
import { CalendarPlus, CopyPlus, FileText, ListStart, Loader2, RotateCcw, Save, SkipForward, UserPlus, X, XCircle } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { PrintButton } from "@/components/PrintButton";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { DatePickerString } from "@/components/common/DatePickerString";
import { bulkCreate, deleteEntries, updateEntry } from "./deptEntryService";
import { BULK_BATCH, chunk, isoToDMY, parseDateLoose, parseNumber, type DeptEntry } from "./entryLogic";
import { parseClipboardGrid } from "./sheetLogic";
import { LINE_KEYS, LINES, MAX_SIGNERS, addDayRange, calcLines, cardProblems, daysBetween, daysThatFit, defaultSigners, nextCard, nextDayAfter, openingLine, pasteGrid, planSave, signersOf, tonHidden, totalsOf, type Card, type Head, type HeadKey, type Line, type Signer } from "./theKho";

/**
 * BIỂU THẺ KHO THAN — Mẫu 25A-STTT-KT, dựng lại bố cục theo ẢNH THẺ GIẤY CT STTT (2026-12-20; chủ dự án chốt giữ chữ đầu mẫu + chữ ký theo file Excel Mẫu 25A-STTT-KT;
 * trước đó theo file Excel Mẫu 25A-STTT-KT): phần chữ cố định của mẫu (công ty, Mẫu 25A-STTT-KT, thông tư 99/2025/TT-BTC, tiêu đề cột, dòng chữ cái A…I,
 * "Cộng", chữ ký 4 chức danh, ghi chú) in sẵn; các ô thông tin đầu tờ (Đơn vị, Ngày lập, Tờ số, Chủng loại, Đơn vị tính, Kho than, Độ tro, Người
 * lập thẻ) gõ trực tiếp, có điền sẵn / gợi ý theo các tờ đã lập; {@link LINES} dòng nhập / xuất gõ thẳng (như tờ in 2 mặt), cột Tồn tự tính (gõ số
 * vào ô Tồn để đặt lại số tồn). Nút «Thêm ngày» điền sẵn 3 dòng của một ngày như thẻ giấy (Nhập sau CB, Nhập bù ẩm nghiền, Xuất tiêu thụ; chứng từ N- / X-).
 */
const cell = "border border-gray-400 dark:border-gray-600";
const inp = "w-full h-7 bg-transparent px-1 text-[13px] placeholder:text-gray-700 dark:placeholder:text-gray-300 outline-none focus:bg-blue-50 dark:focus:bg-blue-950/40 focus:ring-1 focus:ring-blue-400";
const dotted = "h-7 border-0 border-b border-dotted border-gray-500 bg-transparent px-1 text-[13px] outline-none focus:border-blue-500 focus:bg-blue-50/60";

// 2026-12-20: tổng độ rộng cột (cột STT 40 + các cột này) = 830 = lòng tờ (880 − 2×24 đệm − 2 viền); trước đó 938 → bảng tràn ra ngoài tờ, cột «Ký xác nhận» bị cắt
const COLS: { key: (typeof LINE_KEYS)[number]; w: number; right?: boolean; num?: boolean }[] = [
  { key: "ngay", w: 84 },
  { key: "ctNhap", w: 80 },
  { key: "ctXuat", w: 80 },
  { key: "noiDung", w: 198 },
  { key: "nhap", w: 80, right: true, num: true },
  { key: "xuat", w: 80, right: true, num: true },
  { key: "ton", w: 80, right: true, num: true },
  { key: "ky", w: 108 },
];

const fmt = (n: number | null | undefined) => (n === null || n === undefined ? "" : n.toLocaleString("vi-VN", { maximumFractionDigits: 3 }));

export interface TheKhoSuggest {
  donVi: string[];
  chungLoai: string[];
  dvt: string[];
  khoThan: string[];
  doTro: string[];
  nguoiLap: string[];
}

export function TheKhoModal({
  slug,
  initial,
  existing,
  suggest,
  onClose,
  onSaved,
}: {
  slug: string;
  initial: Card;
  /** các bản ghi đang có của tờ (trống = tờ mới) */
  existing: DeptEntry[];
  suggest: TheKhoSuggest;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [card, setCard] = useState<Card>(initial);
  const [rows, setRows] = useState<DeptEntry[]>(existing);
  const [dirty, setDirty] = useState(false);
  const [range, setRange] = useState<{ from: string; to: string } | null>(null);
  const [saving, setSaving] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const paperRef = useRef<HTMLDivElement | null>(null); // tờ thẻ — nút In

  const calc = useMemo(() => calcLines(card.lines), [card.lines]);
  const hidden = useMemo(() => tonHidden(card.lines), [card.lines]);
  const totals = useMemo(() => totalsOf(card.lines, calc), [card.lines, calc]);

  const setHead = (k: HeadKey, v: string) => {
    setCard((c) => ({ ...c, head: { ...c.head, [k]: v } }));
    setDirty(true);
  };
  const setLine = (i: number, k: (typeof LINE_KEYS)[number], v: string) => {
    setCard((c) => ({ ...c, lines: c.lines.map((l, j) => (j === i ? { ...l, [k]: v } : l)) }));
    setDirty(true);
  };

  const signers = signersOf(card);
  const setSigners = (f: (list: Signer[]) => Signer[]) => {
    setCard((c) => ({ ...c, signers: f(signersOf(c)) }));
    setDirty(true);
  };
  const setSigner = (i: number, p: Partial<Signer>) => setSigners((list) => list.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const addSigner = () => setSigners((list) => (list.length >= MAX_SIGNERS ? list : [...list, { title: "", name: "" }]));
  const removeSigner = (i: number) => setSigners((list) => list.filter((_, j) => j !== i));
  const resetSigners = () => setSigners(() => defaultSigners());

  const focusCell = (r: number, c: number) => wrapRef.current?.querySelector<HTMLInputElement>(`input[data-r="${r}"][data-c="${c}"]`)?.focus();
  const onKey = (e: React.KeyboardEvent<HTMLInputElement>, r: number, c: number) => {
    if (e.key === "Enter" || e.key === "ArrowDown") {
      e.preventDefault();
      focusCell(Math.min(LINES - 1, r + 1), c);
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      focusCell(Math.max(0, r - 1), c);
    }
  };

  // dán khối từ Excel: cột theo file (Ngày | CT nhập | CT xuất | Nội dung | Nhập | Xuất | Tồn | Ký); dán cả dòng có STT ở đầu thì bỏ cột STT
  const onPaste = (e: React.ClipboardEvent<HTMLInputElement>, r: number, c: number) => {
    const grid = parseClipboardGrid(e.clipboardData.getData("text/plain"));
    if (grid.length <= 1 && (grid[0]?.length ?? 0) <= 1) return; // một ô: dán bình thường
    e.preventDefault();
    const res = pasteGrid(card.lines, r, c, grid);
    setCard((cur) => ({ ...cur, lines: pasteGrid(cur.lines, r, c, grid).lines }));
    setDirty(true);
    toast.success(`Đã dán ${res.count} dòng.`);
  };

  /** mở khung chọn Từ ngày – Đến ngày (mặc định: ngày kế tiếp dòng cuối có ngày; chưa có thì ngày lập thẻ) */
  const openRange = () => {
    const lap = parseDateLoose(card.head.ngayLap) ?? "";
    const start = parseDateLoose(nextDayAfter(card.lines, lap ? isoToDMY(lap) : "")) ?? lap;
    setRange((r) => (r ? null : { from: start, to: start }));
  };
  /** thêm 3 dòng cho MỖI ngày trong khoảng Từ ngày – Đến ngày */
  const addRangeRows = () => {
    if (!range) return;
    if (!range.from || !range.to) return void toast.error("Chọn đủ Từ ngày và Đến ngày.");
    const n = daysBetween(range.from, range.to).length;
    if (!n) return void toast.error("«Đến ngày» phải từ «Từ ngày» trở đi.");
    const res = addDayRange(card.lines, range.from, range.to);
    if (!res) {
      toast.error(`Tờ này chỉ còn chỗ cho ${daysThatFit(card.lines)} ngày (mỗi ngày 3 dòng), khoảng đã chọn có ${n} ngày. Chọn ngắn lại, hoặc lưu rồi mở tờ tiếp theo.`);
      return;
    }
    setCard((c) => ({ ...c, lines: res.lines }));
    setDirty(true);
    setRange(null);
    toast.success(`Đã thêm ${res.days} ngày (${res.days * 3} dòng).`);
    window.requestAnimationFrame(() => focusCell(res.at, 4));
  };
  /** dòng "Số tồn đầu kỳ" ở dòng đầu (nếu còn trống) */
  const addOpening = () => {
    const first = card.lines[0];
    if (LINE_KEYS.some((k) => first[k].trim())) {
      toast.error("Dòng đầu của tờ đã có số liệu.");
      return;
    }
    setCard((c) => ({ ...c, lines: c.lines.map((l, j) => (j === 0 ? openingLine() : l)) }));
    setDirty(true);
    window.requestAnimationFrame(() => focusCell(0, 6));
  };

  const close = () => {
    if (dirty && !window.confirm("Số liệu vừa nhập chưa lưu. Đóng và bỏ các thay đổi?")) return;
    onClose();
  };

  /** lưu tờ; trả true nếu thành công. `target`/`base` = lưu thành tờ khác (bản mới) thay vì tờ đang mở */
  const save = async (target: Card = card, base: DeptEntry[] = rows): Promise<boolean> => {
    const problems = cardProblems(target);
    if (problems.length) {
      toast.error(problems.slice(0, 4).join("\n"), { style: { whiteSpace: "pre-line" } });
      return false;
    }
    const { id, plan } = planSave(target, base);
    setSaving(true);
    const tid = toast.loading("Đang lưu…");
    try {
      for (const part of chunk(plan.creates, BULK_BATCH)) await bulkCreate(slug, part);
      for (const part of chunk(plan.updates, 8)) await Promise.all(part.map(([eid, p]) => updateEntry(slug, eid, p)));
      if (plan.deletes.length) await deleteEntries(slug, plan.deletes);
      toast.success(`Đã lưu tờ số ${target.head.toSo || "?"}${target.head.tenBan.trim() ? ` — bản «${target.head.tenBan.trim()}»` : ""} (${plan.creates.length + plan.updates.length - 1} dòng).`, { id: tid });
      if (target === card) setCard((c) => ({ ...c, id }));
      setDirty(false);
      onSaved();
      return true;
    } catch (err) {
      toast.error(`Lỗi khi lưu: ${(err as { response?: { data?: { message?: string } } }).response?.data?.message ?? (err instanceof Error ? err.message : "lỗi máy chủ")}`, { id: tid });
      return false;
    } finally {
      setSaving(false);
    }
  };

  const saveAndClose = async () => {
    if (await save()) onClose();
  };
  /** LƯU THÀNH PHIÊN BẢN MỚI: giữ nguyên tờ đang mở, tạo thêm một tờ cùng số liệu với tên phiên bản do người dùng đặt */
  const saveAsNew = async () => {
    const cur = card.head.tenBan.trim();
    const name = window.prompt("Đặt tên cho phiên bản mới (tờ đang mở giữ nguyên, số liệu hiện tại được lưu thành một bản riêng):", cur ? `${cur} (bản sao)` : "");
    if (name === null) return;
    if (!name.trim()) return void toast.error("Chưa đặt tên phiên bản.");
    if (dirty && !window.confirm("Tờ đang mở có thay đổi chưa lưu — các thay đổi này chỉ được lưu vào BẢN MỚI, tờ gốc giữ như lần lưu trước. Tiếp tục?")) return;
    const copy: Card = { ...card, id: "", head: { ...card.head, tenBan: name.trim() } };
    if (await save(copy, [])) onClose();
  };
  /** lưu rồi mở TỜ TIẾP THEO (cùng thông tin, Tờ số + 1, dòng đầu mang số tồn sang) */
  const saveAndNext = async () => {
    if (!(await save())) return;
    const nx = nextCard(card, totals.tonCuoi);
    const t = new Date();
    nx.head.ngayLap = isoToDMY(`${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`);
    setCard(nx);
    setRows([]);
    setDirty(true);
  };

  const dl = (id: string, list: string[]) => (
    <datalist id={id}>
      {list.map((v) => (
        <option key={v} value={v} />
      ))}
    </datalist>
  );
  const H = card.head;
  const field = (k: HeadKey, list?: string, cls = "w-72") => (
    <input className={`${dotted} ${cls}`} value={H[k]} list={list} onChange={(e) => setHead(k, e.target.value)} />
  );
  const lineIdx = Array.from({ length: LINES }, (_, i) => i);

  return (
    <Dialog open onOpenChange={(o) => !o && close()}>
      <DialogContent className="w-[96vw] max-w-[1040px] sm:max-w-[1040px] h-[96vh] max-h-[96vh] flex flex-col p-0 bg-white dark:bg-gray-950 border border-gray-200 dark:border-gray-800 shadow-2xl rounded-xl overflow-hidden">
        <DialogHeader className="flex flex-row items-center pl-5 pr-28 py-3 border-b border-gray-200 dark:border-gray-800 shrink-0">
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-lg bg-blue-100 dark:bg-blue-950 text-blue-700 dark:text-blue-300">
              <FileText className="w-5 h-5" />
            </div>
            <div>
              <DialogTitle className="text-base font-bold">Thẻ kho than — tờ số {H.toSo || "…"}{H.tenBan.trim() ? ` · ${H.tenBan.trim()}` : ""}</DialogTitle>
              <p className="text-xs text-gray-500">Gõ thẳng vào biểu như thẻ giấy; «Thêm ngày» điền sẵn 3 dòng của một ngày. Enter / ↓ / ↑ xuống / lên dòng; dán được nhiều dòng từ Excel. Cột Tồn tự tính (gõ số vào ô Tồn để đặt lại số tồn).</p>
            </div>
          </div>
        </DialogHeader>

        <div ref={wrapRef} className="flex-1 min-h-0 overflow-auto bg-gray-100 dark:bg-gray-900 p-4">
          {dl("tk-donvi", suggest.donVi)}
          {dl("tk-chungloai", suggest.chungLoai)}
          {dl("tk-dvt", suggest.dvt)}
          {dl("tk-kho", suggest.khoThan)}
          {dl("tk-tro", suggest.doTro)}
          {dl("tk-nguoi", suggest.nguoiLap)}
          <div className="mx-auto mb-3 flex items-center gap-2" style={{ width: 880 }}>
            <Button type="button" variant="outline" className="h-8 gap-1.5 text-[13px] border-blue-500 text-blue-700 hover:bg-blue-50" onClick={openRange} title="Chọn Từ ngày – Đến ngày: mỗi ngày thêm 3 dòng như thẻ giấy (Nhập sau CB, Nhập bù ẩm nghiền, Xuất tiêu thụ)">
              <CalendarPlus className="w-4 h-4" /> Thêm ngày (3 dòng)
            </Button>
            <Button type="button" variant="outline" className="h-8 gap-1.5 text-[13px]" onClick={addOpening} title="Điền dòng «Số tồn đầu kỳ» ở dòng đầu; gõ số tồn vào ô Tồn">
              <ListStart className="w-4 h-4" /> Số tồn đầu kỳ
            </Button>
          </div>
          {range && (
            <div className="mx-auto mb-3 flex flex-wrap items-center gap-2 rounded-lg border border-blue-300 bg-blue-50 px-3 py-2 text-[13px] dark:bg-blue-950/30" style={{ width: 880 }}>
              <span className="font-semibold">Thời gian bắt đầu</span>
              <DatePickerString className="w-36 h-8" popoverClassName="z-[200]" value={range.from} onChange={(v) => setRange((r) => (r ? { from: v, to: !r.to || r.to < v ? v : r.to } : r))} />
              <span className="font-semibold">Thời gian kết thúc</span>
              <DatePickerString className="w-36 h-8" popoverClassName="z-[200]" value={range.to} onChange={(v) => setRange((r) => (r ? { ...r, to: v } : r))} />
              <span className="text-gray-600">{range.from && range.to ? `${daysBetween(range.from, range.to).length} ngày = ${daysBetween(range.from, range.to).length * 3} dòng (tờ còn chỗ ${daysThatFit(card.lines)} ngày)` : ""}</span>
              <Button type="button" className="ml-auto h-8 bg-blue-600 text-white hover:bg-blue-700" onClick={addRangeRows}>Thêm</Button>
              <Button type="button" variant="outline" className="h-8" onClick={() => setRange(null)}>Đóng</Button>
            </div>
          )}
          <div ref={paperRef} className="mx-auto bg-white dark:bg-gray-950 text-gray-900 dark:text-gray-100 shadow border border-gray-300 dark:border-gray-700 px-6 py-5" style={{ width: 880 }}>
            {/* đầu mẫu — chữ cố định theo file */}
            <div className="flex justify-between gap-4 text-[13px]">
              <div>
                <div className="text-center text-[11px] italic">(Ban hành kèm theo quy định số 11384/QĐ-TCS-KT ngày 29 tháng 12 năm 2021)</div>
                <div className="mt-1 font-bold">CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV</div>
                <div className="mt-1 flex items-center gap-1">
                  <span className="font-bold">ĐƠN VỊ:</span>
                  {field("donVi", "tk-donvi", "w-64")}
                </div>
              </div>
              <div className="text-center text-[12px]">
                <div className="font-bold">MẪU 25A-STTT-KT</div>
                <div>( Ban hành theo thông tư số: 99/2025/TT-BTC</div>
                <div>ngày 27/10/2025 của Bộ tài chính )</div>
              </div>
            </div>

            <div className="mt-4 text-center text-2xl font-bold tracking-wide">THẺ KHO THAN</div>

            <div className="mt-3 space-y-1.5 text-[13px]">
              <div className="flex items-center gap-2">
                <span>Ngày lập thẻ:</span>
                <DatePickerString className="w-36 h-7" popoverClassName="z-[200]" value={parseDateLoose(H.ngayLap) ?? ""} onChange={(v) => setHead("ngayLap", isoToDMY(v))} />
              </div>
              <div className="flex items-center gap-2">
                <span>Tờ số:</span>
                {field("toSo", undefined, "w-24")}
                <span className="ml-6 shrink-0">Tên phiên bản:</span>
                {field("tenBan", undefined, "flex-1")}
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0">Tên, nhãn hiệu quy cách (Chủng loại):</span>
                {field("chungLoai", "tk-chungloai", "flex-1")}
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0">Đơn vị tính:</span>
                {field("dvt", "tk-dvt", "flex-1")}
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0">Kho than:</span>
                {field("khoThan", "tk-kho", "flex-1")}
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0">Độ tro (AK):</span>
                {field("doTro", "tk-tro", "flex-1")}
              </div>
              <div className="flex items-center gap-2">
                <span className="shrink-0 font-bold">NGƯỜI LẬP THẺ (ghi rõ họ tên):</span>
                {field("nguoiLap", "tk-nguoi", "flex-1")}
              </div>
            </div>

            {/* bảng — tiêu đề + dòng chữ cái A…I đúng file */}
            <table data-grid-paste="off" className="mt-3 w-full border-collapse text-[13px]" style={{ tableLayout: "fixed" }}>
              <colgroup>
                <col style={{ width: 40 }} />
                {COLS.map((c) => (
                  <col key={c.key} style={{ width: c.w }} />
                ))}
              </colgroup>
              <thead className="font-bold text-center">
                <tr>
                  <th rowSpan={2} className={`${cell} px-1 py-1`}>SỐ TT</th>
                  <th rowSpan={2} className={`${cell} px-1 py-1`}>Ngày tháng nhập/xuất</th>
                  <th colSpan={2} className={`${cell} px-1 py-1`}>Số hiệu chứng từ</th>
                  <th rowSpan={2} className={`${cell} px-1 py-1`}>NỘI DUNG - DIỄN GIẢI</th>
                  <th colSpan={3} className={`${cell} px-1 py-1`}>Số lượng</th>
                  <th rowSpan={2} className={`${cell} px-1 py-1`}>Ký xác nhận của kế toán</th>
                </tr>
                <tr>
                  <th className={`${cell} px-1 py-1`}>Nhập</th>
                  <th className={`${cell} px-1 py-1`}>Xuất</th>
                  <th className={`${cell} px-1 py-1`}>Nhập</th>
                  <th className={`${cell} px-1 py-1`}>Xuất</th>
                  <th className={`${cell} px-1 py-1`}>Tồn</th>
                </tr>
                <tr className="font-normal">
                  {["A", "B", "C", "D", "E", "F", "G", "H", "I"].map((l) => (
                    <th key={l} className={`${cell} py-0.5 font-normal`}>{l}</th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {lineIdx.map((i) => {
                  const l: Line = card.lines[i];
                  return (
                    <tr key={i}>
                      <td className={`${cell} text-center text-gray-500`}>{i + 1}</td>
                      {COLS.map((c, ci) => {
                        const ton = c.key === "ton";
                        const auto = ton && !l.ton.trim() && !hidden[i] ? calc[i].ton : null;
                        return (
                          <td key={c.key} className={`${cell} p-0 ${ton && calc[i].typed ? "bg-amber-50 dark:bg-amber-950/30" : ""}`}>
                            <input
                              data-r={i}
                              data-c={ci}
                              inputMode={c.num ? "decimal" : undefined}
                              className={`${inp} ${c.right ? "text-right" : ""} ${c.num && l[c.key].trim() && parseNumber(l[c.key]) === null ? "text-red-600 bg-red-50" : ""}`}
                              value={l[c.key]}
                              placeholder={auto !== null ? fmt(auto) : ""}
                              data-print-value={ton && !l.ton.trim() ? (auto !== null ? fmt(auto) : "") : undefined}
                              title={ton ? "Tồn tự tính = tồn dòng trước + nhập − xuất; gõ số để đặt lại số tồn từ dòng này" : undefined}
                              onChange={(e) => setLine(i, c.key, e.target.value)}
                              onKeyDown={(e) => onKey(e, i, ci)}
                              onPaste={(e) => onPaste(e, i, ci)}
                            />
                          </td>
                        );
                      })}
                    </tr>
                  );
                })}
                <tr className="font-bold bg-gray-50 dark:bg-gray-900">
                  <td className={`${cell} px-1 text-center`} colSpan={4}>CỘNG</td>
                  <td className={`${cell} px-1 text-right`}></td>
                  <td className={`${cell} px-1 text-right tabular-nums`}>{fmt(totals.nhap)}</td>
                  <td className={`${cell} px-1 text-right tabular-nums`}>{fmt(totals.xuat)}</td>
                  <td className={`${cell} px-1 text-right tabular-nums`}>{fmt(totals.tonCuoi)}</td>
                  <td className={cell}></td>
                </tr>
              </tbody>
            </table>

            {/* chữ ký — thành phần ký động (2026-12-23): sửa chức danh, gõ họ tên, thêm / bớt người ký */}
            <div className="mt-4 text-[13px]">
              <div className="mb-1 flex items-center justify-end gap-2" data-no-print>
                <span className="text-[12px] text-gray-500">Thành phần ký: sửa chức danh, gõ họ tên dưới chỗ ký</span>
                <Button type="button" variant="outline" className="h-7 gap-1 px-2 text-[12px]" disabled={signers.length >= MAX_SIGNERS} onClick={addSigner} title={`Thêm một người ký (tối đa ${MAX_SIGNERS})`}>
                  <UserPlus className="w-3.5 h-3.5" /> Thêm người ký
                </Button>
                <Button type="button" variant="outline" className="h-7 gap-1 px-2 text-[12px]" onClick={resetSigners} title="Trả về 5 chức danh theo mẫu (xoá họ tên đã gõ)">
                  <RotateCcw className="w-3.5 h-3.5" /> Theo mẫu
                </Button>
              </div>
              <div className="grid text-center" style={{ gridTemplateColumns: `repeat(${Math.max(1, signers.length)}, minmax(0, 1fr))` }}>
                {signers.map((x, i) => (
                  <div key={i} data-sign-slot={x.title} className="group relative px-1">
                    <input
                      className="w-full bg-transparent text-center font-bold outline-none focus:bg-blue-50 focus:ring-1 focus:ring-blue-400"
                      value={x.title}
                      placeholder="Chức danh"
                      onChange={(e) => setSigner(i, { title: e.target.value })}
                    />
                    <div className="italic text-[12px]">( Ký, ghi họ tên)</div>
                    {/* khoảng chừa ký nằm TRONG chỗ tên: khi đóng chữ ký thì ảnh thay đúng khoảng này */}
                    <div data-sign-name className="pt-14">
                      <input
                        className="w-full bg-transparent text-center font-bold outline-none placeholder:font-normal placeholder:text-gray-300 focus:bg-blue-50 focus:ring-1 focus:ring-blue-400"
                        value={x.name}
                        placeholder="Họ tên"
                        onChange={(e) => setSigner(i, { name: e.target.value })}
                      />
                    </div>
                    <button
                      type="button"
                      className="absolute right-0 top-0 hidden h-5 w-5 items-center justify-center rounded text-gray-400 hover:bg-red-50 hover:text-red-600 group-hover:flex"
                      title="Bỏ người ký này"
                      aria-label={`Bỏ người ký ${x.title}`}
                      onClick={() => removeSigner(i)}
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  </div>
                ))}
              </div>
            </div>
            <div className="mt-2 text-[12px] italic">Ghi chú: In 02 mặt, mặt sau để chữ ký ; Phiếu được đóng dấu của Công ty CP Than Cao Sơn-TKV</div>
          </div>
        </div>

        <DialogFooter className="px-5 py-3 border-t border-gray-200 dark:border-gray-800 shrink-0 flex items-center gap-2">
          <Button variant="outline" className="h-9 text-sm px-4 gap-1.5 border-gray-300 text-gray-600 hover:bg-gray-100" onClick={close} disabled={saving}>
            <XCircle className="w-4 h-4" /> Hủy
          </Button>
          <PrintButton target={paperRef} title={`Thẻ kho than tờ số ${H.toSo || ""}${H.tenBan.trim() ? ` ${H.tenBan.trim()}` : ""}`} className="h-9 text-sm px-4 gap-1.5 font-semibold" />
          <Button variant="outline" className="h-9 text-sm px-4 gap-1.5 border-emerald-600 text-emerald-700 hover:bg-emerald-50 font-semibold" onClick={() => void saveAsNew()} disabled={saving} title="Giữ nguyên tờ đang mở, lưu số liệu hiện tại thành một phiên bản mới có tên riêng">
            <CopyPlus className="w-4 h-4" /> Lưu thành bản mới
          </Button>
          <Button variant="outline" className="h-9 text-sm px-4 gap-1.5 border-blue-500 text-blue-700 hover:bg-blue-50 font-semibold" onClick={() => void saveAndNext()} disabled={saving} title="Lưu tờ này rồi mở tờ tiếp theo (Tờ số + 1, dòng đầu mang số tồn sang)">
            <SkipForward className="w-4 h-4" /> Lưu & tờ tiếp theo
          </Button>
          <Button className="h-9 text-sm px-6 gap-1.5 bg-blue-600 hover:bg-blue-700 text-white font-bold shadow-md" onClick={() => void saveAndClose()} disabled={saving}>
            {saving ? <Loader2 className="w-4 h-4 animate-spin" /> : <Save className="w-4 h-4" />} Xác nhận
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

export type { Head };
