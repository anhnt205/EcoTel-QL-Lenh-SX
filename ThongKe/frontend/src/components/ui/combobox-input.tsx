import React, { useState, useRef, useEffect } from "react";
import { Popover, PopoverAnchor, PopoverContent } from "./popover.tsx";
import { Input } from "./input.tsx";
import { Button } from "./button.tsx";
import { ChevronDown, Check } from "lucide-react";
import { cn } from "@/lib/utils.ts";
import { canonicalOption, matchOption, optionContains } from "@/lib/optionMatch";

export interface ComboboxOption {
  value: string;
  label: string;
  /**
   * Mã của lựa chọn có GIÁ TRỊ là TÊN (2026-12-05, chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô
   * cho gọn"): đã chọn thì ô hiện mã thay cho tên (giá trị lưu vẫn là tên); gõ/dán mã vẫn nhận. Giá trị đã là mã thì bỏ trống.
   * KHÔNG dùng khi giá trị là id số (chữ gõ trùng id sẽ bị hiểu nhầm là đã chọn).
   */
  code?: string;
  /** đã dùng ở dòng khác (vd máy đã có dòng trong bảng ngày Năng suất khoan) — danh sách tô xanh lá + ✓ "đã chọn" (2026-12-17) */
  used?: boolean;
}

const NO_OPTIONS: ComboboxOption[] = [];
const MAX_SHOWN = 500;
// Danh sách chuẩn hoá + bảng giá trị → lựa chọn: dựng MỘT lần cho mỗi mảng lựa chọn (mọi ô combo cùng cột dùng chung mảng)
const normCache = new WeakMap<readonly (string | ComboboxOption)[], ComboboxOption[]>();
function normalizeOptions(options: readonly (string | ComboboxOption)[]): ComboboxOption[] {
  let n = normCache.get(options);
  if (!n) {
    n = options.map((opt) => (typeof opt === "string" ? { value: opt, label: opt } : opt));
    normCache.set(options, n);
  }
  return n;
}
const valueIndexCache = new WeakMap<ComboboxOption[], Map<string, ComboboxOption>>();
function valueIndexOf(opts: ComboboxOption[]): Map<string, ComboboxOption> {
  let m = valueIndexCache.get(opts);
  if (!m) {
    m = new Map();
    for (const o of opts) if (!m.has(o.value)) m.set(o.value, o); // như .find: lấy mục ĐẦU TIÊN trùng giá trị
    valueIndexCache.set(opts, m);
  }
  return m;
}

