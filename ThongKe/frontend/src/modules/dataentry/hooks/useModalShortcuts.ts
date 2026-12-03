import { useEffect, useRef } from "react";

interface UseModalShortcutsProps {
  isOpen: boolean;
  mode: "add" | "edit";
  onAddTrip: () => void;
  onSave: (isSaveAndNew: boolean) => void;
  /** true = bỏ phím F2 (Lưu & Thêm mới) — form đã bỏ nút đó (Vận tải 2026-12-03). */
  noSaveAndNew?: boolean;
  /** true = Enter khi không đứng trong ô nhập / nút nào thì THÊM DÒNG (Vận tải 2026-12-03: "Thêm dòng (Enter)"). */
  enterAddsRow?: boolean;
  /** true = F5 KHÔNG lưu nữa (chỉ chặn tải lại trang để khỏi mất dòng đang nhập) — 2026-12-03 "Xác nhận thôi, bỏ F5 đi". */
  noSaveHotkey?: boolean;
}

export function useModalShortcuts({
  isOpen,
  mode,
  onAddTrip,
  onSave,
  noSaveAndNew = false,
  enterAddsRow = false,
  noSaveHotkey = false,
}: UseModalShortcutsProps) {
  // Use a ref to always have access to the latest handlers and mode
  // without needing to re-bind the event listener when they change.
  const handlersRef = useRef({ onAddTrip, onSave, mode, noSaveAndNew, enterAddsRow, noSaveHotkey });

  useEffect(() => {
    handlersRef.current = { onAddTrip, onSave, mode, noSaveAndNew, enterAddsRow, noSaveHotkey };
  }, [onAddTrip, onSave, mode, noSaveAndNew, enterAddsRow, noSaveHotkey]);

  useEffect(() => {
    if (!isOpen) return;

    const onKey = (e: KeyboardEvent) => {
      const { onAddTrip, onSave, mode, noSaveAndNew, enterAddsRow, noSaveHotkey } = handlersRef.current;
      
      if (e.key === "F3") {
        e.preventDefault();
        onAddTrip();
      }
      if (e.key === "F2" && mode === "add" && !noSaveAndNew) {
        e.preventDefault();
        onSave(true);
      }
      if (e.key === "F5") {
        e.preventDefault();
        if (!noSaveHotkey) onSave(false);
      }
      if (enterAddsRow && e.key === "Enter" && !e.shiftKey && !e.defaultPrevented) {
        const t = e.target as HTMLElement | null;
        // ô nhập / ô chọn / nút tự xử lý Enter (ô trong bảng: xuống dòng dưới, dòng cuối thì tự thêm dòng)
        const busy = !!t && (/^(INPUT|SELECT|TEXTAREA|BUTTON|A)$/.test(t.tagName) || t.isContentEditable || !!t.closest("[role=combobox],[role=listbox],[role=menu],[role=option]"));
        if (!busy) {
          e.preventDefault();
          onAddTrip();
        }
      }
    };

    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [isOpen]);
}
