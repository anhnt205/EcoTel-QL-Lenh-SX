import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { Calculator, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { useAuthStore } from "@/stores/authStore";
import { productionService, type CalculationSummary } from "./productionService";

/**
 * Nút "Tính sản lượng" (2026-12-05, chủ dự án: "Chỗ sản lượng thêm nút tính. Ấn vào đó để chủ động tính"; "Chưa cần" tự
 * tính lại khi sửa danh mục). Chọn tháng → máy chủ tính lại cả tháng như lúc tự tính sau khi Đối chiếu duyệt: chỉ chuyến
 * đã duyệt, thay kết quả cũ của tháng. Thiếu khai báo (STD, tỷ trọng…) → hiện đủ danh sách để khai bổ sung, không lưu gì.
 * Chỉ hiện với người có quyền "Thêm" ở Sản lượng thống kê (production:c — máy chủ cũng chặn đúng như vậy).
 */
export const currentMonth = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const errorText = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (e as { message?: string })?.message ||
  "Tính sản lượng thất bại.";

export default function CalculateProductionButton({ defaultMonth }: { defaultMonth?: string }) {
  const canCalc = useAuthStore((s) => Boolean(s.user?.permissions?.production?.c));
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [month, setMonth] = useState(defaultMonth || currentMonth());
  const [result, setResult] = useState<{ ok: true; summary: CalculationSummary } | { ok: false; message: string } | null>(null);

  const calc = useMutation({
    mutationFn: (m: string) => productionService.calculateMonth(m),
    onSuccess: (summary) => {
      setResult({ ok: true, summary });
      toast.success(`Đã tính sản lượng tháng ${month.slice(5, 7)}/${month.slice(0, 4)}.`);
      qc.invalidateQueries({ queryKey: ["production-rows-by-date"] });
    },
    onError: (e) => setResult({ ok: false, message: errorText(e) }),
  });

  if (!canCalc) return null;

  return (
    <>
      <Button
        onClick={() => {
          setResult(null);
          setOpen(true);
        }}
        size="sm"
        className="h-9 gap-1.5 text-xs bg-red-600 hover:bg-red-700 text-white font-semibold shadow-xs"
      >
        <Calculator className="w-3.5 h-3.5" />
        Tính sản lượng
      </Button>
      <Dialog open={open} onOpenChange={(o) => !calc.isPending && setOpen(o)}>
        <DialogContent className="sm:max-w-lg">
          <DialogHeader>
            <DialogTitle>Tính sản lượng</DialogTitle>
            <DialogDescription>
              Tính lại toàn bộ tháng đã chọn từ các chuyến ĐÃ DUYỆT ở Đối chiếu. Kết quả cũ của tháng được thay bằng kết quả mới.
            </DialogDescription>
          </DialogHeader>
          <label className="flex items-center gap-3 text-sm">
            <span className="font-semibold">Tháng</span>
            <input
              type="month"
              value={month}
              onChange={(e) => {
                setMonth(e.target.value);
                setResult(null);
              }}
              className="h-9 rounded-md border border-gray-300 dark:border-gray-700 bg-white dark:bg-gray-900 px-2"
              aria-label="Tháng cần tính"
            />
          </label>
          {result && result.ok && (
            <div role="status" className="rounded-md border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200 space-y-1">
              <div>
                Đã tính xong: <strong>{result.summary.tripCount}</strong> chuyến
                {result.summary.excludedTripCount ? ` (bỏ qua ${result.summary.excludedTripCount} chuyến chưa duyệt)` : ""}.
              </div>
              {result.summary.warnings?.length > 0 && (
                <ul className="list-disc pl-4">
                  {result.summary.warnings.map((w, i) => (
                    <li key={i}>{w}</li>
                  ))}
                </ul>
              )}
            </div>
          )}
          {result && !result.ok && (
            <div role="alert" className="max-h-64 overflow-auto whitespace-pre-wrap rounded-md border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-900 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200">
              {result.message}
            </div>
          )}
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setOpen(false)} disabled={calc.isPending}>
              Đóng
            </Button>
            <Button
              size="sm"
              onClick={() => month && calc.mutate(month)}
              disabled={!month || calc.isPending}
              className="bg-red-600 hover:bg-red-700 text-white gap-1.5"
            >
              {calc.isPending ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Calculator className="w-3.5 h-3.5" />}
              {calc.isPending ? "Đang tính…" : "Tính"}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </>
  );
}
