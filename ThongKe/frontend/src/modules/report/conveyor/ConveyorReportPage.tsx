import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Download, Plus, Save, X } from "lucide-react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { exportConveyor } from "./conveyorExcel";
import { buildConveyorSheet, fillText, fmt0, fmt3, normalizeDoc, parseQuantity, type ConveyorDoc, type Reviewer, type SignerBlock, type TextKey } from "./conveyorLogic";
import { conveyorService } from "./conveyorService";
import SignerPicker from "./SignerPicker";

/** Chữ ngoài bảng: bấm vào là sửa; đang sửa thì thấy {thang}/{nam}, thôi sửa thì thấy tháng thật. */
function Editable({ value, onChange, year, month, className = "" }: { value: string; onChange: (v: string) => void; year: number; month: number; className?: string }) {
  const [focused, setFocused] = useState(false);
  const shown = focused ? value : fillText(value, year, month);
  return (
    <textarea
      value={shown}
      onFocus={() => setFocused(true)}
      onBlur={() => setFocused(false)}
      onChange={(e) => onChange(e.target.value)}
      rows={Math.max(1, shown.split("\n").length)}
      spellCheck={false}
      className={`block w-full resize-none overflow-hidden rounded !border-0 bg-transparent px-1 outline-1 outline-dashed outline-transparent [field-sizing:content] hover:outline-blue-300 focus:bg-blue-50 focus:outline-blue-500 ${className}`}
    />
  );
}

const TD = "border border-black px-1.5 py-0.5";
const TH = `${TD} font-bold text-center align-middle`;

