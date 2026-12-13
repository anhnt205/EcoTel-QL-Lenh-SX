import { useEffect, useRef, useState } from "react";
import { ChevronDown } from "lucide-react";
import { colKeys, DEFAULT_LAYOUT, matchKey, mergeLayout, type ChiTieuSheet, type ColDef } from "./chiTieuLogic";
import { input, optionsForBy, useUnits } from "./chiTieuControls";
import type { ConveyorDoc } from "./conveyorLogic";

/** Ô chọn nhiều giá trị dạng combo box (bấm mở danh sách có ô tích) — các giá trị đã chọn được GOM vào cùng một cột. */
function MultiCombo({ options, isOn, onToggle, summary }: { options: { value: string; label: string }[]; isOn: (value: string) => boolean; onToggle: (value: string, on: boolean) => void; summary: string }) {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);
  const shown = options.filter((o) => o.label.toLowerCase().includes(q.trim().toLowerCase()));
  return (
    <div ref={box} className="relative min-w-0 flex-1">
      <button type="button" aria-label="Chọn đơn vị gom vào cột" onClick={() => setOpen(!open)} className="flex h-7 w-full items-center gap-1 rounded border bg-white px-1.5 text-left text-xs">
        <span className="min-w-0 flex-1 truncate">{summary}</span>
        <ChevronDown className="h-3.5 w-3.5 shrink-0 text-slate-500" />
      </button>
      {open && (
        <div className="absolute left-0 top-8 z-30 w-64 rounded border bg-white p-1 shadow-lg">
          <input autoFocus className={`${input} mb-1 w-full`} placeholder="Tìm…" value={q} onChange={(e) => setQ(e.target.value)} />
          <div className="max-h-56 overflow-y-auto">
            {shown.length === 0 && <div className="px-2 py-1 text-xs text-gray-400">Không có giá trị nào</div>}
            {shown.map((o) => (
              <label key={o.value} className="flex cursor-pointer items-center gap-1.5 rounded px-1.5 py-0.5 text-xs hover:bg-slate-100">
                <input type="checkbox" checked={isOn(o.value)} onChange={(e) => onToggle(o.value, e.target.checked)} />
                <span className="truncate">{o.label}</span>
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

/** Báo cáo Chỉ tiêu (mẫu bảng cố định): chỉ chọn đơn vị (phòng ban) gom vào từng cột. */
export default function ChiTieuLayoutForm({ doc, edit, sheet }: { doc: ConveyorDoc; edit: (patch: Partial<ConveyorDoc>) => void; sheet: ChiTieuSheet }) {
  const layout = mergeLayout(doc.layout, doc.rules);
  const units = useUnits();
  const setCol = (gid: string, cid: string, patch: Partial<ColDef>) =>
    edit({ layout: { ...layout, groups: layout.groups.map((g) => (g.id === gid ? { ...g, cols: g.cols.map((c) => (c.id === cid ? { ...c, ...patch } : c)) } : g)) } });

  return (
    <div className="mt-3 space-y-2 border-t pt-3" data-testid="chitieu-layout">
      <div className="flex items-center gap-2">
        <h3 className="text-sm font-bold text-slate-800">Đơn vị của từng cột</h3>
        <button type="button" className="ml-auto rounded border px-2 py-0.5 text-xs text-slate-700 hover:bg-slate-50" onClick={() => edit({ layout: DEFAULT_LAYOUT })}>
          Về mẫu gốc
        </button>
      </div>
      <p className="text-xs text-gray-500">Mẫu bảng đã cố định theo biểu mẫu; chỉ cần chọn đơn vị (phòng ban) gom vào từng cột.</p>
      {layout.groups.map((g) => (
        <div key={g.id} className="space-y-1 rounded border border-slate-200 bg-slate-50 p-1.5" data-testid={`group-${g.id}`}>
          <div className="text-xs font-bold text-slate-700">{g.label}</div>
          {g.cols.map((c) => {
            const opts = optionsForBy(g.by, units, sheet);
            const have = new Set(colKeys(g, c));
            const isOn = (v: string) => have.has(matchKey(g.by, v));
            const chosen = opts.filter((o) => isOn(o.value));
            const tokens = c.match.split(",").map((x) => x.trim()).filter(Boolean);
            return (
              <div key={c.id} className="flex items-center gap-1">
                <span className="w-20 shrink-0 truncate text-xs font-semibold" title={c.label}>{c.label}</span>
                <MultiCombo
                  options={opts}
                  isOn={isOn}
                  summary={chosen.length ? chosen.map((o) => o.value).join(", ") : tokens.length ? tokens.join(", ") : `(khớp theo tên cột "${c.label}")`}
                  onToggle={(v, on) => {
                    // giữ các mã tự gõ không thuộc danh sách; thêm/bỏ giá trị vừa tích
                    const keep = tokens.filter((t) => !opts.some((o) => matchKey(g.by, o.value) === matchKey(g.by, t)));
                    const picked = chosen.map((o) => o.value).filter((x) => matchKey(g.by, x) !== matchKey(g.by, v));
                    setCol(g.id, c.id, { match: [...keep, ...picked, ...(on ? [v] : [])].join(", ") });
                  }}
                />
              </div>
            );
          })}
        </div>
      ))}
    </div>
  );
}
