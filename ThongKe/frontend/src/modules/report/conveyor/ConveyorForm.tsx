import { Plus, Trash2 } from "lucide-react";
import type { ReactNode } from "react";
import type { ConveyorDoc, Reviewer, SignerBlock, TextKey } from "./conveyorLogic";
import SignerPicker from "./SignerPicker";

const FIELD = "w-full rounded border border-gray-300 bg-white px-2 py-1 text-sm outline-none focus:border-blue-500 focus:ring-1 focus:ring-blue-500";
const PICK = "w-full !border !border-solid !border-gray-300 bg-white py-1 text-left text-sm";

function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="space-y-2 border-b pb-3 last:border-0">
      <h2 className="text-xs font-bold uppercase text-gray-500">{title}</h2>
      {children}
    </section>
  );
}

/** Khung nhập bên trái — mỗi ô đổi tới đâu, tờ xem trước bên phải đổi tới đó. */
export default function ConveyorForm({ doc, edit, hasData }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; hasData: boolean }) {
  const setSigner = (i: number, patch: Partial<SignerBlock>) => edit({ signers: doc.signers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });
  const setReviewer = (i: number, patch: Partial<Reviewer>) => edit({ reviewers: doc.reviewers.map((s, n) => (n === i ? { ...s, ...patch } : s)) });

  const text = (key: TextKey, label: string) => (
    <label className="block">
      <span className="text-xs text-gray-600">{label}</span>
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
      <span className="text-xs text-gray-600">{label}</span>
      <input id={`f-${key}`} value={doc[key]} onChange={(e) => edit({ [key]: e.target.value })} inputMode="decimal" className={`${FIELD} text-right`} />
    </label>
  );

  return (
    <div className="space-y-3">
      <Section title="Tiêu đề báo cáo">
        {text("title", "Tên báo cáo")}
        {text("subtitle", "Nội dung")}
        {text("attach", "Kèm theo biên bản")}
        <p className="text-xs text-gray-500">Viết {"{thang}"}, {"{nam}"} để tự đổi theo tháng đang chọn.</p>
      </Section>
      <Section title="Đầu trang">
        {text("leftTop", "Cơ quan chủ quản")}
        {text("leftOrg", "Đơn vị")}
        {text("rightTop", "Quốc hiệu")}
        {text("motto", "Tiêu ngữ")}
        {text("placeDate", "Nơi, ngày lập")}
      </Section>
      {hasData && (
        <Section title="Đá xúc ra khỏi bunke (cột 8, 9)">
          <div className="flex gap-2">
            {quantity("outM3", "Khối lượng (m³)")}
            {quantity("outTon", "Khối lượng (tấn)")}
          </div>
        </Section>
      )}
      <Section title="Người ký">
        {doc.signers.map((s, i) => (
          <div key={i} className="space-y-1 rounded border bg-gray-50 p-2">
            <div className="flex items-center gap-1">
              <input id={`f-signer-${i}-org`} aria-label="Đơn vị ký" value={s.org} onChange={(e) => setSigner(i, { org: e.target.value })} className={`${FIELD} font-semibold`} />
              <button type="button" title="Bỏ người ký này" onClick={() => edit({ signers: doc.signers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
                <Trash2 className="h-4 w-4" />
              </button>
            </div>
            <textarea id={`f-signer-${i}-title`} aria-label="Chức danh" value={s.title} onChange={(e) => setSigner(i, { title: e.target.value })} rows={Math.max(1, s.title.split("\n").length)} className={`${FIELD} resize-y`} />
            <SignerPicker name={s.name} onPick={(name, userId) => setSigner(i, { name, userId })} className={PICK} />
          </div>
        ))}
        <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline" onClick={() => edit({ signers: [...doc.signers, { org: "ĐƠN VỊ", title: "CHỨC DANH", name: "" }] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm người ký
        </button>
      </Section>
      <Section title="Ký nháy cuối trang">
        {doc.reviewers.map((p, i) => (
          <div key={i} className="flex items-center gap-1">
            <input id={`f-reviewer-${i}`} aria-label="Chức danh ký nháy" value={p.title} onChange={(e) => setReviewer(i, { title: e.target.value })} className={`${FIELD} flex-1`} />
            <div className="flex-1">
              <SignerPicker name={p.name} onPick={(name, userId) => setReviewer(i, { name, userId })} className={PICK} />
            </div>
            <button type="button" title="Bỏ dòng này" onClick={() => edit({ reviewers: doc.reviewers.filter((_, n) => n !== i) })} className="rounded p-1 text-red-500 hover:bg-red-50">
              <Trash2 className="h-4 w-4" />
            </button>
          </div>
        ))}
        <button type="button" className="inline-flex items-center gap-1 text-xs text-blue-700 hover:underline" onClick={() => edit({ reviewers: [...doc.reviewers, { title: `${doc.reviewers.length + 2}. Chức danh`, name: "" }] })}>
          <Plus className="h-3.5 w-3.5" /> Thêm dòng ký nháy
        </button>
      </Section>
    </div>
  );
}
