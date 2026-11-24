import * as React from "react";
import { ChevronDown } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { cn } from "@/utils/cn";

export interface SearchSelectOption {
  value: string;
  label: string;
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
  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          disabled={disabled}
          className={cn(
            "flex h-9 w-full items-center justify-between gap-2 rounded-md border border-input bg-transparent px-3 text-left text-sm shadow-xs outline-none focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50",
            className,
          )}
        >
          <span className={cn("truncate", !current && "text-muted-foreground")}>{current ? current.label : placeholder}</span>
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
