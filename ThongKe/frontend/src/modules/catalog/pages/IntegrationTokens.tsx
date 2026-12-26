import React, { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Copy, KeyRound, ShieldOff } from "lucide-react";
import api from "@/config/api.config";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";

/**
 * Token KẾT NỐI: Thống kê cấp cho phần mềm khác (Điều phối, Quản lý tài sản) lấy dữ liệu — mỗi bên một token riêng
 * (2026-12-26, chủ dự án: "Token được sinh ở nguyên Thống kê"). Chỉ quản trị. Token chỉ ĐỌC 3 API (Năng suất PXVT, sản lượng từng xe, nhiên liệu từng xe); hiện bản rõ ĐÚNG MỘT LẦN, máy chủ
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

/**
 * Địa chỉ gọi thẳng trong máy chủ, không vòng ra IP công cộng: các phần mềm cùng máy chạy trong container Docker, 172.17.0.1 là cổng ra máy chủ của
 * mọi container (mặc định của Docker trên Linux). Trang mở qua tên miền (không có số cổng) thì không suy ra được cổng → null.
 */
const diaChiCungMay = (congCong: string): string | null => {
  try {
    const u = new URL(congCong);
    if (!u.port) return null;
    u.protocol = "http:";
    u.hostname = "172.17.0.1";
    return u.toString().replace(/\/$/, "");
  } catch {
    return null;
  }
};

const STATUS: Record<TokenView["status"], { label: string; cls: string }> = {
  ACTIVE: { label: "Đang hiệu lực", cls: "bg-emerald-100 text-emerald-800" },
  EXPIRED: { label: "Hết hạn", cls: "bg-amber-100 text-amber-800" },
  REVOKED: { label: "Đã thu hồi", cls: "bg-rose-100 text-rose-800" },
};

const copy = async (text: string, what: string) => {
  let ok = false;
  try {
    await navigator.clipboard.writeText(text);
    ok = true;
  } catch {
    // Trang chạy http (không có navigator.clipboard) — sao chép qua ô ẩn
    const el = document.createElement("textarea");
    el.value = text;
    el.style.position = "fixed";
    el.style.opacity = "0";
    document.body.appendChild(el);
    el.select();
    ok = document.execCommand("copy");
    el.remove();
  }
  if (ok) toast.success(`Đã sao chép ${what}`);
  else toast.error("Trình duyệt không cho sao chép tự động — hãy bôi đen và sao chép tay.");
};

