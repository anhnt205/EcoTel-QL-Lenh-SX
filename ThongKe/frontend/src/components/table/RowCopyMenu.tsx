import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ClipboardCopy, Copy } from "lucide-react";
import { fixedContainerRect } from "./ColumnFillMenu";

/**
 * Nút "sao chép dòng" (⧉) đặt ở ô STT của BẢNG NHẬP trong hộp thoại Tạo mới / Chỉnh sửa Danh mục — cặp với nút ⋯ ở tiêu đề cột
 * (điền / sao chép cột = DỌC), đây là chiều NGANG:
 *   ⧉ Nhân đôi dòng (thêm dòng mới bên dưới, chép nội dung)     — chỉ hiện khi hộp thoại cho thêm dòng (`onDuplicate`)
 *   ⧉ Chép nội dung sang dòng khác…  → nhập "3", "3-5" hoặc "2,4,7"
 * Việc chép thật (ô nào được chép, ô nào là khoá của dòng) do hộp thoại tự làm qua `onCopyTo(spec)`; dùng `parseRowSpec` (lib/rowCopy).
 * Hộp menu `fixed` ngay cạnh nút (không portal) như ColumnFillMenu để không bị cắt bởi vùng cuộn và không bị khoá chuột trong Radix.
 */
export function RowCopyMenu({ rowNo, onDuplicate, onCopyTo }: { rowNo: number; onDuplicate?: () => void; onCopyTo: (spec: string) => void }) {
  const [step, setStep] = useState<null | "menu" | "spec">(null);
  const [spec, setSpec] = useState("");
  const [pos, setPos] = useState({ left: 0, top: 0 });
  const wrapRef = useRef<HTMLSpanElement>(null);
  const btnRef = useRef<HTMLButtonElement>(null);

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
        e.stopPropagation();
        setStep(null);
      }
    };
    const onScroll = (e: Event) => {
      if (!wrapRef.current?.contains(e.target as Node)) setStep(null);
    };
    document.addEventListener("mousedown", close);
    window.addEventListener("keydown", onKey, true);
    window.addEventListener("scroll", onScroll, true);
    return () => {
      document.removeEventListener("mousedown", close);
      window.removeEventListener("keydown", onKey, true);
      window.removeEventListener("scroll", onScroll, true);
    };
  }, [step]);

  const item = "flex w-full items-center gap-2 rounded px-2 py-1.5 text-left font-normal text-gray-800 hover:bg-blue-50 dark:text-gray-100 dark:hover:bg-blue-950/40";
  const run = () => {
    if (!spec.trim()) return;
    setStep(null);
    onCopyTo(spec);
  };

  return (
    <span ref={wrapRef} className="inline-flex align-middle" onClick={(e) => e.stopPropagation()}>
      <button
        ref={btnRef}
        type="button"
        title={onDuplicate ? "Nhân đôi dòng / chép nội dung sang dòng khác…" : "Chép nội dung dòng này sang dòng khác…"}
        aria-label={`Sao chép dòng ${rowNo}`}
        onClick={() => {
          setSpec("");
          setStep((s) => (s ? null : onDuplicate ? "menu" : "spec"));
        }}
        className="inline-flex rounded p-0.5 font-normal text-blue-700 hover:bg-blue-100 dark:text-blue-400 dark:hover:bg-blue-950/40"
      >
        <Copy className="h-3.5 w-3.5" />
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
                  onDuplicate?.();
                }}
              >
                <Copy className="h-3.5 w-3.5 text-blue-700" />
                Nhân đôi dòng (thêm dòng mới bên dưới)
              </button>
              <button type="button" className={item} onClick={() => setStep("spec")}>
                <ClipboardCopy className="h-3.5 w-3.5 text-blue-700" />
                Chép nội dung sang dòng khác…
              </button>
            </div>
          ) : (
            <>
              <div className="mb-2 font-semibold text-gray-800 dark:text-gray-100">Chép dòng {rowNo} sang dòng số:</div>
              <input
                autoFocus
                className="h-8 w-full rounded border border-gray-300 bg-white px-2 text-xs text-gray-800 dark:border-gray-700 dark:bg-gray-950 dark:text-gray-100"
                placeholder="vd 3  hoặc  3-5  hoặc  2,4,7"
                value={spec}
                onChange={(e) => setSpec(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && run()}
              />
              <div className="mt-2 flex justify-end gap-2">
                <button type="button" className="h-7 rounded border border-gray-300 px-3 text-xs text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:text-gray-200 dark:hover:bg-gray-800" onClick={() => setStep(null)}>
                  Huỷ
                </button>
                <button type="button" disabled={!spec.trim()} className="h-7 rounded bg-blue-600 px-3 text-xs font-medium text-white hover:bg-blue-700 disabled:opacity-50" onClick={run}>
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
