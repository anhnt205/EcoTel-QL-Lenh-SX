import { useCallback, useEffect, useRef, useState } from "react";
import { Rows3, RotateCcw } from "lucide-react";
import { GlobalLayoutControls } from "@/components/table/GlobalLayoutControls";
import { setGlobalTableLayout, useGlobalTableLayout } from "@/lib/tableGlobalLayout";

/**
 * ĐIỀU CHỈNH ĐỘ RỘNG CỘT + CHIỀU CAO HÀNG cho bảng nhập nhiều dòng (form Tạo mới Vận tải/Khai thác, Nhiên liệu Khai thác) —
 * 2026-12-09, chủ dự án: "rà soát tất cả biểu tạo mới phải đủ: lọc từng cột, sao chép cột/hàng, ô điều chỉnh hàng/cột, hiển thị cột".
 * Tương đương `useTableLayout` + `ColResizer` + `TableLayoutButton` của Danh mục nhưng KHÔNG đụng tới thứ tự cột / ẩn cột / dán
 * Excel: chỉ ghi đè bề rộng (px) của từng cột theo khoá cột, nhớ theo máy (localStorage), không lưu lên máy chủ.
 *  - Kéo mép phải ô tiêu đề cột đổi độ rộng; nhấp đúp = về độ rộng mặc định của cột đó.
 *  - Nút "Hiển thị bảng": chiều cao hàng Gọn / Vừa / Rộng (chỉ đổi CSS của bảng, không vẽ lại từng dòng) + khôi phục độ rộng.
 */
export const FLAT_MIN_COL_W = 50;
export const FLAT_MAX_COL_W = 720;
const clamp = (n: number) => Math.max(FLAT_MIN_COL_W, Math.min(FLAT_MAX_COL_W, Math.round(n)));

const readJson = <T,>(key: string, fallback: T): T => {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : fallback;
  } catch {
    return fallback;
  }
};
const writeJson = (key: string, v: unknown) => {
  try {
    localStorage.setItem(key, JSON.stringify(v));
  } catch {
    /* không lưu được thì vẫn dùng trong phiên */
  }
};

export type FlatColPreset = "fit" | "compact" | "wide" | "equal";

/** Bề rộng của một cột theo kiểu cột chọn nhanh — cùng 4 kiểu với "Hiển thị bảng" của bảng ngoài (Vừa nội dung / Gọn / Rộng / Chia đều). */
export const presetWidth = (preset: FlatColPreset, def: number): number =>
  preset === "compact" ? Math.max(FLAT_MIN_COL_W, Math.round(def * 0.8)) : preset === "wide" ? Math.round(def * 1.3 + 20) : preset === "equal" ? 140 : def;

export type FlatColumnWidths = {
  /** độ rộng hiển thị của cột: bản người dùng đã kéo (hoặc theo kiểu cột đang chọn), × cỡ cột chung của mọi bảng (thanh "Kéo cỡ cột") */
  widthOf: (key: string, def: number) => number;
  /** có độ rộng khác mặc định (cột đã kéo, kiểu cột khác "Vừa nội dung" hoặc cỡ cột chung ≠ 100%) → bảng dùng độ rộng cố định */
  custom: boolean;
  /** kiểu cột đang áp (theo cài đặt chung nếu bật "Áp dụng cho tất cả bảng") */
  colPreset: FlatColPreset;
  setColPreset: (p: FlatColPreset) => void;
  /** đặt độ rộng HIỂN THỊ của một cột (đã gồm cỡ cột chung; lưu quy ngược về bề rộng gốc) */
  setWidth: (key: string, w: number) => void;
  /** về độ rộng mặc định của một cột */
  clear: (key: string) => void;
  /** khôi phục: bỏ mọi cột đã kéo + kiểu cột về "Vừa nội dung" */
  reset: () => void;
  startResize: (key: string, currentW: number, e: React.MouseEvent) => void;
};

