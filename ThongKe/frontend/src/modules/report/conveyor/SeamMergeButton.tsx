import { Check, Layers, Plus, Trash2 } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { autoMergeName, type SeamMerge } from "./conveyorLogic";

/**
 * Nút "Gộp nhóm vỉa" (2026-12-12, chủ dự án: "phải cho chọn nhóm vỉa để gộp"): mở khung chọn những nhóm vỉa nào gộp thành một dòng,
 * đặt tên dòng gộp (để trống = tự đặt "CỤM VỈA …"), tạo được nhiều nhóm gộp. Nhóm gộp cần từ 2 vỉa trở lên mới có tác dụng.
 */
export default function SeamMergeButton({ seams, merges, onChange }: { seams: string[]; merges: SeamMerge[]; onChange: (next: SeamMerge[]) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  const active = merges.filter((m) => m.members.length >= 2).length;
  const update = (i: number, patch: Partial<SeamMerge>) => onChange(merges.map((m, k) => (k === i ? { ...m, ...patch } : m)));
  /** Tick một vỉa vào nhóm i: vỉa đó rời khỏi nhóm khác (mỗi vỉa chỉ nằm ở một nhóm gộp). */
  const toggle = (i: number, seam: string) => {
    const inGroup = merges[i].members.includes(seam);
    onChange(
      merges.map((m, k) => {
        if (k === i) return { ...m, members: inGroup ? m.members.filter((x) => x !== seam) : [...m.members, seam] };
        return inGroup ? m : { ...m, members: m.members.filter((x) => x !== seam) };
      }),
    );
  };
  const sortBySeams = (list: string[]) => [...list].sort((a, b) => seams.indexOf(a) - seams.indexOf(b));

  return (
    <div ref={box} className="relative">
      <button
        type="button"
        onClick={() => {
          // mở lần đầu: có sẵn một nhóm gộp trống để tick luôn
          if (!open && merges.length === 0) onChange([{ name: "", members: [] }]);
          setOpen((v) => !v);
        }}
        aria-pressed={active > 0}
        title="Chọn những nhóm vỉa gộp thành một dòng"
        className={`flex h-8 items-center gap-1.5 rounded-md border px-2.5 text-sm font-medium shadow-sm ${active > 0 ? "border-blue-600 bg-blue-600 text-white hover:bg-blue-700" : "border-slate-300 bg-white text-slate-700 hover:bg-slate-50"}`}
      >
        <Layers className="h-4 w-4" /> Gộp nhóm vỉa{active > 0 ? ` (${active})` : ""}
      </button>
      {open && (
        <div className="absolute left-0 top-full z-30 mt-1 w-80 rounded-lg border border-slate-200 bg-white p-2 shadow-lg">
          <div className="mb-2 px-1 text-xs text-slate-500">Tick các nhóm vỉa muốn gộp thành một dòng (từ 2 vỉa trở lên).</div>
          <div className="max-h-[420px] space-y-2 overflow-y-auto">
            {merges.length === 0 && <div className="px-2 py-3 text-center text-xs text-slate-400">Chưa có nhóm gộp. Bấm "Thêm nhóm gộp".</div>}
            {merges.map((m, i) => {
              const members = sortBySeams(m.members);
              return (
                <div key={i} className="rounded-md border border-slate-200 p-2">
                  <div className="mb-1 flex items-center gap-1.5">
                    <input
                      value={m.name}
                      onChange={(e) => update(i, { name: e.target.value })}
                      placeholder={members.length >= 2 ? autoMergeName(members) : "Tên dòng gộp (tự đặt nếu để trống)"}
                      className="h-8 min-w-0 flex-1 rounded border border-slate-300 px-2 text-sm outline-none focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
                    />
                    <button type="button" onClick={() => onChange(merges.filter((_, k) => k !== i))} className="rounded p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600" title="Xóa nhóm gộp này">
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                  {seams.length === 0 && <div className="px-1 py-1 text-xs text-slate-400">Chưa có nhóm vỉa nào có số liệu.</div>}
                  <div className="max-h-48 overflow-y-auto">
                    {seams.map((s) => {
                      const on = m.members.includes(s);
                      const elsewhere = !on && merges.some((o, k) => k !== i && o.members.includes(s));
                      return (
                        <button key={s} type="button" onClick={() => toggle(i, s)} className="flex w-full items-center gap-2 rounded px-1.5 py-1 text-left text-sm hover:bg-slate-50">
                          <span className={`flex h-4 w-4 shrink-0 items-center justify-center rounded border ${on ? "border-blue-600 bg-blue-600 text-white" : "border-slate-300 bg-white"}`}>{on && <Check className="h-3 w-3" />}</span>
                          <span className="flex-1">{s}</span>
                          {elsewhere && <span className="text-[11px] text-amber-600">đang ở nhóm khác</span>}
                        </button>
                      );
                    })}
                  </div>
                  {m.members.length === 1 && <div className="px-1 pt-1 text-[11px] text-amber-600">Cần chọn ít nhất 2 vỉa thì mới gộp.</div>}
                </div>
              );
            })}
          </div>
          <div className="mt-2 flex items-center justify-between gap-2 border-t pt-2 text-xs">
            <button type="button" onClick={() => onChange([...merges, { name: "", members: [] }])} className="flex items-center gap-1 font-semibold text-blue-700 hover:underline">
              <Plus className="h-3.5 w-3.5" /> Thêm nhóm gộp
            </button>
            {merges.length > 0 && (
              <button type="button" onClick={() => onChange([])} className="font-semibold text-slate-500 hover:underline">
                Bỏ gộp tất cả
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
