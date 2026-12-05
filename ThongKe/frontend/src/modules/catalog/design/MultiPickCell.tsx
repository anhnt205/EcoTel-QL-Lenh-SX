import { useEffect, useMemo, useRef, useState } from "react";
import {
  Combobox,
  ComboboxChip,
  ComboboxChips,
  ComboboxChipsInput,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxItem,
  ComboboxList,
  ComboboxValue,
  useComboboxAnchor,
} from "@/components/ui/combobox";

/** Giá trị lưu là chuỗi "A, B, C" (phân tách `,` hoặc `;`) — đúng định dạng backend đọc ở các danh mục hệ số. */
export const splitPickList = (value: string): string[] =>
  Array.from(new Set((value ?? "").split(/[,;]/).map((s) => s.trim()).filter(Boolean)));

export const joinPickList = (items: string[]): string => items.join(", ");

/**
 * Ô chọn NHIỀU giá trị từ một danh mục (combobox đa chọn có gõ tìm).
 *
 * Ngoài các giá trị trong danh mục, gõ một mẫu kết thúc bằng dấu `*` (vd `HD465*` = bắt đầu bằng HD465) rồi chọn dòng
 * "Mẫu" hiện ra để thêm — để một điều kiện bao được cả nhóm mà không phải tick từng giá trị.
 */
/** Nhãn của một giá trị trong danh sách: "mã - tên"; `code` = chữ hiện trên thẻ đã chọn khi giá trị là TÊN (vd Chủng loại hàng). */
export interface PickInfo {
  label: string;
  code?: string;
}

export function MultiPickCell({
  value,
  onChange,
  options,
  info,
  placeholder,
}: {
  value: string;
  onChange: (next: string) => void;
  options: string[];
  /**
   * 2026-12-05 (chủ dự án: "tất cả các ô combo box hiện theo dạng mã-tên để user chọn, còn sau khi chọn thì hiện mã trong ô cho
   * gọn"): giá trị → nhãn "mã - tên" cho danh sách (gõ tìm theo cả mã lẫn tên); thẻ đã chọn hiện mã. Giá trị lưu không đổi.
   */
  info?: Record<string, PickInfo>;
  placeholder?: string;
}) {
  const anchor = useComboboxAnchor();
  const [input, setInput] = useState("");
  const latestInfo = useRef(info);
  latestInfo.current = info;
  // Dán (Ctrl+V tại ô, hoặc dán nhiều ô từ Excel qua bảng — lib/gridKeyboard) → sự kiện `grid-fill`: chữ "A, B" (cách nhau , ;)
  // THAY danh sách đang chọn; mỗi mục khớp danh mục không phân biệt hoa thường, mẫu kết thúc bằng * giữ nguyên.
  const hostRef = useRef<HTMLDivElement>(null);
  const latest = useRef({ options, onChange });
  latest.current = { options, onChange };
  useEffect(() => {
    const el = hostRef.current;
    if (!el) return;
    const onFill = (e: Event) => {
      const { options: opts, onChange: change } = latest.current;
      const parts = splitPickList(String((e as CustomEvent).detail ?? ""));
      const picked: string[] = [];
      let missed = false;
      const inf = latestInfo.current;
      const lc = (s?: string) => (s ?? "").trim().toLowerCase();
      for (const p of parts) {
        // giá trị → (có info) mã hoặc nhãn "mã - tên", đều không phân biệt hoa thường
        const hit =
          opts.find((o) => o === p) ??
          opts.find((o) => o.toLowerCase() === p.toLowerCase()) ??
          (inf ? opts.find((o) => lc(inf[o]?.code) === lc(p) || lc(inf[o]?.label) === lc(p)) : undefined);
        if (hit) picked.push(hit);
        else if (/\*$/.test(p) && p.length > 1) picked.push(p);
        else missed = true;
      }
      if (parts.length && !picked.length) return void e.preventDefault();
      change(joinPickList(Array.from(new Set(picked))));
      setInput("");
      if (missed) e.preventDefault();
    };
    el.addEventListener("grid-fill", onFill);
    return () => el.removeEventListener("grid-fill", onFill);
  }, []);
  const selected = useMemo(() => splitPickList(value), [value]);
  const typedPattern = /\*$/.test(input.trim()) && input.trim().length > 1 ? input.trim() : null;
  const items = useMemo(
    () => Array.from(new Set([...options, ...selected, ...(typedPattern ? [typedPattern] : [])])),
    [options, selected, typedPattern],
  );

  return (
    <div ref={hostRef} data-grid-fill="">
    <Combobox
      items={items}
      multiple
      value={selected}
      onValueChange={(next: string[]) => {
        onChange(joinPickList(next));
        setInput("");
      }}
      inputValue={input}
      onInputValueChange={setInput}
      itemToStringLabel={info ? (item: string) => info[item]?.label ?? item : undefined}
    >
      <ComboboxChips
        ref={anchor}
        title={selected.join(", ")}
        className="min-h-[39px] flex-nowrap overflow-hidden rounded-[8px] border-[#cfdbec] text-sm"
      >
        <ComboboxValue>
          {selected.slice(0, 2).map((v) => (
            <ComboboxChip key={v} title={info?.[v]?.label} className="rounded-full bg-[#b8c6dc] px-2.5 py-0.5 text-xs font-medium text-[#16294a]">
              {info?.[v]?.code || v}
            </ComboboxChip>
          ))}
          {selected.length > 2 && (
            <span className="rounded-full bg-[#dde8f7] px-2.5 py-0.5 text-xs font-semibold text-[#16294a]">+{selected.length - 2}</span>
          )}
        </ComboboxValue>
        <ComboboxChipsInput placeholder={selected.length === 0 ? (placeholder ?? "Chọn một hoặc nhiều giá trị...") : ""} className="text-sm" />
      </ComboboxChips>
      <ComboboxContent anchor={anchor} sideOffset={4} align="start" className="z-[220]">
        <ComboboxEmpty className="py-2 text-xs text-gray-400">Không có giá trị — gõ mẫu kết thúc bằng * (vd HD465*)</ComboboxEmpty>
        <ComboboxList>
          {(item: string) => (
            <ComboboxItem key={item} value={item} className="text-sm data-selected:bg-[#dde8f7] data-selected:font-medium">
              {item === typedPattern && !options.includes(item) ? `Mẫu: ${item}` : (info?.[item]?.label ?? item)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
    </div>
  );
}