export default function ConveyorReportPage() {
  const now = new Date();
  const [year, setYear] = useState(now.getFullYear());
  const [month, setMonth] = useState(now.getMonth() + 1);
  const period = `${year}-${String(month).padStart(2, "0")}`;
  const client = useQueryClient();

  const rows = useQuery({ queryKey: ["report-documents", "bang-tai", "rows", year, month], queryFn: () => conveyorService.rows(year, month), staleTime: 0 });
  const saved = useQuery({ queryKey: ["report-documents", "bang-tai", "doc", period], queryFn: () => conveyorService.document(period), staleTime: 0 });

  /** Bản đang sửa chưa lưu, theo từng tháng — đổi tháng rồi quay lại không mất chữ đã gõ. */
  const [drafts, setDrafts] = useState<Record<string, ConveyorDoc>>({});
  const fromOtherMonth = !!saved.data?.savedPeriod && saved.data.savedPeriod !== period;
  const doc = drafts[period] ?? normalizeDoc(saved.data?.data, fromOtherMonth);
  const dirty = !!drafts[period];
  const ready = saved.isSuccess;
  const edit = (patch: Partial<ConveyorDoc>) => ready && setDrafts((d) => ({ ...d, [period]: { ...doc, ...patch } }));
  const setText = (key: TextKey, value: string) => edit({ texts: { ...doc.texts, [key]: value } });
  const setSigner = (i: number, patch: Partial<SignerBlock>) => edit({ signers: doc.signers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const setReviewer = (i: number, patch: Partial<Reviewer>) => edit({ reviewers: doc.reviewers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });

  const sheet = useMemo(() => buildConveyorSheet(rows.data ?? [], doc.adjusted), [rows.data, doc.adjusted]);
  const outTon = parseQuantity(doc.outTon);
  const text = (key: TextKey, className: string) => <Editable value={doc.texts[key]} onChange={(v) => setText(key, v)} year={year} month={month} className={className} />;

  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const result = await conveyorService.save(period, doc);
      client.setQueryData(["report-documents", "bang-tai", "doc", period], result);
      setDrafts(({ [period]: _done, ...rest }) => rest);
      toast.success(`Đã lưu chữ và người ký của tháng ${month}/${year}.`);
    } catch (e) {
      const status = (e as { response?: { status?: number } }).response?.status;
      toast.error(status === 403 ? "Bạn chưa có quyền Sửa ở mục Đầu báo cáo." : "Không lưu được, thử lại.");
    } finally {
      setBusy(false);
    }
  };

  const years = [now.getFullYear() - 2, now.getFullYear() - 1, now.getFullYear(), now.getFullYear() + 1];
  const select = "h-8 rounded border bg-white px-2 text-sm";

  return (
    <div className="p-3">
      <div className="mb-3 flex flex-wrap items-center gap-2 text-sm">
        <div className="mr-2">
          <div className="text-xs text-gray-500">Báo cáo</div>
          <h1 className="text-lg font-bold uppercase">Băng tải – Bản kê</h1>
        </div>
        <label className="flex items-center gap-1">
          Tháng
          <select className={select} value={month} onChange={(e) => setMonth(Number(e.target.value))}>
            {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => (
              <option key={m} value={m}>{m}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1">
          Năm
          <select className={select} value={year} onChange={(e) => setYear(Number(e.target.value))}>
            {years.map((y) => (
              <option key={y} value={y}>{y}</option>
            ))}
          </select>
        </label>
        <label className="flex items-center gap-1.5">
          <input type="checkbox" checked={doc.adjusted} onChange={(e) => edit({ adjusted: e.target.checked })} />
          Áp hệ số trắc địa
        </label>
        <div className="ml-auto flex gap-2">
          <Button size="sm" variant={dirty ? "default" : "outline"} disabled={!ready || busy} onClick={save}>
            <Save className="h-4 w-4" /> Lưu chữ và người ký
          </Button>
          <Button size="sm" variant="outline" disabled={!ready || !rows.isSuccess} onClick={() => void exportConveyor(sheet, doc, year, month).catch(() => toast.error("Không tạo được file Excel."))}>
            <Download className="h-4 w-4" /> Tải Excel
          </Button>
        </div>
      </div>
      <div className="mb-2 text-xs text-gray-500">
        Số liệu: Chủng loại hàng <b>DaBunKe</b>, Nơi dỡ tải <b>Băng tải</b>, gom theo nhóm vỉa. Chữ ngoài bảng và người ký bấm vào để sửa; viết {"{thang}"}, {"{nam}"} để tự đổi theo tháng.
        {fromOtherMonth && !dirty && <span className="text-amber-700"> Đang dùng chữ và người ký của tháng {saved.data!.savedPeriod!.split("-").reverse().join("/")}.</span>}
        {sheet.pending > 0 && <span className="text-amber-700"> Có {sheet.pending} dòng báo chuyến chưa tính được sản lượng nên chưa nằm trong bảng.</span>}
        {(rows.isError || saved.isError) && <span className="text-red-600"> Không tải được số liệu.</span>}
      </div>

      <div className="overflow-x-auto rounded border bg-white p-4 shadow-sm">
        <div className="mx-auto min-w-[1000px] max-w-[1200px] text-[14px] text-black" style={{ fontFamily: "'Times New Roman', serif" }}>
          <div className="grid grid-cols-2 gap-8 text-center">
            <div>
              {text("leftTop", "text-center text-[15px]")}
              {text("leftOrg", "text-center text-[15px] font-bold underline underline-offset-4")}
            </div>
            <div>
              {text("rightTop", "text-center text-[15px] font-bold")}
              {text("motto", "text-center text-[15px] font-bold underline underline-offset-4")}
              {text("placeDate", "mt-1 text-center text-[15px] italic")}
            </div>
          </div>
          <div className="my-3">
            {text("title", "text-center text-lg font-bold")}
            {text("subtitle", "text-center text-[15px] font-bold")}
            {text("attach", "mt-1 text-center text-[15px] italic text-blue-800")}
          </div>

          <table className="w-full border-collapse">
            <thead>
              <tr>
                <th rowSpan={2} className={`${TH} w-10`}>TT</th>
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
                  <th key={i} className={`${TD} font-normal`}>{u}</th>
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
                    {rows.isLoading ? "Đang tải…" : `Chưa có chuyến DaBunKe dỡ tại Băng tải trong tháng ${month}/${year}.`}
                  </td>
                </tr>
              )}
              <tr className="font-bold">
                <td colSpan={4} className={`${TD} text-center`}>TỔNG SỐ</td>
                <td className={`${TD} text-right`}>{fmt0(sheet.total.m3)}</td>
                <td className={`${TD} text-right`}>{fmt3(sheet.total.density)}</td>
                <td className={`${TD} text-right`}>{fmt0(sheet.total.ton)}</td>
                {(["outM3", "outTon"] as const).map((k) => (
                  <td key={k} className={`${TD} p-0`}>
                    <input
                      aria-label={k === "outM3" ? "Đá xúc ra khỏi bunke (m3)" : "Đá xúc ra khỏi bunke (tấn)"}
                      value={doc[k]}
                      onChange={(e) => edit({ [k]: e.target.value })}
                      placeholder="nhập"
                      inputMode="decimal"
                      className="w-full min-w-20 bg-blue-50/60 px-1.5 py-0.5 text-right font-bold outline-none placeholder:font-normal placeholder:text-gray-400 focus:bg-blue-100"
                    />
                  </td>
                ))}
                <td className={`${TD} text-right`}>{fmt0(sheet.total.ton - (outTon ?? 0))}</td>
              </tr>
            </tbody>
          </table>

          <div className="mt-5 grid grid-cols-2 gap-8 text-center text-[15px] font-bold">
            {doc.signers.map((s, i) => (
              <div key={i} className="group relative flex flex-col">
                <button type="button" title="Bỏ người ký này" onClick={() => edit({ signers: doc.signers.filter((_, n) => n !== i) })} className="absolute right-0 top-0 hidden rounded p-1 text-red-500 hover:bg-red-50 group-hover:block">
                  <X className="h-4 w-4" />
                </button>
                <Editable value={s.org} onChange={(org) => setSigner(i, { org })} year={year} month={month} className="text-center font-bold" />
                <Editable value={s.title} onChange={(title) => setSigner(i, { title })} year={year} month={month} className="text-center font-bold" />
                <div className="mt-auto pt-16">
                  <SignerPicker name={s.name} onPick={(name, userId) => setSigner(i, { name, userId })} />
                </div>
              </div>
            ))}
          </div>
          <div className="mt-2 font-sans text-xs">
            <button type="button" className="inline-flex items-center gap-1 text-blue-700 hover:underline" onClick={() => edit({ signers: [...doc.signers, { org: "ĐƠN VỊ", title: "CHỨC DANH", name: "" }] })}>
              <Plus className="h-3.5 w-3.5" /> Thêm người ký
            </button>
          </div>

          <div className="mt-4 space-y-1">
            {doc.reviewers.map((p, i) => (
              <div key={i} className="group flex items-center gap-1">
                <input value={p.title} onChange={(e) => setReviewer(i, { title: e.target.value })} aria-label="Chức danh" className="w-44 rounded !border-0 bg-transparent px-1 outline-1 outline-dashed outline-transparent hover:outline-blue-300 focus:outline-blue-500" />
                <span>:......................</span>
                <SignerPicker name={p.name} onPick={(name, userId) => setReviewer(i, { name, userId })} />
                <button type="button" title="Bỏ dòng này" onClick={() => edit({ reviewers: doc.reviewers.filter((_, n) => n !== i) })} className="hidden rounded p-0.5 text-red-500 hover:bg-red-50 group-hover:block">
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
            <button type="button" className="inline-flex items-center gap-1 font-sans text-xs text-blue-700 hover:underline" onClick={() => edit({ reviewers: [...doc.reviewers, { title: `${doc.reviewers.length + 2}. Chức danh`, name: "" }] })}>
              <Plus className="h-3.5 w-3.5" /> Thêm dòng ký nháy
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
