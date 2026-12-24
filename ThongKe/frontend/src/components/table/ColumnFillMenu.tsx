import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowDown, ArrowRight, MoreHorizontal } from "lucide-react";

/**
 * Nút "⋯" đặt trong ô tiêu đề cột của BẢNG NHẬP LIỆU nhiều dòng, mở menu:
 *   ↓ Điền cả cột theo ô đang chọn
 *   → Sao chép cả cột sang cột khác…
 * Cùng giao diện với menu cột của form Vận tải/Khai thác (2026-12-03, chủ dự án: "Thêm tính năng này vào tất cả UI có
 * tính năng nhập liệu"). Logic thật (dòng nào là nguồn, ghi vào state thế nào) do form gọi tự làm qua `onFill`/`onCopyTo`
 * — xem `lib/columnFill.ts`.
 *
 * Hộp menu KHÔNG portal ra `body` (portal ra ngoài hộp thoại Radix bị khoá chuột) mà để `fixed` ngay cạnh nút; vị trí
 * được bù theo khung có `transform` gần nhất (khung hộp thoại) vì `fixed` bên trong phần tử có transform bị tính theo
 * phần tử đó. Nhờ `fixed`, hộp không bị cắt bởi vùng cuộn của bảng.
 */
export type FillTarget = { key: string; label: string };

type Props = {
  /** tên cột (hiện trong bước chọn cột đích) */
  label: string;
  onFill: () => void;
  /** các cột đích chép sang được (đã loại chính cột này); rỗng/không truyền = ẩn mục "Sao chép cả cột" */
  copyTargets?: FillTarget[];
  onCopyTo?: (dstKey: string) => void;
  className?: string;
};

/** Khung chứa (containing block) của phần tử `fixed`: tổ tiên gần nhất có transform/filter/perspective/contain. */
export function fixedContainerRect(el: HTMLElement | null): { left: number; top: number } {
  for (let p = el?.parentElement; p && p !== document.body; p = p.parentElement) {
    const s = getComputedStyle(p);
    if (
      (s.transform && s.transform !== "none") ||
      (s.filter && s.filter !== "none") ||
      (s.perspective && s.perspective !== "none") ||
      /paint|layout|strict|content/.test(s.contain || "") ||
      /transform|filter|perspective/.test(s.willChange || "")
    ) {
      const r = p.getBoundingClientRect();
      return { left: r.left, top: r.top };
    }
  }
  return { left: 0, top: 0 };
}

export function ColumnFillMenu({ label, onFill, copyTargets, onCopyTo, className }: Props) {
  const [step, setStep] = useState<null | "menu" | "copy">(null);
  const [dst, setDst] = useState("");
  const [pos, setPos] = useState<{ left: number; top: number }>({ left: 0, top: 0 });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);
  const canCopy = !!onCopyTo && !!copyTargets && copyTargets.length > 0;

  useLayoutEffect(() => {
    if (!step || !btnRef.current) return;
    const b = btnRef.current.getBoundingClientRect();
    const cb = fixedContainerRect(btnRef.current);
    const width = 288;
    const left = Math.max(4, Math.min(b.left, window.innerWidth - width - 8));
    setPos({ left: left - cb.left, top: b.bottom + 4 - cb.top });
  }, [step]);

  useEffect(() => {
    if (!step) return;
    const close = (e: MouseEvent) => {
      if (!wrapRef.current?.contains(e.target as Node)) setStep(null);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation(); // Esc chỉ đóng menu, không đóng cả hộp thoại nhập liệu
        setStep(null);
      }
    };
    const onScroll = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) setStep(null);
    };
    document.addEventListener("mousedown", close);
    // bắt ở window (pha capture) để chạy TRƯỚC trình nghe Esc của hộp thoại (gắn ở document)
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [step]);

  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-normal text-gray-800 hover:bg-blue-50 dark:text-gray-100 dark:hover:bg-blue-950/40";

  return (
    <span ref={wrapRef} className="inline-flex align-middle" onClick={(e) => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        title={canCopy ? "Điền cả cột / sao chép cột…" : "Điền cả cột"}
        onMouseDown={(e) => e.preventDefault() /* giữ nguyên ô đang đứng làm ô nguồn */}
        onClick={() => {
          setDst("");
          setStep((s) => (s ? null : "menu"));
        }}
        className={className ?? "th-icon ml-1 inline-flex rounded p-0.5 font-normal text-blue-700 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-950/40"}
      >
        <MoreHorizontal className="h-4 w-4" />
      </button>
      {step && (
        <div
          role="menu"
          className="fixed z-[400] w-72 rounded-lg border border-gray-300 bg-white p-3 text-left text-xs normal-case tracking-normal shadow-xl dark:border-gray-700 dark:bg-gray-900"
          style={{ left: pos.left, top: pos.top, whiteSpace: "normal" }}
        >
          {step === "menu" ? (
            <div className="flex flex-col gap-1">
              <button
                type="button"
                className={item}
                onClick={() => {
                  setStep(null);
                  onFill();
                }}
              >
                <ArrowDown className="h-3.5 w-3.5 text-blue-700" />
                Điền cả cột theo ô đang chọn
              </button>
              {canCopy && (
                <button type="button" className={item} onClick={() => setStep("copy")}>
                  <ArrowRight className="h-3.5 w-3.5 text-blue-700" />
                  Sao chép cả cột sang cột khác…
                </button>
              )}
            </div>
          ) : (
            <>
              <div className="mb-2 font-semibold text-gray-800 dark:text-gray-100">Chép cả cột «{label}» sang cột:</div>
              <select
                autoFocus
                className="h-8 w-full rounded border border-gray-300 bg-white px-2 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                value={dst}
                onChange={(e) => setDst(e.target.value)}
              >
                <option value="">— chọn cột đích —</option>
                {copyTargets!.map((t) => (
                  <option key={t.key} value={t.key}>
                    {t.label}
                  </option>
                ))}
              </select>
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="h-7 rounded border border-gray-300 px-3 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800" onClick={() => setStep(null)}>
                  Huỷ
                </button>
                <button
                  type="button"
                  disabled={dst === ""}
                  className="h-7 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50"
                  onClick={() => {
                    setStep(null);
                    onCopyTo!(dst);
                  }}
                >
                  Sao chép
                </button>
              </div>
            </>
          )}
        </div>
      )}
    </span>
  );
}