export function useFlatColumnWidths(storageKey: string): FlatColumnWidths {
  const g = useGlobalTableLayout();
  const scaleRef = useRef(g.scale);
  scaleRef.current = g.scale;
  const [widths, setWidths] = useState<Record<string, number>>(() => {
    const v = readJson<Record<string, unknown>>(storageKey, {});
    const out: Record<string, number> = {};
    for (const [k, w] of Object.entries(v && typeof v === "object" ? v : {})) if (typeof w === "number" && Number.isFinite(w)) out[k] = clamp(w);
    return out;
  });
  const [ownPreset, setOwnPreset] = useState<FlatColPreset>(() => {
    const v = readJson<string>(`${storageKey}.preset`, "fit");
    return v === "compact" || v === "wide" || v === "equal" ? v : "fit";
  });
  const first = useRef(true);
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    writeJson(storageKey, widths);
  }, [widths, storageKey]);
  useEffect(() => writeJson(`${storageKey}.preset`, ownPreset), [ownPreset, storageKey]);
  const colPreset: FlatColPreset = g.applyAll ? g.colPreset : ownPreset;

  // hiển thị = gốc × cỡ cột chung; mọi chỉnh sửa (kéo cột, thanh trượt) được quy ngược về bề rộng gốc (trong setWidth)
  const setWidth = useCallback((key: string, w: number) => setWidths((p) => ({ ...p, [key]: clamp(Math.round((w * 100) / scaleRef.current)) })), []);
  const clear = useCallback(
    (key: string) =>
      setWidths((p) => {
        if (!(key in p)) return p;
        const n = { ...p };
        delete n[key];
        return n;
      }),
    [],
  );
  // đổi kiểu cột thì bỏ các cột đã kéo (giống bảng ngoài: chọn kiểu = áp cho mọi cột)
  const setColPreset = useCallback(
    (p: FlatColPreset) => {
      setOwnPreset(p);
      setWidths({});
      if (g.applyAll) setGlobalTableLayout({ colPreset: p });
    },
    [g.applyAll],
  );
  const reset = useCallback(() => {
    setWidths({});
    setOwnPreset("fit");
    if (g.applyAll) setGlobalTableLayout({ colPreset: "fit" });
  }, [g.applyAll]);
  const startResize = useCallback(
    (key: string, currentW: number, e: React.MouseEvent) => {
      e.preventDefault(); // không để tiêu đề (đang kéo-thả đổi thứ tự cột) bắt đầu kéo
      e.stopPropagation();
      const startX = e.clientX;
      document.body.style.cursor = "col-resize";
      document.body.style.userSelect = "none";
      const move = (ev: MouseEvent) => setWidth(key, currentW + ev.clientX - startX);
      const up = () => {
        document.removeEventListener("mousemove", move);
        document.removeEventListener("mouseup", up);
        document.body.style.cursor = "";
        document.body.style.userSelect = "";
      };
      document.addEventListener("mousemove", move);
      document.addEventListener("mouseup", up);
    },
    [setWidth],
  );
  return {
    widthOf: (key, def) => Math.max(FLAT_MIN_COL_W, Math.round(((widths[key] ?? presetWidth(colPreset, def)) * g.scale) / 100)),
    custom: Object.keys(widths).length > 0 || colPreset !== "fit" || g.scale !== 100,
    colPreset,
    setColPreset,
    setWidth,
    clear,
    reset,
    startResize,
  };
}

export type FlatRowDensity = "compact" | "normal" | "tall";

export function useFlatRowDensity(storageKey: string) {
  const g = useGlobalTableLayout();
  const [own, setOwn] = useState<FlatRowDensity>(() => {
    const v = readJson<string>(storageKey, "normal");
    return v === "compact" || v === "tall" ? v : "normal";
  });
  const setDensity = useCallback(
    (d: FlatRowDensity) => {
      setOwn(d);
      writeJson(storageKey, d);
      if (g.applyAll) setGlobalTableLayout({ rowPreset: d });
    },
    [storageKey, g.applyAll],
  );
  // "Áp dụng cho tất cả bảng" bật thì chiều cao hàng theo cài đặt chung
  return [g.applyAll ? g.rowPreset : own, setDensity] as const;
}

/** Class gắn lên <table> để áp chiều cao hàng (CSS ở `FlatLayoutStyle`). */
export const flatDensityClass = (d: FlatRowDensity) => (d === "normal" ? "" : `tkflat-rows-${d}`);

/** Một lần cho mỗi form: CSS chiều cao hàng — chỉ ô nhập/ô chọn/ô tự tính ở thân bảng, không đụng ô tích. */
export function FlatLayoutStyle() {
  return (
    <style>{`
.tkflat-rows-compact tbody td{padding-top:1px!important;padding-bottom:1px!important}
.tkflat-rows-compact tbody td input:not([type=checkbox]),.tkflat-rows-compact tbody td select,.tkflat-rows-compact tbody td div.h-8{height:24px!important;min-height:0!important}
.tkflat-rows-tall tbody td{padding-top:6px!important;padding-bottom:6px!important}
.tkflat-rows-tall tbody td input:not([type=checkbox]),.tkflat-rows-tall tbody td select,.tkflat-rows-tall tbody td div.h-8{height:44px!important}
`}</style>
  );
}

/** Tay nắm kéo ở mép phải ô tiêu đề (th phải có `relative`). */
export function FlatColResizer({ colKey, width, layout }: { colKey: string; width: number; layout: FlatColumnWidths }) {
  return (
    <span
      role="separator"
      aria-orientation="vertical"
      draggable={false}
      title="Kéo để đổi độ rộng cột — nhấp đúp để về độ rộng mặc định"
      onMouseDown={(e) => layout.startResize(colKey, width, e)}
      onClick={(e) => e.stopPropagation()}
      onDragStart={(e) => {
        e.preventDefault();
        e.stopPropagation();
      }}
      onDoubleClick={(e) => {
        e.stopPropagation();
        layout.clear(colKey);
      }}
      className="absolute right-0 top-0 z-10 h-full w-1.5 cursor-col-resize hover:bg-blue-400/60"
    />
  );
}