interface ComboboxInputProps {
  value: string;
  onChange: (val: string) => void;
  options: (string | ComboboxOption)[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
  hasError?: boolean;
  /** Danh sách thả xuống rộng ít nhất ~380px (không bị cắt theo bề rộng ô hẹp) để đọc đủ "mã - tên" — dùng cho ô nằm trong cột hẹp. */
  wideList?: boolean;
  /** chữ cạnh ✓ của lựa chọn `used` (mặc định "đã chọn") */
  usedLabel?: string;
}

export const ComboboxInput: React.FC<ComboboxInputProps> = ({
  value,
  onChange,
  options,
  placeholder = "",
  className,
  disabled = false,
  hasError = false,
  wideList = false,
  usedLabel = "đã chọn",
}) => {
  const [open, setOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [highlightedIndex, setHighlightedIndex] = useState(0);
  const [focused, setFocused] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // 2026-12-08 (hiệu năng — "chọn 200 dòng ấn chỉnh sửa thì treo và giật"): trước MỖI lần vẽ (kể cả ô đang ĐÓNG) chuẩn hoá +
  // lọc + tìm trên TOÀN BỘ danh sách (Thẻ lương, Số xe… hàng nghìn mục) → biểu 200 dòng × 7 ô combo = hàng trăm nghìn phép bỏ
  // dấu mỗi lần gõ. Nay: danh sách chuẩn hoá ghi nhớ theo mảng lựa chọn, CHỈ lọc khi đang mở, tra giá trị đã chọn bằng bảng băm.
  const normalizedOptions = React.useMemo(() => normalizeOptions(options), [options]);

  // 2026-12-05 (chủ dự án: "check theo mã hoặc tên"): lọc theo mã hoặc nhãn "mã - tên", bỏ dấu tiếng Việt, không phân biệt hoa thường
  // Danh sách mở ra vẽ tối đa MAX_SHOWN mục khớp (danh mục nhân viên hàng nghìn người: mở ra không phải dựng hàng nghìn dòng);
  // gõ thêm để thu hẹp — dòng cuối báo còn bao nhiêu mục.
  const { list: filteredOptions, more: moreCount } = React.useMemo(() => {
    if (!open) return { list: NO_OPTIONS, more: 0 };
    const all = normalizedOptions.filter((opt) => optionContains(opt, searchTerm));
    return all.length > MAX_SHOWN ? { list: all.slice(0, MAX_SHOWN), more: all.length - MAX_SHOWN } : { list: all, more: 0 };
  }, [open, normalizedOptions, searchTerm]);

  // Giá trị đang có khớp ĐÚNG một lựa chọn → coi là đã nhận (hiện ✓ trong ô; mở danh sách thì trỏ thẳng tới nó)
  const matched = value ? valueIndexOf(normalizedOptions).get(value) : undefined;
  // Lựa chọn có mã riêng (giá trị là tên): ô hiện MÃ, trừ lúc đang gõ dở trong ô
  const shown = matched?.code && !(focused && searchTerm) ? matched.code : value || "";

  // Auto reset highlightedIndex whenever search term, open state, or filtered options change.
  // 2026-12-01 (chủ dự án: "không thấy nhận theo số xe dù đã gõ đúng"): mở danh sách khi ô ĐÃ có giá trị khớp → tô sáng + cuộn
  // tới đúng mục đó thay vì đứng ở đầu danh sách (trước đây trông như chưa nhận, phải xoá gõ lại mới thấy ✓).
  useEffect(() => {
    if (open && filteredOptions.length > 0) {
      const idx = !searchTerm && matched ? filteredOptions.findIndex((o) => o.value === matched.value) : -1;
      setHighlightedIndex(idx >= 0 ? idx : 0);
    } else {
      setHighlightedIndex(-1);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchTerm, open, filteredOptions.length]);

  // Scroll active/highlighted item into view
  useEffect(() => {
    if (open && listRef.current && highlightedIndex >= 0) {
      const items = listRef.current.querySelectorAll<HTMLDivElement>("[data-combobox-item]");
      const activeEl = items[highlightedIndex];
      if (activeEl) {
        activeEl.scrollIntoView({ block: "nearest" });
      }
    }
  }, [highlightedIndex, open]);

  /**
   * 2026-12-01 (chủ dự án: "chỉ cần paste đúng mã thì auto nhận"): quy giá trị gõ/dán về đúng lựa chọn — khớp CHÍNH XÁC giá
   * trị trước (vd có cả "V19" lẫn "V19."), không thì khớp DUY NHẤT sau chuẩn hoá (không phân biệt hoa thường, bỏ dấu chấm /
   * khoảng trắng cuối) theo giá trị, nhãn, phần mã hoặc phần tên của nhãn "mã - tên". Không khớp thì giữ nguyên chữ.
   */
  // 2026-12-05: dùng chung lib/optionMatch (mã → tên, bỏ dấu; tên trùng nhiều mã thì giữ nguyên chữ để ô báo lỗi)
  const canonical = (raw: string): string => canonicalOption(normalizedOptions, raw);

  /** Chữ đang gõ khớp ĐÚNG một mã/tên và người dùng chưa dời dòng chọn (vẫn ở dòng đầu) → lấy đúng lựa chọn đó (vd gõ "Dthai" không bị Enter chọn nhầm "Dthai."). */
  const exactTyped = (targetIdx: number): string | undefined =>
    searchTerm && targetIdx === 0 ? matchOption(normalizedOptions, searchTerm).value : undefined;

  const handleSelect = (optVal: string) => {
    onChange(optVal);
    setSearchTerm("");
    setOpen(false);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (!open) {
      if (e.key === "ArrowDown" || e.key === "ArrowUp") {
        e.preventDefault();
        setOpen(true);
        setHighlightedIndex(0);
      }
      return;
    }

    if (e.key === "ArrowDown") {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setHighlightedIndex((prev) => (prev + 1) % filteredOptions.length);
      }
    } else if (e.key === "ArrowUp") {
      e.preventDefault();
      if (filteredOptions.length > 0) {
        setHighlightedIndex(
          (prev) => (prev - 1 + filteredOptions.length) % filteredOptions.length
        );
      }
    } else if (e.key === "Enter") {
      if (filteredOptions.length > 0) {
        e.preventDefault();
        e.stopPropagation();
        const targetIdx =
          highlightedIndex >= 0 && highlightedIndex < filteredOptions.length
            ? highlightedIndex
            : 0;
        const targetOpt = filteredOptions[targetIdx];
        if (targetOpt) {
          handleSelect(exactTyped(targetIdx) ?? targetOpt.value);
        }
      } else {
        e.preventDefault();
        e.stopPropagation();
        setOpen(false);
      }
    } else if (e.key === "Tab") {
      if (filteredOptions.length > 0) {
        const targetIdx =
          highlightedIndex >= 0 && highlightedIndex < filteredOptions.length
            ? highlightedIndex
            : 0;
        const targetOpt = filteredOptions[targetIdx];
        if (targetOpt) {
          handleSelect(exactTyped(targetIdx) ?? targetOpt.value);
        }
      } else {
        setOpen(false);
      }
    } else if (e.key === "Escape") {
      e.preventDefault();
      setOpen(false);
    }
  };

  return (
    // 2026-12-08 (hiệu năng — đo thật: biểu 27 dòng × 7 ô combo vẽ lại ≈ 0,5 s, phần lớn là bộ Popover Radix của từng ô kể cả khi
    // ĐÓNG): ô đóng chỉ còn ô nhập + nút mũi tên; bộ Popover chỉ dựng lúc MỞ, neo vào khung ô bằng `virtualRef` — ô nhập giữ nguyên
    // (không dựng lại, không mất con trỏ). Bấm vào khung ô = bật/tắt danh sách như Trigger cũ (nút mũi tên tự xử lý, chặn nổi bọt
    // bằng preventDefault như Radix).
    <>
        <div
          ref={wrapRef}
          className="relative w-full flex items-center"
          onClick={(e) => {
            if (e.defaultPrevented || disabled) return;
            setOpen((o) => {
              if (!o) setSearchTerm("");
              return !o;
            });
          }}
        >
          <Input
            ref={inputRef}
            value={shown}
            disabled={disabled}
            onFocus={() => setFocused(true)}
            onChange={(e) => {
              onChange(e.target.value);
              setSearchTerm(e.target.value);
              if (!open) setOpen(true);
            }}
            onKeyDown={handleKeyDown}
            onPaste={(e) => {
              const text = e.clipboardData.getData("text/plain").replace(/\r/g, "").replace(/\n+$/, "");
              if (/[\t\n]/.test(text)) return; // dán nhiều ô: để bảng xử lý
              e.preventDefault();
              onChange(canonical(text));
              setSearchTerm("");
              setOpen(false);
            }}
            onBlur={() => {
              setFocused(false);
              const v = value || "";
              const c = canonical(v);
              if (c !== v) onChange(c);
            }}
            placeholder={placeholder}
            title={matched ? matched.label : undefined}
            className={cn(
              "h-9 text-sm bg-white dark:bg-gray-900 transition-colors",
              matched ? "pr-12" : "pr-8",
              hasError &&
                "border-red-500 ring-1 ring-red-500 bg-red-50/50 dark:bg-red-950/20",
              className,
            )}
          />
          {matched && (
            <span
              className="pointer-events-none absolute right-7 top-1/2 -translate-y-1/2 text-green-600"
              title={`Đã nhận: ${matched.label}`}
              aria-label={`Đã nhận: ${matched.label}`}
            >
              <Check className="w-3.5 h-3.5" />
            </span>
          )}
          <Button
            type="button"
            variant="ghost"
            size="sm"
            tabIndex={-1}
            disabled={disabled}
            onClick={(e) => {
              e.preventDefault();
              setOpen((prev) => !prev);
              if (!open) {
                setTimeout(() => inputRef.current?.focus(), 10);
              }
            }}
            className="absolute right-0 top-0 h-full w-7 px-0 text-gray-400 hover:text-gray-600 hover:bg-transparent"
          >
            <ChevronDown className="w-3.5 h-3.5" />
          </Button>
        </div>
      {/* Danh sách nằm NGOÀI khung ô: sự kiện từ cổng (portal) lan theo cây React — để trong khung thì bấm chọn một mục sẽ lan lên onClick của khung và mở lại danh sách */}
          {open && (
      <Popover
        open
        onOpenChange={(nextOpen) => {
          setOpen(nextOpen);
          if (nextOpen) setSearchTerm("");
        }}
      >
      <PopoverAnchor virtualRef={wrapRef as React.RefObject<HTMLDivElement>} />
      <PopoverContent
        ref={listRef}
        align="start"
        onOpenAutoFocus={(e) => e.preventDefault()}
        // bấm vào chính khung ô (đã là "nút mở") → để onClick của khung bật/tắt, không coi là bấm ra ngoài (như Trigger cũ)
        onInteractOutside={(e) => {
          if (wrapRef.current?.contains(e.target as Node)) e.preventDefault();
        }}
        className={cn(wideList ? "w-[max(var(--radix-popover-trigger-width),380px)] max-w-[95vw]" : "w-[var(--radix-popover-trigger-width)]", "min-w-[200px] p-1 bg-white dark:bg-gray-900 border border-gray-200 dark:border-gray-800 shadow-lg max-h-56 min-h-0 overflow-y-auto overscroll-contain z-[9999]")}
        onWheel={(e) => e.stopPropagation()}
      >
        {filteredOptions.length === 0 ? (
          <div className="px-2.5 py-2 text-xs text-gray-500 italic text-center">
            {value ? `Dùng giá trị: "${value}"` : "Không tìm thấy"}
          </div>
        ) : (
          filteredOptions.map((opt, index) => {
            const isHighlighted = index === highlightedIndex;
            const isSelected = value === opt.value || value === opt.label;
            return (
              <div
                key={opt.value}
                data-combobox-item
                onMouseDown={(e) => {
                  e.preventDefault();
                }}
                onMouseEnter={() => setHighlightedIndex(index)}
                onClick={() => handleSelect(opt.value)}
                className={cn(
                  "flex items-center justify-between px-2.5 py-1.5 text-xs rounded cursor-pointer transition-colors",
                  isHighlighted
                    ? "bg-blue-100 dark:bg-blue-900/60 text-blue-900 dark:text-blue-100 font-medium"
                    : "hover:bg-blue-50 dark:hover:bg-blue-950/40 hover:text-blue-700 dark:hover:text-blue-300",
                  isSelected &&
                    !isHighlighted &&
                    "bg-blue-50 dark:bg-blue-950 text-blue-800 dark:text-blue-300 font-semibold",
                  opt.used && !isSelected && !isHighlighted && "bg-green-50 dark:bg-green-950/40 text-green-800 dark:text-green-300",
                )}
              >
                <span className="truncate">{opt.label}</span>
                {isSelected && (
                  <Check className="w-3.5 h-3.5 text-blue-600 shrink-0 ml-1" />
                )}
                {opt.used && !isSelected && (
                  <span className="ml-1 flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-green-700 dark:text-green-400">
                    <Check className="w-3.5 h-3.5" /> {usedLabel}
                  </span>
                )}
              </div>
            );
          })
        )}
        {moreCount > 0 && (
          <div className="px-2.5 py-1.5 text-[11px] text-gray-500 italic text-center border-t border-gray-100 dark:border-gray-800">
            Còn {moreCount.toLocaleString("vi-VN")} mục — gõ mã hoặc tên để lọc
          </div>
        )}
      </PopoverContent>
      </Popover>
          )}
    </>
  );
};