const IntegrationTokensPage: React.FC = () => {
  const queryClient = useQueryClient();
  const [name, setName] = useState("Tài sản");
  const [days, setDays] = useState("365");
  const [revokeOthers, setRevokeOthers] = useState(false); // tích = cắt kết nối của MỌI phần mềm đang dùng token cũ
  const [cungMay, setCungMay] = useState(true); // phần mềm nhận token đặt cùng máy chủ với Thống kê hay máy chủ khác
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
    if (tokens.some((t) => t.status === "ACTIVE") && revokeOthers) {
      if (!window.confirm("Thu hồi MỌI token đang hiệu lực? Mọi phần mềm đang dùng token cũ (Điều phối, Tài sản) sẽ mất kết nối ngay.")) return;
    }
    generate.mutate();
  };

  const onRevoke = (t: TokenView) => {
    if (!window.confirm(`Thu hồi token "${t.name}" (${t.tokenPrefix}…)? Phần mềm đang dùng token này sẽ bị từ chối ngay.`)) return;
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
  const noiBo = diaChiCungMay(apiBase);
  const diaChi = cungMay && noiBo ? noiBo : apiBase;
  const forbidden = (error as any)?.response?.status === 403;

  return (
    <div className="p-6 space-y-5 bg-slate-50/50 dark:bg-gray-950 min-h-screen">
      <div className="flex items-center gap-3">
        <div className="w-10 h-10 rounded-xl bg-blue-100 text-blue-700 flex items-center justify-center">
          <KeyRound className="w-5 h-5" />
        </div>
        <div>
          <h1 className="text-lg font-bold text-gray-900 dark:text-gray-100">TOKEN KẾT NỐI</h1>
          <p className="text-xs text-gray-500">
            Cấp token chỉ-đọc để Điều phối, Quản lý tài sản… lấy số liệu từ Thống kê. Mỗi phần mềm nên có một token riêng để thu hồi riêng được.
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
            <label className="block text-xs text-gray-600">Tên gợi nhớ (cấp cho ai)</label>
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
        <fieldset className="space-y-1 text-xs text-gray-700 dark:text-gray-300">
          <legend className="text-gray-600">Phần mềm nhận token đặt ở đâu</legend>
          <div className="flex flex-wrap gap-x-5 gap-y-1">
            <label className="flex items-center gap-2">
              <input type="radio" name="noi-dat" checked={cungMay} onChange={() => setCungMay(true)} />
              Cùng máy chủ với Thống kê
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" name="noi-dat" checked={!cungMay} onChange={() => setCungMay(false)} />
              Máy chủ khác
            </label>
          </div>
          <div className="text-gray-500">
            {!cungMay
              ? "Dùng địa chỉ công cộng của Thống kê, máy chủ kia phải ra được địa chỉ này."
              : noiBo
                ? "Dùng địa chỉ nội bộ, dữ liệu không đi ra ngoài máy chủ."
                : "Trang đang mở qua tên miền nên chưa biết cổng nội bộ, tạm dùng địa chỉ công cộng."}
          </div>
        </fieldset>
        <label className="flex items-center gap-2 text-xs text-gray-700 dark:text-gray-300">
          <input type="checkbox" checked={revokeOthers} onChange={(e) => setRevokeOthers(e.target.checked)} />
          Thu hồi mọi token còn hiệu lực trước đó (cắt kết nối của các phần mềm đang dùng)
        </label>

        {fresh && (
          <div className="rounded-lg border border-amber-300 bg-amber-50 p-3 space-y-4">
            <div className="flex items-start justify-between gap-2">
              <div className="text-xs font-semibold text-amber-900">
                Token mới — chỉ hiện MỘT lần. Sao chép ngay; đóng trang là không xem lại được (chỉ sinh lại).
              </div>
              <Button size="sm" variant="ghost" onClick={() => setFresh(null)}>
                Ẩn
              </Button>
            </div>
            <div className="space-y-2">
              <div className="text-xs font-semibold text-gray-800">1. Token — dán vào ô «Token» của phần mềm kia</div>
              <code className="block break-all rounded bg-white border border-amber-200 px-2 py-1.5 text-sm select-all">{fresh}</code>
              <Button onClick={() => copy(fresh, "token")}>
                <Copy className="w-4 h-4 mr-1" /> Sao chép token
              </Button>
            </div>
            <div className="space-y-1 border-t border-amber-200 pt-3">
              <div className="text-xs text-gray-700">2. Địa chỉ API Thống kê ({diaChi === noiBo ? "cùng máy chủ" : "máy chủ khác"}) — dán vào ô «Địa chỉ», không phải ô Token</div>
              <div className="flex flex-wrap items-center gap-2">
                <code className="break-all rounded bg-white border border-gray-200 px-2 py-1 text-xs select-all">{diaChi}</code>
                <Button size="sm" variant="outline" onClick={() => copy(diaChi, "địa chỉ API")}>
                  Sao chép địa chỉ
                </Button>
              </div>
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
        <div className="text-sm font-semibold text-gray-800 dark:text-gray-200">Cách phần mềm khác gọi</div>
        <p>
          Gửi kèm header <code>Authorization: Bearer &lt;token&gt;</code> (token dạng <code>tkx_…</code>, 47 ký tự). Địa chỉ gốc API:{" "}
          <code className="select-all">{apiBase}</code>
          {noiBo && (
            <>
              , phần mềm cùng máy chủ có thể dùng <code className="select-all">{noiBo}</code>
            </>
          )}
        </p>
        <ul className="list-disc pl-5 space-y-1">
          <li>
            <code>GET /production/fuel-settlement?year=&amp;month=</code> — Năng suất PXVT
          </li>
          <li>
            <code>GET /transport-reports/quick-production?fromDate=&amp;toDate=</code> — sản lượng từng xe (Digital Twin, Tài sản)
          </li>
          <li>
            <code>GET /transport-reports/fuel-usage?fromDate=&amp;toDate=</code> — nhiên liệu đầu ca, lĩnh, cuối ca từng xe, máy xúc (Tài sản)
          </li>
        </ul>
        <p>
          Token chỉ đọc đúng 3 API trên, không ghi / xoá, không dùng được API khác (trả 403). Token sai / hết hạn / đã thu hồi trả 401.
          Máy chủ chỉ lưu băm, không xem lại được token cũ.
        </p>
      </div>
    </div>
  );
};

export default IntegrationTokensPage;
