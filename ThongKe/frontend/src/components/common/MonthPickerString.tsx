import React, { useState } from "react";
import { Calendar as CalendarIcon, ChevronLeft, ChevronRight } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { cn } from "@/lib/utils";

/**
 * Ô chọn THÁNG (2026-12-19, chủ dự án: "tên Thời gian và bên trong chọn Tháng thôi") — cùng dáng nút với DatePickerString (ô lịch
 * có sẵn), bấm mở bảng 12 tháng + mũi tên đổi năm. value / onChange dạng "yyyy-MM".
 */
export const MonthPickerString: React.FC<{ value: string; onChange: (ym: string) => void; className?: string }> = ({ value, onChange, className }) => {
  const [open, setOpen] = useState(false);
  const [y0, m0] = value.split("-").map(Number);
  const [year, setYear] = useState(y0 || new Date().getFullYear());
  return (
    <Popover
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) setYear(y0 || new Date().getFullYear());
      }}
    >
      <PopoverTrigger asChild>
        <Button
          variant="outline"
          className={cn("justify-start text-left font-normal gap-1.5 h-9 text-xs px-3 bg-white dark:bg-gray-900 border-gray-200 dark:border-gray-800", className)}
        >
          <CalendarIcon className="w-3.5 h-3.5 shrink-0 text-gray-500" />
          <span>{y0 && m0 ? `Tháng ${String(m0).padStart(2, "0")}/${y0}` : "Chọn tháng"}</span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-60 p-3 z-40" align="start" sideOffset={4}>
        <div className="mb-2 flex items-center justify-between">
          <button type="button" aria-label="Năm trước" onClick={() => setYear((y) => y - 1)} className="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-800">
            <ChevronLeft className="h-4 w-4" />
          </button>
          <span className="text-sm font-semibold">{year}</span>
          <button type="button" aria-label="Năm sau" onClick={() => setYear((y) => y + 1)} className="rounded p-1 hover:bg-gray-100 dark:hover:bg-gray-800">
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
        <div className="grid grid-cols-3 gap-1.5">
          {Array.from({ length: 12 }, (_, i) => i + 1).map((m) => {
            const on = year === y0 && m === m0;
            return (
              <button
                key={m}
                type="button"
                onClick={() => {
                  onChange(`${year}-${String(m).padStart(2, "0")}`);
                  setOpen(false);
                }}
                className={cn(
                  "h-8 rounded-md text-xs font-medium",
                  on ? "bg-blue-600 text-white" : "text-gray-700 hover:bg-blue-50 dark:text-gray-200 dark:hover:bg-gray-800",
                )}
              >
                Tháng {m}
              </button>
            );
          })}
        </div>
      </PopoverContent>
    </Popover>
  );
};
