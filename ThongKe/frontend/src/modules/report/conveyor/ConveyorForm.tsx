import { Building2, FileText, Mountain, PenLine, Plus, Stamp, Trash2, UserRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ConveyorDoc, Reviewer, SignerBlock, TextKey } from "./conveyorLogic";
import SignerPicker from "./SignerPicker";
import { useUnits } from "./chiTieuControls";

export const FIELD = "mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-sky-500 focus:bg-sky-50 focus:ring-2 focus:ring-sky-200";
const PICK = "mt-0.5 w-full !border !border-solid !border-slate-300 bg-white py-1.5 text-left text-sm shadow-sm";

export type Tone = "blue" | "slate" | "amber" | "emerald" | "violet";
// Tailwind cần thấy nguyên chuỗi class nên liệt kê đủ từng màu, không ghép chuỗi.
const TONES: Record<Tone, { card: string; head: string; icon: string }> = {
  blue: { card: "border-slate-200 bg-white", head: "bg-blue-600 text-white", icon: "bg-white/20" },
  slate: { card: "border-slate-200 bg-white", head: "bg-blue-600 text-white", icon: "bg-white/20" },
  amber: { card: "border-slate-200 bg-white", head: "bg-blue-600 text-white", icon: "bg-white/20" },
  emerald: { card: "border-slate-200 bg-white", head: "bg-blue-600 text-white", icon: "bg-white/20" },
  violet: { card: "border-slate-200 bg-white", head: "bg-blue-600 text-white", icon: "bg-white/20" },
};

/** Một khối nhập: thanh tiêu đề màu + biểu tượng + dòng giải thích ngắn "khối này để làm gì". */
export function Section({ title, hint, tone, icon: Icon, children }: { title: string; hint: string; tone: Tone; icon: LucideIcon; children: ReactNode }) {
  const t = TONES[tone];
  return (
    <section className={`overflow-hidden rounded-xl border shadow-sm ${t.card}`}>
      <div className={`flex items-center gap-2 px-3 py-2 ${t.head}`}>
        <span className={`flex h-6 w-6 items-center justify-center rounded-md ${t.icon}`}><Icon className="h-3.5 w-3.5" /></span>
        <h2 className="text-[13px] font-bold">{title}</h2>
      </div>
      <p className="px-3 pt-2 text-xs leading-snug text-slate-500">{hint}</p>
      <div className="space-y-2.5 p-3 pt-2">{children}</div>
    </section>
  );
}

const addBtn = "inline-flex items-center gap-1.5 rounded-md border border-dashed px-2.5 py-1.5 text-xs font-semibold transition";

/** Đơn vị của công ty mình (Than Cao Sơn) thì chọn người ký từ danh sách tài khoản; công ty NGOÀI thì chỉ gõ tên người ký (2026-12-12). */
const OWN_ORG = "CÔNG TY CỔ PHẦN THAN CAO SƠN - TKV";
const OUTSIDE_ORG = "ĐƠN VỊ NGOÀI";
const isOwnOrg = (org: string) =>
  org.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().includes("cao son");

/** Khung nhập bên trái — mỗi ô đổi tới đâu, tờ xem trước bên phải đổi tới đó. */
export default function ConveyorForm({ doc, edit, hasData, extra, extraFirst }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; hasData: boolean; extra?: ReactNode; extraFirst?: boolean }) {

  const quantity = (key: "outM3" | "outTon", label: string) => (
    <label className="block flex-1">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <input id={`f-${key}`} value={doc[key]} onChange={(e) => edit({ [key]: e.target.value })} inputMode="decimal" className={`${FIELD} text-right`} />
    </label>
  );

  return (
    <div className="space-y-3">
      {extraFirst && extra}
      <HeadingSections texts={doc.texts} onChange={(texts) => edit({ texts })} />
      {!extraFirst && extra}
      {hasData && (
        <Section title="3. Đá xúc ra khỏi bunke (cột 8, 9)" hint="Hai số này nhập tay vì chưa có số liệu để tự tính; nhập xong bảng tự cộng vào dòng tổng." tone="blue" icon={Mountain}>
          <div className="flex gap-2">
            {quantity("outM3", "Khối lượng (m³)")}
            {quantity("outTon", "Khối lượng (tấn)")}
          </div>
        </Section>
      )}
      <SignerSections signers={doc.signers} reviewers={doc.reviewers} onChange={edit} startNo={4} />
    </div>
  );
}

