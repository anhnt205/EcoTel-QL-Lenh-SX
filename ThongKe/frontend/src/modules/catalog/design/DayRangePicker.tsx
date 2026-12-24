import { useState } from "react";
import { Calendar as CalendarIcon } from "lucide-react";
import { vi } from "date-fns/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";
import { parsePastedDate, useGridFill } from "@/lib/pasteParse";

const pad = (n: number) => String(n).padStart(2, "0");
const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s);
const toDate = (s: string) => (isDay(s) ? new Date(Number(s.slice(0, 4)), Number(s.slice(5, 7)) - 1, Number(s.slice(8, 10))) : undefined);
const toIso = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const dmy = (s: string) => `${s.slice(8, 10)}/${s.slice(5, 7)}/${s.slice(0, 4)}`;

/** "dd/MM/yyyy - dd/MM/yyyy" (hoặc một ngày) dán từ Excel → { from, to }; null nếu không đọc được. */
export function parsePastedDayRange(raw: string): { from: string; to: string } | null {
  // lấy thẳng các ngày trong chuỗi (dd/MM/yyyy hoặc yyyy-MM-dd) — dấu nối "-", "–", "đến" ở giữa không quan trọng
  const parts = raw.match(/\d{4}-\d{1,2}-\d{1,2}|\d{1,2}[/.-]\d{1,2}[/.-]\d{4}/g) ?? [];
  if (parts.length === 1) {
    const d = parsePastedDate(parts[0]);
    return d ? { from: d, to: d } : null;
  }
  if (parts.length !== 2) return null;
  const a = parsePastedDate(parts[0]);
  const b = parsePastedDate(parts[1]);
  if (!a || !b) return null;
  return a <= b ? { from: a, to: b } : { from: b, to: a };
}

/**
 * MỘT ô chọn KHOẢNG THỜI GIAN theo NGÀY (2026-12-24, chủ dự án: "Thời gian của hạng xe bạn phải để dạng từ ngày đến ngày chứ" — "khoảng thời
 * gian"): cùng kiểu ô Thời gian của Tỷ trọng / Mô hình ({@link MonthRangePicker}) nhưng chọn tới NGÀY. Bấm ô → lịch 2 tháng; bấm lần 1 chọn Từ
 * ngày, bấm lần 2 chọn Đến ngày (chọn ngày sớm hơn thì tự đảo). Hiện `dd/MM/yyyy – dd/MM/yyyy`; dán được "dd/MM/yyyy - dd/MM/yyyy" từ Excel.
 */
export function DayRangePicker({
  from,
  to,
  onChange,
  placeholder = "Chọn thời gian",
  className,
}: {
  from: string;
  to: string;
  onChange: (from: string, to: string) => void;
  placeholder?: string;
  className?: string;
}) {
  const [open, setOpen] = useState(false);
  /** Ngày đã bấm lần 1, đang chờ bấm Đến ngày. */
  const [anchor, setAnchor] = useState<Date | null>(null);
  const label = isDay(from) && isDay(to) ? `${dmy(from)} – ${dmy(to)}` : placeholder;

  const fillRef = useGridFill<HTMLButtonElement>((raw) => {
    if (!raw.trim()) return true;
    const r = parsePastedDayRange(raw);
    if (r) {
      onChange(r.from, r.to);
      setOpen(false);
    }
    return !!r;
  });

  const pick = (day: Date | undefined) => {
    if (!day) return;
    if (!anchor) {
      setAnchor(day);
      return;
    }
    const [lo, hi] = anchor <= day ? [anchor, day] : [day, anchor];
    onChange(toIso(lo), toIso(hi));
    setAnchor(null);
    setOpen(false);
  };

  const selected = anchor ? { from: anchor, to: undefined } : { from: toDate(from), to: toDate(to) };

  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        setAnchor(null);
      }}
    >
      <PopoverTrigger asChild>
        <Button
          ref={fillRef}
          data-grid-fill=""
          variant="outline"
          className={cn(
            "h-8 w-full min-w-0 justify-start gap-1.5 rounded-[8px] border-[#cfdbec] bg-white px-2.5 text-left text-xs font-normal",
            !isDay(from) && "text-muted-foreground",
            className,
          )}
        >
          <CalendarIcon className="h-3.5 w-3.5 shrink-0 text-gray-500" />
          <span className="truncate">{label}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="z-[200] w-auto p-0" align="start" sideOffset={4}>
        <p className="border-b px-3 py-2 text-center text-xs text-gray-500">
          {anchor ? `Từ ${dmy(toIso(anchor))} — chọn Đến ngày` : "Chọn Từ ngày"}
        </p>
        <Calendar
          mode="range"
          selected={selected}
          onSelect={(_r, day) => pick(day)}
          defaultMonth={toDate(from) ?? new Date()}
          numberOfMonths={2}
          locale={vi}
          captionLayout="dropdown"
          className="rounded-md border-0"
        />
      </PopoverContent>
    </Popover>
  );
}
