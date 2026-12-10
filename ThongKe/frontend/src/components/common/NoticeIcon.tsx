import type { ReactNode } from "react";
import { AlertTriangle, Info } from "lucide-react";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Quy ước cảnh báo (2026-12-11, chủ dự án: "để icon warning là được rồi, ấn vào thì hiện, không lỗi thì không hiện icon" — "cho tất cả"):
 * không vẽ khung chữ cố định, chỉ MỘT icon, bấm mới mở nội dung. Chỗ gọi chỉ render khi thật sự có nội dung.
 * `warning` = ⚠ vàng (có lỗi / thiếu dữ liệu); `info` = ⓘ xám (ghi chú giải thích, không phải lỗi).
 */
export default function NoticeIcon({
  label,
  tone = "warning",
  active,
  open,
  onOpenChange,
  className,
  children,
}: {
  /** chữ khi rê chuột / cho trình đọc màn hình */
  label: string;
  tone?: "warning" | "info";
  /** đang lọc theo cảnh báo — icon sáng đậm */
  active?: boolean;
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  className?: string;
  children: ReactNode;
}) {
  const warn = tone === "warning";
  return (
    <Popover open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={label}
          title={`${label} — bấm để xem`}
          className={cn(
            "inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md border align-middle",
            warn
              ? "border-amber-300 bg-amber-50 text-amber-600 hover:bg-amber-100 dark:border-amber-800 dark:bg-amber-950/40"
              : "border-gray-300 bg-white text-gray-500 hover:bg-gray-100 dark:border-gray-700 dark:bg-gray-900",
            active && "bg-amber-200 ring-2 ring-amber-400 dark:bg-amber-900/60",
          )}
        >
          {warn ? <AlertTriangle className="h-4 w-4" /> : <Info className="h-4 w-4" />}
        </button>
      </PopoverTrigger>
      <PopoverContent
        align="start"
        role={warn ? "alert" : "note"}
        className={cn(
          "z-[100] max-h-72 w-[min(92vw,40rem)] gap-1 overflow-y-auto px-3 py-2 text-left text-xs font-normal",
          warn && "border border-amber-300 bg-amber-50 text-amber-900 dark:border-amber-800 dark:bg-amber-950 dark:text-amber-200",
          className,
        )}
      >
        {children}
      </PopoverContent>
    </Popover>
  );
}
