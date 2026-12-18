import { useCallback, useState } from "react";
import { ColumnVisibilityPopover } from "@/components/table/ColumnVisibilityPopover";

/**
 * Ẩn/hiện cột của bảng nhập nhiều dòng (form Tạo mới/Chỉnh sửa Khai thác, Vận tải) — CÙNG giao diện hộp "Hiển thị cột"
 * của Danh mục (2026-12-01, chủ dự án: "để user tắt ẩn cột tùy ý, giống như bảng bên ngoài"; "nút ẩn hiện cột … như thế
 * này nhé"; "ở bên trong UI Tạo mới cũng thế").
 *  - Cột bắt buộc (*) luôn hiện, không ẩn được — ẩn đi thì không nhập được mà vẫn bị đòi khi lưu.
 *  - Nhớ theo từng máy (localStorage, theo `storageKey`); không đọc/ghi được thì vẫn chạy, chỉ không nhớ.
 *  - Ẩn cột KHÔNG xoá dữ liệu đã nhập ở cột đó.
 */
export type ToggleCol = { key: string; label: string; req?: boolean };

const read = (storageKey: string, defaults: string[] = []): Set<string> => {
  try {
    const raw = localStorage.getItem(storageKey);
    const arr = raw ? JSON.parse(raw) : defaults;
    return new Set(Array.isArray(arr) ? arr.filter((x) => typeof x === "string") : []);
  } catch {
    return new Set(defaults);
  }
};

/** {@code defaultHidden}: cột ẨN SẴN khi máy này chưa từng chỉnh ẩn/hiện cột (người dùng tự bật lại ở nút ẩn cột). */
export function useHiddenColumns(storageKey: string, defaultHidden: string[] = []) {
  const [hidden, setHiddenState] = useState<Set<string>>(() => read(storageKey, defaultHidden));
  const setHidden = useCallback(
    (next: Set<string>) => {
      setHiddenState(next);
      try {
        localStorage.setItem(storageKey, JSON.stringify([...next]));
      } catch {
        /* không lưu được thì thôi */
      }
    },
    [storageKey],
  );
  return [hidden, setHidden] as const;
}

/** Lọc danh sách cột theo các cột đang ẩn (cột bắt buộc luôn giữ). */
export const visibleColumns = <C extends ToggleCol>(cols: C[], hidden: Set<string>): C[] =>
  cols.filter((c) => c.req || !hidden.has(c.key));

export function FlatColumnToggle({ cols, hidden, onChange, floating }: { cols: ToggleCol[]; hidden: Set<string>; onChange: (next: Set<string>) => void; /** hộp thả trôi (fixed) — chỉ cho hộp thoại KHÔNG dùng transform (Radix Dialog làm fixed lệch) */ floating?: boolean }) {
  return (
    <ColumnVisibilityPopover
      columns={cols.map((c) => ({ key: c.key, label: c.label, locked: c.req }))}
      isVisible={(k) => !hidden.has(k)}
      onToggle={(k, on) => {
        const next = new Set(hidden);
        if (on) next.delete(k);
        else next.add(k);
        onChange(next);
      }}
      onShowAll={() => onChange(new Set())}
      floating={floating}
    />
  );
}
