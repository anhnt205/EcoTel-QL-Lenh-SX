import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, KeyRound, ShieldOff } from "lucide-react";
import api from "@/config/api.config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Token LIÊN THÔNG cho Điều phối (2026-12-26, chủ dự án: "thêm tab sinh token" — như Quản lý tài sản cấp token cho Điều phối).
 * Chỉ quản trị. Token chỉ ĐỌC 2 API (Năng suất PXVT, sản lượng từng xe cho Digital Twin); hiện bản rõ ĐÚNG MỘT LẦN, máy chủ
 * chỉ giữ băm. Máy chủ: /api/system-settings/integration-tokens (IntegrationTokenService).
 */
interface TokenView {
  id: number;
  name: string;
  tokenPrefix: string;
  status: "ACTIVE" | "EXPIRED" | "REVOKED";
  createdAt: string;
  createdBy?: string;
  expiresAt: string;
  revokedAt?: string;
  revokedBy?: string;
  lastUsedAt?: string;
}

const unwrap = <T,>(res: { data?: { data?: T } }): T => res.data?.data as T;
const fmt = (s?: string) => (s ? new Date(s).toLocaleString("vi-VN", { hour12: false }) : "—");
const errMsg = (e: any) => e?.response?.data?.message || e?.message || "Thao tác thất bại";

const STATUS: Record<TokenView["status"], { label: string; cls: string }> = {
  ACTIVE: { label: "Đang hiệu lực", cls: "bg-emerald-100 text-emerald-800" },
  EXPIRED: { label: "Hết hạn", cls: "bg-amber-100 text-amber-800" },
  REVOKED: { label: "Đã thu hồi", cls: "bg-rose-100 text-rose-800" },
};

const copy = async (text: string, what: string) => {
  try {
    await navigator.clipboard.writeText(text);
    toast.success(`Đã sao chép ${what}`);
  } catch {
    toast.error("Trình duyệt không cho sao chép tự động — hãy bôi đen và sao chép tay.");
  }
};

const IntegrationTokensPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("Điều phối bản thật");
  const [days, setDays] = useState("365");
  const [revokeOthers, setRevokeOthers] = useState(true);
  const [fresh, setFresh] = useState<string | null>(null); // bản rõ vừa sinh — chỉ giữ trong bộ nhớ trang

  const { data: tokens = [], isLoading, error } = useQuery({
    queryKey: ["integration-tokens"],
    queryFn: async () => unwrap<TokenView[]>(await api.get("/system-settings/integration-tokens")) ?? [],
  });

  const generate = useMutation({
    mutationFn: async () =>
      unwrap<{ info: TokenView; token: string }>(
        await api.post("/system-settings/integration-tokens", {
          name: name.trim(),
          expiresInDays: Number(days),
          revokeOthers,
        })
      ),
    onSuccess: (r) => {
      setFresh(r.token);
      queryClient.invalidateQueries({ queryKey: ["integration-tokens"] });
      toast.success("Đã sinh token — hãy sao chép ngay, sẽ không hiện lại.");
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const revoke = useMutation({
    mutationFn: async (id: number) => api.delete(`/system-settings/integration-tokens/${id}`),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["integration-tokens"] });
      toast.success("Đã thu hồi token");
    },
    onError: (e) => toast.error(errMsg(e)),
  });

  const onGenerate = () => {
    const n = Number(days);
    if (!name.trim()) return toast.warning("Nhập tên gợi nhớ cho token.");
    if (!Number.isInteger(n) || n < 1 || n > 730) return toast.warning("Thời hạn phải là số ngày từ 1 đến 730.");
    if (tokens.some((t) => t.status === "ACTIVE") && !revokeOthers) {
      if (!window.confirm("Đang có token còn hiệu lực. Sinh thêm token mới mà KHÔNG thu hồi token cũ?")) return;
    }
    generate.mutate();
  };

  const onRevoke = (t: TokenView) => {
    if (!window.confirm(`Thu hồi token "${t.name}" (${t.tokenPrefix}…)? Điều phối đang dùng token này sẽ bị từ chối ngay.`)) return;
    revoke.mutate(t.id);
  };

  const apiBase = (() => {
    const b = String(api.defaults.baseURL ?? "");
    try {
      return new URL(b, window.location.origin).toString().replace(/\/$/, "");
    } catch {
      return b;
    }
  })();
  const forbidden = (error as any)?.response?.status === 403;

  return (
    <div className="p-6 space-y-5 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
          <KeyRound className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">TOKEN LIÊN THÔNG CHO ĐIỀU PHỐI</h1>
          <p className="text-xs text-gray-500">
            Cấp token chỉ-đọc để Điều phối ở máy khác lấy số liệu Năng suất PXVT và sản lượng từng xe (Digital Twin) từ Thống kê.
          </p>
        </div>
      </div>

      {forbidden && (
        <div className="rounded-lg border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
          Chỉ quản trị mới sinh / xem / thu hồi được token liên thông.
        </div>
      )}

      <div className="bg-white dark:bg-gray-900 p-5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm max-w-3xl space-y-4">
        <div className="text-sm font-semibold text-gray-800 dark:text-gray-200">Sinh token mới</div>
        <div className="flex flex-wrap items-end gap-3">
          <div className="space-y-1">
            <label className="block text-xs text-gray-600">Tên gợi nhớ</label>
            <Input value={name} onChange={(e) => setName(e.target.value)} className="w-64" maxLength={150} />
          </div>
          <div className="space-y-1">
            <label className="block text-xs text-gray-600">Hạn dùng (ngày, tối đa 730)</label>
            <Input type="number" min={1} max={730} value={days} onChange={(e) => setDays(e.target.value)} className="w-40" />
          </div>
          <Button onClick={onGenerate} disabled={generate.isPending || forbidden}>
            Sinh token
          </Button>
        </div>
        <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={revokeOthers} onChange={(e) => setRevokeOthers(e.target.checked)} />
          Thu hồi các token còn hiệu lực trước đó (dùng khi "sinh lại")
        </label>

        {fresh && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-2">
            <div className="text-xs font-semibold text-amber-900">
              Token mới — chỉ hiện MỘT lần. Sao chép và dán vào Điều phối ngay; đóng trang là không xem lại được (chỉ sinh lại).
            </div>
            <div className="flex items-center gap-2">
              <code className="flex-1 break-all rounded bg-white border border-amber-200 px-2 py-1.5 text-xs select-all">{fresh}</code>
              <Button size="sm" variant="outline" onClick={() => copy(fresh, "token")}>
                <Copy className="w-4 h-4 mr-1" /> Sao chép
              </Button>
              <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
                Ẩn
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="bg-white dark:bg-gray-900 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm overflow-x-auto max-w-5xl">
        <table className="w-full text-sm">
          <thead className="bg-gray-50 dark:bg-gray-800 text-xs text-gray-600">
            <tr>
              {["Tên", "Token", "Trạng thái", "Sinh lúc / bởi", "Hết hạn", "Dùng lần cuối", "Thu hồi", ""].map((h) => (
                <th key={h} className="px-3 py-2 text-left font-semibold whitespace-nowrap">
                  {h}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {isLoading && (
              <tr>
                <td colSpan={8} className="px-3 py-4 text-center text-gray-500">
                  Đang tải…
                </td>
              </tr>
            )}
            {!isLoading && tokens.length === 0 && (
              <tr>
                <td colSpan={8} className="px-3 py-4 text-center text-gray-500">
                  Chưa có token nào.
                </td>
              </tr>
            )}
            {tokens.map((t) => (
              <tr key={t.id} className="border-t border-gray-100 dark:border-gray-800">
                <td className="px-3 py-2 font-medium">{t.name}</td>
                <td className="px-3 py-2 font-mono text-xs">{t.tokenPrefix}…</td>
                <td className="px-3 py-2">
                  <span className={`rounded px-2 py-0.5 text-xs font-semibold ${STATUS[t.status].cls}`}>{STATUS[t.status].label}</span>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {fmt(t.createdAt)}
                  <div className="text-xs text-gray-500">{t.createdBy ?? "—"}</div>
                </td>
                <td className="px-3 py-2 whitespace-nowrap">{fmt(t.expiresAt)}</td>
                <td className="px-3 py-2 whitespace-nowrap">{fmt(t.lastUsedAt)}</td>
                <td className="px-3 py-2 whitespace-nowrap">
                  {t.revokedAt ? (
                    <>
                      {fmt(t.revokedAt)}
                      <div className="text-xs text-gray-500">{t.revokedBy ?? "—"}</div>
                    </>
                  ) : (
                    "—"
                  )}
                </td>
                <td className="px-3 py-2">
                  {t.status === "ACTIVE" && (
                    <Button size="sm" variant="outline" onClick={() => onRevoke(t)} disabled={revoke.isPending}>
                      <ShieldOff className="w-4 h-4 mr-1" /> Thu hồi
                    </Button>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="bg-white dark:bg-gray-900 p-5 rounded-xl border border-gray-200 dark:border-gray-800 shadow-sm max-w-3xl space-y-2 text-xs text-gray-700 dark:text-gray-300">
        <div className="text-sm font-semibold text-gray-800 dark:text-gray-200">Cách Điều phối gọi</div>
        <p>
          Gửi kèm header <code>Authorization: Bearer &lt;token&gt;</code> (token dạng <code>tkx_…</code>, 47 ký tự). Địa chỉ gốc API:{" "}
          <code className="select-all">{apiBase}</code>
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <code>GET /production/fuel-settlement?year=&amp;month=</code> — Năng suất PXVT
          </li>
          <li>
            <code>GET /transport-reports/quick-production?fromDate=&amp;toDate=</code> — sản lượng từng xe (Digital Twin)
          </li>
        </ul>
        <p>
          Token chỉ đọc đúng 2 API trên, không ghi / xoá, không dùng được API khác (trả 403). Token sai / hết hạn / đã thu hồi trả 401.
          Máy chủ chỉ lưu băm, không xem lại được token cũ.
        </p>
      </div>
    </div>
  );
};

export default IntegrationTokensPage;
