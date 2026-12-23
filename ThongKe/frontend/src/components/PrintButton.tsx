import type { RefObject } from "react";
import { Printer } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { printPaper } from "@/lib/printPaper";

/** Nút "In" của các báo cáo — in đúng tờ báo cáo `target` (xem lib/printPaper.ts). */
export function PrintButton({ target, title, disabled }: { target: RefObject<HTMLElement | null>; title: string; disabled?: boolean }) {
  return (
    <Button
      size="sm"
      variant="outline"
      disabled={disabled}
      title="In tờ báo cáo đang xem (chọn máy in hoặc Lưu thành PDF)"
      onClick={() => {
        const el = target.current;
        if (!el) return void toast.error("Chưa có tờ báo cáo để in.");
        try {
          printPaper(el, title);
        } catch {
          toast.error("Không mở được lệnh in.");
        }
      }}
    >
      <Printer className="h-4 w-4" /> In
    </Button>
  );
}
