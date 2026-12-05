import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/utils/cn";

export interface SearchSelectOption {
  value: string;
  label: string;
  /** Mã của lựa chọn danh mục: danh sách hiện `label` ("mã - tên"), đã chọn thì ô chỉ hiện mã cho gọn. */
  code?: string;
}

/** Bỏ dấu + chữ thường để tìm không phân biệt dấu ("giam doc" khớp "Giám đốc"). */
const norm = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/đ/gi, "d")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();

/**
 * Lựa chọn khớp một chữ DÁN vào (copy từ Excel): khớp đúng giá trị, rồi khớp DUY NHẤT (không phân biệt hoa thường/dấu, bỏ dấu
 * chấm cuối) theo nhãn, phần mã hoặc phần tên của nhãn "mã - tên". Không khớp → undefined.
 */
export function matchPastedOption(options: SearchSelectOption[], raw: string): SearchSelectOption | undefined {
  const t = raw.trim();
  if (!t) return undefined;
  const exact = options.find((o) => o.value === t);
  if (exact) return exact;
  const n = (s: string) => norm(s).replace(/[.\s]+$/, "");
  const k = n(t);
  const hits = options.filter((o) => {
    const parts = o.label.split(" - ");
    return n(o.value) === k || n(o.label) === k || n(parts[0]) === k || (parts.length > 1 && n(parts.slice(1).join(" - ")) === k);
  });
  return hits.length === 1 ? hits[0] : undefined;
}

/**
 * Ô chọn CÓ TÌM KIẾM (thay `Select` của Radix ở các màn danh mục): bấm mở danh sách có ô "Tìm…", gõ để lọc (không phân biệt dấu),
 * ↑↓ Enter chọn, Esc đóng. Danh sách vẽ qua Popover của Radix nên vẫn bấm được khi ô nằm trong cửa sổ (Dialog) của Radix.
 */
export function SearchSelect({
  value,
  onChange,
  options,
  placeholder = "Chọn…",
  className,
  disabled,
}: {
  value: string | undefined;
  onChange: (v: string) => void;
  options: SearchSelectOption[];
  placeholder?: string;
  className?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = React.useState(false);
  const current = options.find((o) => o.value === value);
  // Dán (Ctrl+V) khi đang đứng ở ô, hoặc dán nhiều ô từ Excel qua bảng (lib/gridKeyboard) → sự kiện `grid-fill` mang chữ dán
  const btnRef = React.useRef<HTMLButtonElement>(null);
  const latest = React.useRef({ options, onChange });
  latest.current = { options, onChange };
  React.useEffect(() => {
    const el = btnRef.current;
    if (!el) return;
    const onFill = (e: Event) => {
      const raw = String((e as CustomEvent).detail ?? "");
      const { options: opts, onChange: change } = latest.current;
      if (!raw.trim()) return change("");
      const hit = matchPastedOption(opts, raw);
      if (hit) {
        change(hit.value);
        setOpen(false); // dán lúc danh sách đang mở → đóng lại
      } else e.preventDefault(); // báo lại cho bảng: không khớp lựa chọn nào

    };
    el.addEventListener("grid-fill", onFill);
    return () => el.removeEventListener("grid-fill", onFill);
  }, []);
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          ref={btnRef}
          type="button"
          data-grid-fill=""
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
        >
          {/* 2026-12-05 (chủ dự án: "combo box hiện mã-tên để chọn, sau khi chọn thì hiện mã trong ô cho gọn") */}
          <span className={cn("truncate", !current && "text-muted-foreground")} title={current?.label}>
            {current ? current.code || current.label : placeholder}
          </span>
          <ChevronDown className="size-4 shrink-0 opacity-60" />
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        className="z-[9999] w-[var(--radix-popover-trigger-width)] min-w-[220px] gap-0 p-0"
        onWheel={(e) => e.stopPropagation()}
      >
        <Command
          filter={(_value, search, keywords) => (norm((keywords ?? []).join(" ")).includes(norm(search)) ? 1 : 0)}
        >
          <CommandInput placeholder="Tìm…" autoFocus />
          <CommandList className="max-h-60">
            <CommandEmpty className="py-3 text-center text-xs italic text-muted-foreground">Không tìm thấy</CommandEmpty>
            {options.map((o) => (
              <CommandItem
                key={o.value}
                value={o.value}
                keywords={[o.label]}
                data-checked={o.value === value}
                onSelect={() => {
                  onChange(o.value);
                  setOpen(false);
                }}
              >
                <span className="truncate">{o.label}</span>
              </CommandItem>
            ))}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
