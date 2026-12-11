import { Building2, FileText, Mountain, PenLine, Plus, Stamp, Trash2, UserRound, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import type { ConveyorDoc, Reviewer, SignerBlock, TextKey } from "./conveyorLogic";
import SignerPicker from "./SignerPicker";

const FIELD = "mt-0.5 w-full rounded-md border border-slate-300 bg-white px-2.5 py-1.5 text-sm text-slate-800 shadow-sm outline-none transition placeholder:text-slate-400 hover:border-slate-400 focus:border-blue-500 focus:ring-2 focus:ring-blue-100";
const PICK = "mt-0.5 w-full !border !border-solid !border-slate-300 bg-white py-1.5 text-left text-sm shadow-sm";

type Tone = "blue" | "slate" | "amber" | "emerald" | "violet";
// Tailwind cần thấy nguyên chuỗi class nên liệt kê đủ từng màu, không ghép chuỗi.
const TONES: Record<Tone, { card: string; head: string; icon: string }> = {
  blue: { card: "border-blue-200 bg-blue-50/40", head: "bg-blue-600 text-white", icon: "bg-white/20" },
  slate: { card: "border-slate-200 bg-slate-50/60", head: "bg-slate-600 text-white", icon: "bg-white/20" },
  amber: { card: "border-amber-200 bg-amber-50/50", head: "bg-amber-500 text-white", icon: "bg-white/25" },
  emerald: { card: "border-emerald-200 bg-emerald-50/40", head: "bg-emerald-600 text-white", icon: "bg-white/20" },
  violet: { card: "border-violet-200 bg-violet-50/40", head: "bg-violet-600 text-white", icon: "bg-white/20" },
};

/** Một khối nhập: thanh tiêu đề màu + biểu tượng + dòng giải thích ngắn "khối này để làm gì". */
function Section({ title, hint, tone, icon: Icon, children }: { title: string; hint: string; tone: Tone; icon: LucideIcon; children: ReactNode }) {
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
const isOwnOrg = (org: string) =>
  org.normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/đ/gi, "d").toLowerCase().includes("cao son");

/** Khung nhập bên trái — mỗi ô đổi tới đâu, tờ xem trước bên phải đổi tới đó. */
export default function ConveyorForm({ doc, edit, hasData }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; hasData: boolean }) {
  const setSigner = (i: number, patch: Partial<SignerBlock>) => edit({ signers: doc.signers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const setReviewer = (i: number, patch: Partial<Reviewer>) => edit({ reviewers: doc.reviewers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });

  const text = (key: TextKey, label: string) => (
    <label className="block">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <textarea
        id={`f-${key}`}
        value={doc.texts[key]}
        onChange={(e) => edit({ texts: { ...doc.texts, [key]: e.target.value } })}
        rows={Math.max(1, Math.ceil(doc.texts[key].length / 44), doc.texts[key].split("\n").length)}
        spellCheck={false}
        className={`${FIELD} resize-y`}
      />
    </label>
  );
  const quantity = (key: "outM3" | "outTon", label: string) => (
    <label className="block flex-1">
      <span className="text-xs font-semibold text-slate-700">{label}</span>
      <input id={`f-${key}`} value={doc[key]} onChange={(e) => edit({ [key]: e.target.value })} inputMode="decimal" className={`${FIELD} text-right`} />
    </label>
  );

  return (
    <div className="space-y-3">
      <Section title="1. Tiêu đề báo cáo" hint="Dòng chữ lớn ở giữa tờ giấy, ngay dưới đầu trang." tone="blue" icon={FileText}>
        {text("title", "Tên báo cáo")}
        {text("subtitle", "Nội dung")}
        {text("attach", "Kèm theo biên bản")}
        <p className="rounded-md bg-blue-100/70 px-2 py-1 text-xs text-blue-800">Mẹo: viết <b>{"{thang}"}</b> và <b>{"{nam}"}</b> để tự đổi theo tháng đang chọn.</p>
      </Section>
      <Section title="2. Đầu trang" hint="Phần trên cùng của tờ: cơ quan, quốc hiệu, nơi và ngày lập." tone="slate" icon={Building2}>
        {text("leftTop", "Cơ quan chủ quản")}
        {text("leftOrg", "Đơn vị")}
        {text("rightTop", "Quốc hiệu")}
        {text("motto", "Tiêu ngữ")}
        {text("placeDate", "Nơi, ngày lập")}
      </Section>
      {hasData && (
        <Section title="3. Đá xúc ra khỏi bunke (cột 8, 9)" hint="Hai số này nhập tay vì chưa có số liệu để tự tính; nhập xong bảng tự cộng vào dòng tổng." tone="amber" icon={Mountain}>
          <div className="flex gap-2">
            {quantity("outM3", "Khối lượng (m³)")}
            {quantity("outTon", "Khối lượng (tấn)")}
          </div>
        </Section>
      )}
      <Section title="4. Người ký" hint="Mỗi khối là một đơn vị ký. Đơn vị mình thì chọn từ danh sách tài khoản; công ty ngoài thì chỉ gõ tên người ký." tone="emerald" icon={PenLine}>
        {doc.signers.map((s, i) => (
          <div key={i} className="space-y-1.5 rounded-lg border border-emerald-200 bg-white p-2.5 shadow-sm">
            <div className="flex items-center gap-1">
              <span className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-bold ${isOwnOrg(s.org) ? "bg-emerald-100 text-emerald-800" : "bg-orange-100 text-orange-800"}`}>
                {isOwnOrg(s.org) ? "Đơn vị mình" : "Công ty ngoài"}
              </span>
              <span className="flex-1" />
              <button type="button" title="Bỏ người ký này" onClick={() => edit({ signers: doc.signers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <div className="flex items-center gap-1">
              <input id={`f-signer-${i}-org`} aria-label="Đơn vị ký" value={s.org} onChange={(e) => setSigner(i, { org: e.target.value })} className={`${FIELD} !mt-0 font-bold uppercase`} />
            </div>
            <textarea id={`f-signer-${i}-title`} aria-label="Chức danh" value={s.title} onChange={(e) => setSigner(i, { title: e.target.value })} rows={Math.max(1, s.title.split("\n").length)} className={`${FIELD} resize-y`} />
            {isOwnOrg(s.org) ? (
              <SignerPicker name={s.name} onPick={(name, userId) => setSigner(i, { name, userId })} className={PICK} />
            ) : (
              <input id={`f-signer-${i}-name`} aria-label="Tên người ký" value={s.name} onChange={(e) => setSigner(i, { name: e.target.value, userId: null })} placeholder="Gõ tên người ký (ví dụ: Nguyễn Văn A)" className={`${PICK} !border-orange-300 px-2.5 focus:!border-orange-500 focus:ring-2 focus:ring-orange-100`} />
            )}
          </div>
        ))}
        <button type="button" className={`${addBtn} border-emerald-400 text-emerald-700 hover:bg-emerald-50`} onClick={() => edit({ signers: [...doc.signers, { org: "ĐƠN VỊ", title: "CHỨC DANH", name: "" }] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm người ký
        </button>
      </Section>
      <Section title="5. Ký nháy cuối trang" hint="Các dòng chức danh nhỏ ở cuối tờ: người soát số liệu ký nháy." tone="violet" icon={Stamp}>
        {doc.reviewers.map((p, i) => (
          <div key={i} className="flex items-center gap-1 rounded-lg border border-violet-200 bg-white p-1.5 shadow-sm">
            <UserRound className="h-4 w-4 shrink-0 text-violet-400" />
            <input id={`f-reviewer-${i}`} aria-label="Chức danh ký nháy" value={p.title} onChange={(e) => setReviewer(i, { title: e.target.value })} className={`${FIELD} !mt-0 flex-1`} />
            <div className="flex-1">
              <SignerPicker name={p.name} onPick={(name, userId) => setReviewer(i, { name, userId })} className={PICK} />
            </div>
            <button type="button" title="Bỏ dòng này" onClick={() => edit({ reviewers: doc.reviewers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button type="button" className={`${addBtn} border-violet-400 text-violet-700 hover:bg-violet-50`} onClick={() => edit({ reviewers: [...doc.reviewers, { title: `${doc.reviewers.length + 2}. Chức danh`, name: "" }] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm dòng ký nháy
        </button>
      </Section>
    </div>
  );
}