/**
 * Hai khối "Người ký" + "Ký nháy cuối trang" — chuẩn của báo cáo động, dùng chung cho báo cáo động / Băng tải / bảng và các tờ bảng tính
 * chưa có chỗ ký trong file mẫu (2026-12-22, chủ dự án: "tôi thấy nhiều biểu chưa có phần thêm ký đâu"). `startNo`: số thứ tự khối Người ký.
 */
export function SignerSections({ signers, reviewers, onChange, startNo }: { signers: SignerBlock[]; reviewers: Reviewer[]; onChange: (patch: { signers?: SignerBlock[]; reviewers?: Reviewer[] }) => void; startNo: number }) {
  const setSigner = (i: number, patch: Partial<SignerBlock>) => onChange({ signers: signers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const setReviewer = (i: number, patch: Partial<Reviewer>) => onChange({ reviewers: reviewers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  return (
    <>
        <Section title={`${startNo}. Người ký`} hint="Mỗi khối là một đơn vị ký. Đơn vị mình thì chọn từ danh sách tài khoản; công ty ngoài thì chỉ gõ tên người ký." tone="blue" icon={PenLine}>
          {signers.map((s, i) => (
            <div key={i} className="space-y-1.5 rounded-lg border border-slate-200 bg-slate-50/60 p-2.5">
              <div className="flex items-center gap-1">
                <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isOwnOrg(s.org) ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                  {isOwnOrg(s.org) ? "Đơn vị mình" : "Công ty ngoài"}
                </span>
                <span className="flex-1" />
                <button type="button" title="Bỏ người ký này" onClick={() => onChange({ signers: signers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
              <div className="flex items-center gap-1">
                <input id={`f-signer-${i}-org`} aria-label="Đơn vị ký" value={s.org} onChange={(e) => setSigner(i, { org: e.target.value })} className={`${FIELD} !mt-0 font-bold uppercase`} />
              </div>
              <textarea id={`f-signer-${i}-title`} aria-label="Chức danh" value={s.title} onChange={(e) => setSigner(i, { title: e.target.value })} rows={Math.max(1, s.title.split("\n").length)} className={`${FIELD} resize-y`} />
              {isOwnOrg(s.org) ? (
                <div data-field={`f-signer-${i}-name`}><SignerPicker name={s.name} onPick={(name, userId) => setSigner(i, { name, userId })} className={PICK} /></div>
              ) : (
                <input id={`f-signer-${i}-name`} aria-label="Tên người ký" value={s.name} onChange={(e) => setSigner(i, { name: e.target.value, userId: null })} placeholder="Gõ tên người ký (ví dụ: Nguyễn Văn A)" className={`${PICK} !border-orange-300 px-2.5 focus:!border-orange-500 focus:ring-2 focus:ring-orange-100`} />
              )}
            </div>
          ))}
          <div className="flex flex-wrap gap-2">
            <button type="button" className={`${addBtn} border-emerald-500 text-emerald-700 hover:bg-emerald-50`} onClick={() => onChange({ signers: [...signers, { org: OWN_ORG, title: "CHỨC DANH", name: "" }] })}>
              <Plus className="h-3.5 w-3.5" /> Thêm đơn vị mình
            </button>
            <button type="button" className={`${addBtn} border-orange-400 text-orange-700 hover:bg-orange-50`} onClick={() => onChange({ signers: [...signers, { org: OUTSIDE_ORG, title: "CHỨC DANH", name: "" }] })}>
              <Plus className="h-3.5 w-3.5" /> Thêm đơn vị ngoài
            </button>
          </div>
        </Section>
        <Section title={`${startNo + 1}. Ký nháy cuối trang`} hint="Các dòng chức danh nhỏ ở cuối tờ: người soát số liệu ký nháy." tone="blue" icon={Stamp}>
          {reviewers.map((p, i) => (
            <div key={i} className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-50/60 p-1.5">
              <UserRound className="h-4 w-4 shrink-0 text-slate-400" />
              <input id={`f-reviewer-${i}`} aria-label="Chức danh ký nháy" value={p.title} onChange={(e) => setReviewer(i, { title: e.target.value })} className={`${FIELD} !mt-0 flex-1`} />
              <div className="flex-1" data-field={`f-reviewer-${i}`}>
                <SignerPicker name={p.name} onPick={(name, userId) => setReviewer(i, { name, userId })} className={PICK} />
              </div>
              <button type="button" title="Bỏ dòng này" onClick={() => onChange({ reviewers: reviewers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
          ))}
          <button type="button" className={`${addBtn} border-blue-400 text-blue-700 hover:bg-blue-50`} onClick={() => onChange({ reviewers: [...reviewers, { title: `${reviewers.length + 2}. Chức danh`, name: "" }] })}>
            <Plus className="h-3.5 w-3.5" /> Thêm dòng ký nháy
          </button>
        </Section>
    </>
  );
}

/**
 * Hai khối "1. Tiêu đề báo cáo" + "2. Đầu trang" — chuẩn bố trí của báo cáo động, dùng chung cho mọi báo cáo có đầu trang sửa được
 * (Băng tải / bảng / báo cáo động, và các tờ bảng tính ĐKSX — 2026-12-22).
 */
export function HeadingSections({ texts, onChange, readOnly }: { texts: Record<TextKey, string>; onChange: (texts: Record<TextKey, string>) => void; readOnly?: boolean }) {
  const units = useUnits();
  const set = (key: TextKey, value: string) => onChange({ ...texts, [key]: value });
  const text = (key: TextKey, label: string, example?: string) => (
    <label className="block">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      {example && <span className="ml-1.5 text-xs font-normal italic text-slate-400">Ví dụ: {example}</span>}
      <textarea
        id={`f-${key}`}
        value={texts[key]}
        disabled={readOnly}
        onChange={(e) => set(key, e.target.value)}
        rows={Math.max(1, Math.ceil(texts[key].length / 44), texts[key].split("\n").length)}
        spellCheck={false}
        className={`${FIELD} resize-y`}
      />
    </label>
  );
  /** Đơn vị, phòng ban: chọn từ danh mục đơn vị, hiện theo TÊN (chữ đã lưu mà không còn trong danh mục vẫn giữ nguyên). */
  const unitPick = (key: TextKey, label: string) => {
    const cur = texts[key];
    const names = [...new Set(units.map((u) => u.name))];
    if (cur && !names.includes(cur)) names.unshift(cur);
    return (
      <label className="block">
        <span className="text-xs font-semibold text-slate-700">{label}</span>
        <select id={`f-${key}`} value={cur} disabled={readOnly} onChange={(e) => set(key, e.target.value)} className={FIELD}>
          <option value="">— Chọn đơn vị —</option>
          {names.map((n) => <option key={n} value={n}>{n}</option>)}
        </select>
      </label>
    );
  };
  return (
    <>
      <Section title="1. Tiêu đề báo cáo" hint="Dòng chữ lớn ở giữa tờ giấy, ngay dưới đầu trang." tone="blue" icon={FileText}>
        {text("title", "Tiêu đề báo cáo", "BÁO CÁO KHỐI LƯỢNG THỰC HIỆN")}
        {text("subtitle", "Nội dung báo cáo", "Khối lượng đất đá Tân Phú Xuân vận chuyển thuê cho Than Cao Sơn – TKV bằng băng tải tháng 12-2026")}
        {text("attach", "Đính kèm biên bản", "(Đính kèm biên bản số: ....../BB-TCS-KT ngày ...../...../2026)")}
      </Section>
      <Section title="2. Đầu trang" hint="Phần trên cùng của tờ: cơ quan, quốc hiệu, nơi và ngày lập." tone="blue" icon={Building2}>
        {text("leftTop", "Công ty")}
        {unitPick("leftOrg", "Đơn vị")}
        {text("rightTop", "Quốc hiệu")}
        {text("motto", "Tiêu ngữ")}
        {text("placeDate", "Địa chỉ, thời gian lập", "Cửa Ông, ngày 05 tháng 01 năm 2027")}
      </Section>
    </>
  );
}
