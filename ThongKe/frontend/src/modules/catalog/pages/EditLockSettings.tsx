import React, { useEffect, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Lock } from "lucide-react";
import api from "@/config/api.config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Khoá sổ hằng tháng (2026-11-30, chủ dự án: "cho phép user chỉnh sửa, và phần hệ thống sẽ cài đặt đến ngày nào đó hàng
 * tháng thì sẽ khoá không cho chỉnh sửa nữa"). Máy chủ: /api/system-settings/edit-lock (EditLockService).
 */
const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;

const EditLockSettingsPage: React.FC = () => {
  const queryClient = useQueryClient();
  const { data, isLoading } = useQuery({
    queryKey: ["edit-lock"],
    queryFn: async () => unwrap<{ lockDay: number | null }>(await api.get("/system-settings/edit-lock")),
  });
  const [value, setValue] = useState<string>("");
  useEffect(() => {
    setValue(data?.lockDay != null ? String(data.lockDay) : "");
  }, [data?.lockDay]);

  const save = useMutation({
    mutationFn: async (lockDay: number | null) =>
      unwrap<{ lockDay: number | null }>(await api.put("/system-settings/edit-lock", { lockDay })),
    onSuccess: (r) => {
      queryClient.invalidateQueries({ queryKey: ["edit-lock"] });
      toast.success(r?.lockDay ? `Đã đặt khoá sổ vào ngày ${r.lockDay} hằng tháng` : "Đã bỏ khoá sổ");
    },
    onError: (e: any) => toast.error(e?.response?.data?.message || e?.message || "Lưu thất bại"),
  });

  const onSave = () => {
    const t = value.trim();
    if (t === "") return save.mutate(null);
    const n = Number(t);
    if (!Number.isInteger(n) || n < 1 || n > 28) {
      toast.warning("Ngày khoá sổ phải là số nguyên từ 1 đến 28 (hoặc để trống để không khoá).");
      return;
    }
    save.mutate(n);
  };

  const day = data?.lockDay ?? null;
  const today = new Date();
  const prev = new Date(today.getFullYear(), today.getMonth() - 1, 1);
  const prevLabel = `${prev.getMonth() + 1}/${prev.getFullYear()}`;
  const lastEditable = day ? `${String(day).padStart(2, "0")}/${String(today.getMonth() + 1).padStart(2, "0")}/${today.getFullYear()}` : null;
  const prevLocked = day != null && today.getDate() > day;

  return (
    <div className="p-6 space-y-5 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
          <Lock className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">KHOÁ SỔ HẰNG THÁNG</h1>
          <p className="text-xs text-gray-500">
            Qua ngày khoá sổ, số liệu chuyến của THÁNG TRƯỚC không thêm / sửa / xoá được nữa (Nhập liệu Vận tải, Khai thác,
            Đối chiếu).
          </p>
        </div>
      </div>

      <div className="bg-white dark:bg-gray-900 p-5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm max-w-xl space-y-4">
        <label className="block text-sm font-semibold text-gray-800 dark:text-gray-200">
          Ngày khoá sổ hằng tháng (1–28)
        </label>
        <div className="flex items-center gap-3">
          <Input
            type="number"
            min={1}
            max={28}
            placeholder="Để trống = không khoá"
            value={value}
            disabled={isLoading}
            onChange={(e) => setValue(e.target.value)}
            className="w-48"
          />
          <Button onClick={onSave} disabled={save.isPending || isLoading}>
            Lưu
          </Button>
        </div>
        <div className="text-xs text-gray-600 dark:text-gray-400 space-y-1">
          <p>
            Ví dụ ngày <b>5</b>: số liệu tháng 11 sửa được tới hết ngày 05/12; từ 06/12 tháng 11 bị khoá. Tháng hiện tại luôn sửa
            được. Muốn mở lại tháng đã khoá thì tăng ngày khoá sổ hoặc để trống.
          </p>
          {day == null ? (
            <p className="text-amber-700">Hiện CHƯA khoá sổ — mọi tháng đều sửa được.</p>
          ) : prevLocked ? (
            <p className="text-rose-700">
              Hiện tại: tháng {prevLabel} và các tháng trước đó ĐÃ KHOÁ (qua ngày {lastEditable}).
            </p>
          ) : (
            <p className="text-emerald-700">
              Hiện tại: tháng {prevLabel} còn sửa được tới hết ngày {lastEditable}.
            </p>
          )}
        </div>
      </div>
    </div>
  );
};

export default EditLockSettingsPage;
