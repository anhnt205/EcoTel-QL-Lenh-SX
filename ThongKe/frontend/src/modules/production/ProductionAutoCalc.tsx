import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RefreshCw, AlertTriangle } from "lucide-react";
import { toast } from "sonner";
import { useAuthStore } from "@/stores/authStore";
import { cn } from "@/lib/utils";
import { productionService, type AutoCalcStatus } from "./productionService";

/**
 * Sản lượng TỰ TÍNH (2026-12-05, chủ dự án: "Bỏ nút: Tính sản lượng ở màn sản lượng thống kê mà cho tính tự động. Mọi thứ
 * được cập nhật tự động tính. … Thêm icon (refresh) tương đương chính là nút tính sản lượng").
 *
 * Máy chủ tự tính khi Đối chiếu duyệt VÀ khi sửa danh mục đầu vào (ProductionAutoCalcService). Ở đây:
 *  - {@link useAutoCalcStatus}: hỏi trạng thái tự tính mỗi 20 giây; có lượt tính mới → tải lại bảng (không cần F5);
 *  - {@link AutoCalcNotice}: báo tháng nào CHƯA tính được và vì sao (thiếu STD, tỷ trọng…);
 *  - {@link RecalcIconButton}: icon làm mới = tính lại ngay khoảng ngày đang xem (quyền "Thêm" ở Sản lượng thống kê).
 */
export const PRODUCTION_ROWS_KEY = "production-rows-by-date";
const STATUS_KEY = ["production-auto-status"];

const mmyyyy = (m: string) => `${m.slice(5, 7)}/${m.slice(0, 4)}`;
const errorText = (e: unknown) =>
  (e as { response?: { data?: { message?: string } } })?.response?.data?.message ||
  (e as { message?: string })?.message ||
  "Tính lại sản lượng thất bại.";

/** Tháng (yyyy-MM) của trạng thái có giao với khoảng ngày không (bỏ trống = không giới hạn). */
export const monthInRange = (month: string, from?: string, to?: string) =>
  (!from || month >= from.slice(0, 7)) && (!to || month <= to.slice(0, 7));

export function useAutoCalcStatus() {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: STATUS_KEY, queryFn: productionService.autoStatus, refetchInterval: 20_000, staleTime: 10_000 });
  // lượt tự tính mới (thời điểm mới nhất đổi) → tải lại số liệu sản lượng
  const last = (q.data ?? []).reduce((m, s) => (s.at > m ? s.at : m), "");
  const seen = useRef<string>("");
  useEffect(() => {
    if (!last) return;
    if (seen.current && seen.current !== last) qc.invalidateQueries({ queryKey: [PRODUCTION_ROWS_KEY] });
    seen.current = last;
  }, [last, qc]);
  return q;
}

/** Dòng báo các tháng (trong khoảng đang xem) chưa tự tính được. */
export function AutoCalcNotice({ statuses, from, to, className }: { statuses: AutoCalcStatus[] | undefined; from?: string; to?: string; className?: string }) {
  const failed = (statuses ?? []).filter((s) => !s.ok && monthInRange(s.month, from, to));
  if (!failed.length) return null;
  return (
    <div role="alert" className={cn("rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900 dark:border-amber-800 dark:bg-amber-950/40 dark:text-amber-200", className)}>
      {failed.map((s) => (
        <div key={s.month} className="flex gap-2">
          <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-0.5" />
          <span className="whitespace-pre-wrap">
            <strong>Tháng {mmyyyy(s.month)} chưa tự tính được.</strong> {s.message}
          </span>
        </div>
      ))}
    </div>
  );
}

/** Icon làm mới = tính lại ngay các tháng (có chuyến đã duyệt) trong khoảng ngày. Ẩn với người không có quyền "Thêm". */
export function RecalcIconButton({ from, to, className }: { from?: string; to?: string; className?: string }) {
  const canCalc = useAuthStore((s) => Boolean(s.user?.permissions?.production?.c));
  const qc = useQueryClient();
  const recalc = useMutation({
    mutationFn: () => productionService.recalculate(from, to),
    onSuccess: (list) => {
      qc.invalidateQueries({ queryKey: [PRODUCTION_ROWS_KEY] });
      qc.invalidateQueries({ queryKey: STATUS_KEY });
      if (!list.length) {
        toast.info("Không có chuyến đã duyệt nào trong khoảng này để tính.");
        return;
      }
      const bad = list.filter((s) => !s.ok);
      if (bad.length) {
        toast.error(`Chưa tính được ${bad.length}/${list.length} tháng`, {
          description: bad.map((s) => `Tháng ${mmyyyy(s.month)}: ${s.message}`).join("\n"),
          duration: 12_000,
        });
      } else {
        toast.success(`Đã tính lại sản lượng ${list.map((s) => mmyyyy(s.month)).join(", ")}.`);
      }
    },
    onError: (e) => toast.error(errorText(e)),
  });
  if (!canCalc) return null;
  return (
    <button
      type="button"
      onClick={() => recalc.mutate()}
      disabled={recalc.isPending}
      title="Tính lại sản lượng ngay (hệ thống vẫn tự tính khi duyệt chuyến hoặc sửa danh mục)"
      aria-label="Tính lại sản lượng"
      className={cn(
        "inline-flex h-9 w-9 items-center justify-center rounded-lg border border-gray-300 bg-white text-blue-600 shadow-xs hover:bg-blue-50 disabled:opacity-60 dark:border-gray-700 dark:bg-gray-900 dark:hover:bg-gray-800",
        className,
      )}
    >
      <RefreshCw className={cn("h-4 w-4", recalc.isPending && "animate-spin")} />
    </button>
  );
}