/**
 * Nút "Hiển thị bảng" — CÙNG nội dung với hộp "Hiển thị bảng" của bảng ngoài (2026-12-10, chủ dự án: "ô điều chỉnh kích thước hàng/cột
 * cũng không giống ở bảng bên ngoài, đồng bộ lại đi"): Tất cả bảng (áp cho mọi bảng + kéo cỡ cột chung) · Độ rộng cột (Vừa nội dung /
 * Gọn / Rộng / Chia đều) · Chiều cao hàng (Gọn / Vừa / Rộng) · Độ rộng từng cột (thanh trượt) · Khôi phục mặc định / Xong.
 * Hộp `absolute` ngay dưới nút (trong hộp thoại Radix không dùng fixed/portal).
 */
export function FlatLayoutButton({
  density,
  onDensity,
  colW,
  columns,
}: {
  density: FlatRowDensity;
  onDensity: (d: FlatRowDensity) => void;
  colW: FlatColumnWidths;
  /** các cột đang hiện (khoá, tên, độ rộng mặc định) cho thanh trượt từng cột */
  columns: { key: string; label: string; w: number }[];
}) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation(); // Esc chỉ đóng hộp này, không đóng cả hộp thoại nhập liệu
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", onKey, true);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", onKey, true);
    };
  }, [open]);
  const chip = (on: boolean) =>
    `h-7 rounded border px-3 text-xs ${on ? "border-blue-600 bg-blue-600 font-semibold text-white" : "border-gray-300 text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800"}`;
  const sec = "mb-1 mt-3 text-xs font-semibold text-[#70819d]";
  return (
    <div ref={wrapRef} className="relative inline-flex">
      <button
        type="button"
        title="Hiển thị bảng: độ rộng cột, chiều cao hàng"
        aria-label="Hiển thị bảng"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className={`inline-flex h-8 w-8 items-center justify-center rounded-md border bg-white dark:bg-gray-900 ${
          open ? "border-blue-500 text-blue-700 ring-2 ring-blue-100" : "border-blue-200 text-blue-700 hover:bg-blue-50"
        }`}
      >
        <Rows3 className="h-4 w-4" />
      </button>
      {open && (
        <div
          role="dialog"
          aria-label="Hiển thị bảng"
          className="absolute right-0 top-full z-50 mt-1.5 max-h-[70vh] w-[340px] overflow-y-auto rounded-xl border border-[#bfd1e8] bg-white p-3.5 text-[13px] text-[#223b60] shadow-[0_12px_32px_rgba(8,40,100,.24)] dark:border-gray-700 dark:bg-gray-900 dark:text-gray-100"
        >
          <div className="mb-1 text-[15px] font-bold text-[#0e2c5d] dark:text-gray-100">Hiển thị bảng</div>
          <GlobalLayoutControls ownColPreset={colW.colPreset} ownRowPreset={density} secClass={sec} chipClass={chip(false)} hintClass="mt-1 text-xs text-gray-500" />

          <div className={sec}>Độ rộng cột (chọn nhanh hàng loạt)</div>
          <div className="flex flex-wrap gap-2">
            {([["fit", "Vừa nội dung"], ["compact", "Gọn"], ["wide", "Rộng"], ["equal", "Chia đều"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={chip(colW.colPreset === id)} onClick={() => colW.setColPreset(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className={sec}>Chiều cao hàng</div>
          <div className="flex gap-2">
            {([["compact", "Gọn"], ["normal", "Vừa"], ["tall", "Rộng"]] as const).map(([id, label]) => (
              <button key={id} type="button" className={chip(density === id)} onClick={() => onDensity(id)}>
                {label}
              </button>
            ))}
          </div>

          <div className={sec}>Độ rộng từng cột (hoặc kéo mép tiêu đề cột)</div>
          <div className="flex flex-col gap-1.5">
            {columns.map((c) => {
              const w = colW.widthOf(c.key, c.w);
              return (
                <div key={c.key} className="flex items-center gap-2">
                  <span className="w-[104px] shrink-0 truncate" title={c.label}>
                    {c.label}
                  </span>
                  <input
                    type="range"
                    min={FLAT_MIN_COL_W}
                    max={FLAT_MAX_COL_W}
                    step={5}
                    value={Math.min(FLAT_MAX_COL_W, w)}
                    aria-label={`Độ rộng cột ${c.label}`}
                    className="min-w-0 flex-1"
                    onChange={(e) => colW.setWidth(c.key, Number(e.target.value))}
                  />
                  <span className="w-9 shrink-0 text-right text-xs font-bold">{w}</span>
                  <button type="button" title="Về độ rộng mặc định" aria-label={`Về độ rộng mặc định: ${c.label}`} className="shrink-0 rounded p-0.5 text-blue-700 hover:bg-blue-50" onClick={() => colW.clear(c.key)}>
                    <RotateCcw className="h-3.5 w-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          <div className="mt-3 flex justify-between gap-2">
            <button
              type="button"
              className={chip(false)}
              onClick={() => {
                colW.reset();
                onDensity("normal");
              }}
            >
              Khôi phục mặc định
            </button>
            <button type="button" className={chip(true)} onClick={() => setOpen(false)}>
              Xong
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
