import React, { useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { RotateCcw } from "lucide-react";
import { toast } from "sonner";
import api from "@/config/api.config";
import { useAuthStore } from "@/stores/authStore";
import { applyColumnOrder, moveColumn, parseColumnOrder, serializeColumnOrder } from "../shared/columnOrder";

/**
 * KÉO THẢ ĐỔI THỨ TỰ CỘT của bảng nhập liệu, LƯU THEO TÀI KHOẢN trên máy chủ (`/api/ui-layouts/{key}`) — 2026-12-04, chủ dự án:
 * "lưu theo từng account, ai sắp xếp kéo thả sao thì lưu dấu lại", "để sau họ vào không cần kéo thả lại", "kéo thứ tự nhé".
 * Kéo tiêu đề cột thả lên cột khác: vạch xanh cho biết cột sẽ đứng trước/sau cột đó. Chỉ hiện vạch, không xô dịch bảng khi
 * đang kéo (bảng Đối chiếu từng bị chê "giật giật" vì vậy).
 *
 * Thứ tự cột = thứ tự DÁN từ Excel (dán theo các cột đang hiện, từ trái sang phải).
 */
export function useFlatColumnOrder(layoutKey: string, enabled: boolean, /** tăng khi đổi thứ tự MẶC ĐỊNH — xem parseColumnOrder */ version = 1) {
  const qc = useQueryClient();
  const user = useAuthStore((s) => s.user);
  const queryKey = ["uiLayout", layoutKey, user?.username ?? "", version];
  const { data: saved = null } = useQuery({
    queryKey,
    enabled: enabled && !!user,
    staleTime: Infinity,
    queryFn: async () => {
      const res = await api.get(`/ui-layouts/${layoutKey}`);
      return parseColumnOrder((res.data?.data?.value as string | null | undefined) ?? null, version);
    },
  });
  const save = useMutation({
    mutationFn: async (order: string[] | null) => {
      await api.put(`/ui-layouts/${layoutKey}`, { value: order ? serializeColumnOrder(order, version) : null });
    },
    onError: () => toast.error("Không lưu được thứ tự cột lên máy chủ — lần sau mở lại có thể về thứ tự cũ."),
  });
  const setOrder = (order: string[] | null) => {
    qc.setQueryData(queryKey, order);
    save.mutate(order);
  };

  const { thProps, thClass } = useColumnDrag(setOrder);

  /** Sắp `cols` theo thứ tự đã lưu của tài khoản. */
  const ordered = <C extends { key: string }>(cols: C[]): C[] => {
    const byKey = new Map(cols.map((c) => [c.key, c]));
    return applyColumnOrder(cols.map((c) => c.key), saved).map((k) => byKey.get(k)!);
  };

  return { saved, ordered, thProps, thClass, isCustom: !!saved, reset: () => setOrder(null) };
}

/**
 * Phần KÉO THẢ tiêu đề cột (dùng chung: thứ tự lưu theo tài khoản ở máy chủ — useFlatColumnOrder; hoặc lưu theo máy tính — bảng
 * Sản lượng). `onMove` nhận thứ tự cột mới sau khi thả.
 */
export function useColumnDrag(onMove: (order: string[]) => void) {
  const [drag, setDrag] = useState<string | null>(null);
  const [over, setOver] = useState<{ key: string; before: boolean } | null>(null);
  const blocked = useRef(false);

  /** Thuộc tính gắn lên <th> của cột `key`; `allKeys` = mọi cột (kể cả cột đang ẩn) theo thứ tự hiện tại. */
  const thProps = (key: string, allKeys: string[], canDrop?: (from: string, to: string) => boolean): React.ThHTMLAttributes<HTMLTableCellElement> => ({
    draggable: true,
    // nhấn chuột vào tay nắm đổi độ rộng / nút / ô nhập trong tiêu đề thì KHÔNG bắt đầu kéo cột (2026-12-17, bảng Đối chiếu)
    onMouseDown: (e) => {
      blocked.current = !!(e.target as HTMLElement).closest("button:not([data-drag-ok]), input, select, textarea, [role=separator]");
    },
    onDragStart: (e) => {
      // kéo từ nút (lọc / ⋯) hoặc tay nắm đổi độ rộng thì không tính
      if (blocked.current || (e.target as HTMLElement).closest("button:not([data-drag-ok])")) return void e.preventDefault();
      setDrag(key);
      e.dataTransfer.effectAllowed = "move";
      e.dataTransfer.setData("text/plain", key);
    },
    onDragOver: (e) => {
      if (!drag || drag === key) return;
      if (canDrop && !canDrop(drag, key)) return; // khác nhóm cột: không cho thả (không preventDefault → con trỏ "cấm")
      e.preventDefault();
      e.dataTransfer.dropEffect = "move";
      const r = e.currentTarget.getBoundingClientRect();
      const before = e.clientX < r.left + r.width / 2;
      if (over?.key !== key || over.before !== before) setOver({ key, before });
    },
    onDragLeave: (e) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node)) setOver((o) => (o?.key === key ? null : o));
    },
    onDrop: (e) => {
      e.preventDefault();
      const from = drag;
      const target = over;
      setDrag(null);
      setOver(null);
      if (from && target && from !== target.key) onMove(moveColumn(allKeys, from, target.key, target.before));
    },
    onDragEnd: () => {
      setDrag(null);
      setOver(null);
    },
  });

  /** class thêm cho <th>: mờ cột đang kéo, vạch xanh bên trái/phải cột sẽ thả */
  const thClass = (key: string) =>
    drag === key ? "opacity-40" : over?.key === key ? (over.before ? "shadow-[inset_3px_0_0_#2563eb]" : "shadow-[inset_-3px_0_0_#2563eb]") : "";

  return { thProps, thClass };
}

/** Nút "Thứ tự cột mặc định" — chỉ hiện khi tài khoản đã tự sắp thứ tự cột. */
export function ColumnOrderReset({ show, onReset }: { show: boolean; onReset: () => void }) {
  if (!show) return null;
  return (
    <button
      type="button"
      onClick={() => window.confirm("Đưa các cột về thứ tự mặc định?") && onReset()}
      title="Bỏ thứ tự cột đã kéo thả, về thứ tự mặc định"
      className="inline-flex h-8 items-center gap-1.5 rounded-md border border-gray-300 bg-white px-2.5 text-xs font-semibold text-gray-700 hover:bg-gray-50 dark:border-gray-700 dark:bg-gray-900 dark:text-gray-200"
    >
      <RotateCcw className="h-3.5 w-3.5" />
      Thứ tự cột mặc định
    </button>
  );
}
