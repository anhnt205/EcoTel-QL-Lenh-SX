import { Snowflake } from "lucide-react";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { onViewportChange } from "@/hooks/useFitViewport";
import { FREEZE_KEY, applyFreeze, clearFreeze, isFreezeOn, parseFreeze, type FreezeSetting } from "./freezeLogic";

const ROW_OPTIONS: { value: string; label: string }[] = [
  { value: "0", label: "Không" },
  { value: "head", label: "Hàng tiêu đề bảng" },
  ...[1, 2, 3, 4, 5, 6, 8, 10].map((n) => ({ value: String(n), label: `${n} hàng đầu` })),
];
const COL_OPTIONS = [0, 1, 2, 3, 4, 5, 6, 8].map((n) => ({ value: String(n), label: n === 0 ? "Không" : `${n} cột đầu` }));

function load(): FreezeSetting {
  try {
    return parseFreeze(localStorage.getItem(FREEZE_KEY));
  } catch {
    return parseFreeze(null);
  }
}

/**
 * Khung bọc vùng xem báo cáo + thanh "Cố định: Hàng … Cột …" (2026-12-24, chủ dự án: "Tất cả báo cáo cho thêm lựa chọn chọn cố định cột và hàng
 * tiêu đề"). Lựa chọn nhớ trên máy này, dùng chung mọi báo cáo. Bảng vẽ lại (đổi tháng, tải số liệu, sửa chữ) thì tự gắn lại.
 */
export function FreezePanes({ children }: { children: ReactNode }) {
  const [setting, setSetting] = useState<FreezeSetting>(load);
  const root = useRef<HTMLDivElement>(null);

  const update = (next: FreezeSetting) => {
    setSetting(next);
    try {
      localStorage.setItem(FREEZE_KEY, JSON.stringify(next));
    } catch {
      /* chế độ riêng tư: chỉ nhớ trong phiên */
    }
  };

  useEffect(() => {
    const el = root.current;
    if (!el) return;
    if (!isFreezeOn(setting)) {
      clearFreeze(el);
      return;
    }
    let frame = 0;
    const run = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => applyFreeze(el, setting));
    };
    run();
    // chỉ theo dõi nội dung (thêm/bớt ô, đổi chữ) — không theo dõi thuộc tính, vì chính việc gắn sticky đổi thuộc tính
    const mo = new MutationObserver(run);
    mo.observe(el, { childList: true, subtree: true, characterData: true });
    const ro = new ResizeObserver(run);
    ro.observe(el);
    const offViewport = onViewportChange(run, false); // khung cuộn cao vừa màn hình: đổi cỡ cửa sổ thì tính lại
    return () => {
      cancelAnimationFrame(frame);
      mo.disconnect();
      ro.disconnect();
      offViewport();
      clearFreeze(el);
    };
  }, [setting]);

  const on = isFreezeOn(setting);
  return (
    <div className="min-w-0">
      <div data-no-print className={`mb-2 flex flex-wrap items-center gap-2 rounded-lg border px-3 py-1.5 text-xs shadow-sm ${on ? "border-blue-200 bg-blue-50" : "border-slate-200 bg-white"}`}>
        <Snowflake className={`h-4 w-4 ${on ? "text-blue-600" : "text-slate-400"}`} />
        <span className="font-semibold text-slate-700">Cố định</span>
        <label className="flex items-center gap-1 text-slate-600">
          Hàng
          <select
            aria-label="Cố định hàng"
            value={String(setting.rows)}
            onChange={(e) => update({ ...setting, rows: e.target.value === "head" ? "head" : Number(e.target.value) })}
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs"
          >
            {ROW_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        <label className="flex items-center gap-1 text-slate-600">
          Cột
          <select
            aria-label="Cố định cột"
            value={String(setting.cols)}
            onChange={(e) => update({ ...setting, cols: Number(e.target.value) })}
            className="h-7 rounded border border-slate-300 bg-white px-1.5 text-xs"
          >
            {COL_OPTIONS.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
          </select>
        </label>
        {on && <span className="text-slate-500">Cuộn trong khung báo cáo để xem phần còn lại.</span>}
      </div>
      <div ref={root} className="min-w-0">{children}</div>
    </div>
  );
}
