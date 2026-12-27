import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { ArrowLeft, ChevronDown, FileCheck2, PenLine, Printer, RefreshCw, RotateCcw, Search, XCircle } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { useConfirmDialog } from "@/components/ui/confirm-dialog";
import { useEmbedAutoHeight } from "@/hooks/useEmbedAutoHeight";
import DocFrame, { type DocFrameHandle } from "./DocFrame";
import { signService, type SignRequest, type SignStatus } from "./signService";
import { screenHeight } from "./viewport";

/** Menu "Ký duyệt" (2026-12-27): biên bản được gửi cho tôi ký, đã xử lý, và biên bản tôi đã trình. */

/** Bỏ dấu + chữ thường để gõ "bang tai" vẫn ra "Băng tải". */
const fold = (s: string) => s.normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/đ/gi, "d").toLowerCase();

export const filterRequests = (rows: SignRequest[], keyword: string, status: SignStatus | ""): SignRequest[] => {
  const key = fold(keyword.trim());
  return rows.filter((r) => (!status || r.status === status) && (!key || fold(r.title).includes(key)));
};

const STATUS: Record<SignStatus, { label: string; className: string }> = {
  PENDING: { label: "Chờ ký", className: "bg-amber-100 text-amber-800" },
  SIGNED: { label: "Đã ký", className: "bg-emerald-100 text-emerald-800" },
  REJECTED: { label: "Từ chối", className: "bg-rose-100 text-rose-800" },
  CANCELLED: { label: "Đã thu hồi", className: "bg-slate-200 text-slate-600" },
};

const at = (v: string | null) => (v ? dayjs(v).format("HH:mm DD/MM/YYYY") : "");
const errorMessage = (e: unknown) => (e as { response?: { data?: { message?: string } } }).response?.data?.message || "Không thực hiện được, thử lại.";

/** Biên bản đang chờ CHÍNH TÔI ký. */
export const waitingForMe = (r: SignRequest) => r.status === "PENDING" && r.tasks.some((t) => t.mine && t.status === "PENDING");

const Badge = ({ status }: { status: SignStatus }) => (
  <span className={`whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-semibold ${STATUS[status].className}`}>{STATUS[status].label}</span>
);

type Tab = "cho-ky" | "da-xu-ly" | "da-trinh";

export default function SignApprovalPage() {
  const client = useQueryClient();
  const ref = useRef<HTMLDivElement>(null);
  useEmbedAutoHeight(ref, 40);
  const [params, setParams] = useSearchParams();
  const [tab, setTab] = useState<Tab>("cho-ky");
  const openId = Number(params.get("bb")) || null;
  const inbox = useQuery({ queryKey: ["report-signs", "inbox"], queryFn: signService.inbox, staleTime: 0, refetchInterval: 60_000 });
  const sent = useQuery({ queryKey: ["report-signs", "sent"], queryFn: signService.sent, staleTime: 0, enabled: tab === "da-trinh" });
  const pending = useMemo(() => (inbox.data ?? []).filter(waitingForMe), [inbox.data]);
  const done = useMemo(() => (inbox.data ?? []).filter((r) => !waitingForMe(r) && r.status !== "CANCELLED"), [inbox.data]);
  const [keyword, setKeyword] = useState("");
  const [status, setStatus] = useState<SignStatus | "">("");
  const all = tab === "cho-ky" ? pending : tab === "da-xu-ly" ? done : (sent.data ?? []);
  const rows = filterRequests(all, keyword, status);
  const filtering = !!keyword.trim() || !!status;
  const query = tab === "da-trinh" ? sent : inbox;
  const open = (id: number | null) => setParams(id ? { bb: String(id) } : {}, { replace: true });

  const tabs: { key: Tab; label: string }[] = [
    { key: "cho-ky", label: `Chờ tôi ký (${pending.length})` },
    { key: "da-xu-ly", label: "Đã xử lý" },
    { key: "da-trinh", label: "Tôi đã trình" },
  ];

  return (
    <div className="min-h-full bg-[#eef2f9] p-3">
      <div ref={ref}>
        {openId ? (
          <SignDetailView id={openId} onBack={() => open(null)} />
        ) : (
          <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
            <div className="flex flex-wrap items-center gap-x-8 gap-y-2 border-b border-slate-200 px-5 pt-1">
              <h1 className="py-3 text-2xl font-bold text-[#0b2154]">Ký duyệt báo cáo</h1>
              <div className="flex gap-7 self-stretch" role="tablist">
                {tabs.map((t) => (
                  <button
                    key={t.key}
                    type="button"
                    role="tab"
                    aria-selected={tab === t.key}
                    onClick={() => setTab(t.key)}
                    className={`border-b-2 px-1 py-3 text-[15px] font-medium ${tab === t.key ? "border-blue-600 text-blue-600" : "border-transparent text-slate-700 hover:text-blue-600"}`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
              <div className="ml-auto flex flex-wrap items-center gap-3 py-2">
                <label className="flex h-10 w-72 items-center gap-2 rounded-lg border border-slate-300 bg-white px-3 text-sm focus-within:border-blue-500">
                  <Search className="h-4 w-4 shrink-0 text-slate-500" />
                  <input value={keyword} onChange={(e) => setKeyword(e.target.value)} placeholder="Tìm tên biên bản..." className="w-full bg-transparent outline-none placeholder:text-slate-400" />
                </label>
                <div className="relative">
                  <select
                    aria-label="Lọc theo trạng thái"
                    value={status}
                    onChange={(e) => setStatus(e.target.value as SignStatus | "")}
                    className="h-10 w-44 appearance-none rounded-lg border border-slate-300 bg-white pl-4 pr-9 text-sm text-slate-700 outline-none focus:border-blue-500"
                  >
                    <option value="">Trạng thái</option>
                    {(Object.keys(STATUS) as SignStatus[]).map((k) => (
                      <option key={k} value={k}>{STATUS[k].label}</option>
                    ))}
                  </select>
                  <ChevronDown className="pointer-events-none absolute right-3 top-3 h-4 w-4 text-slate-500" />
                </div>
                <button
                  type="button"
                  title="Tải lại"
                  onClick={() => void client.invalidateQueries({ queryKey: ["report-signs"] })}
                  className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-700 hover:bg-slate-100"
                >
                  <RefreshCw className={`h-5 w-5 ${query.isFetching ? "animate-spin" : ""}`} />
                </button>
              </div>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[720px] text-sm">
                <thead className="bg-slate-50 text-left font-semibold text-slate-600">
                  <tr className="border-b border-slate-200">
                    <th className="w-[28%] px-5 py-4">Tên biên bản</th>
                    <th className="w-[20%] px-3 py-4">Người trình</th>
                    <th className="w-[18%] px-3 py-4">Ngày trình</th>
                    <th className="w-[20%] px-3 py-4">Người ký</th>
                    <th className="w-[14%] px-3 py-4">Trạng thái</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r) => (
                    <tr key={r.id} onClick={() => open(r.id)} className="cursor-pointer border-t border-slate-100 hover:bg-blue-50">
                      <td className="px-5 py-3 font-medium text-slate-800">
                        <button type="button" className="text-left hover:underline">{r.title}</button>
                      </td>
                      <td className="px-3 py-3">{r.createdByName}</td>
                      <td className="whitespace-nowrap px-3 py-3">{at(r.createdAt)}</td>
                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1">
                          {r.tasks.map((t) => (
                            <span key={t.ord} className={`rounded px-1.5 py-0.5 text-xs ${STATUS[t.status].className}`} title={STATUS[t.status].label}>
                              {t.name}
                            </span>
                          ))}
                        </div>
                      </td>
                      <td className="px-3 py-3"><Badge status={r.status} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
              {rows.length === 0 && (
                <div className="flex flex-col items-center gap-5 px-4 py-16 text-slate-500">
                  <FileCheck2 className="h-16 w-16 text-slate-400" strokeWidth={1.2} />
                  <div className="text-base">
                    {query.isLoading
                      ? "Đang tải…"
                      : query.isError
                        ? errorMessage(query.error)
                        : filtering
                          ? "Không có biên bản khớp."
                          : tab === "cho-ky"
                            ? "Không có biên bản nào chờ bạn ký."
                            : "Chưa có biên bản nào."}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function SignDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const client = useQueryClient();
  const frame = useRef<DocFrameHandle>(null);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  // tờ cuộn trong khung của nó, trang không dài quá màn hình => hộp xác nhận Ký / Thu hồi hiện ngay trước mắt
  const [paperHeight] = useState(() => Math.max(360, screenHeight() - 260));
  const detail = useQuery({ queryKey: ["report-signs", "detail", id], queryFn: () => signService.detail(id), staleTime: 0 });
  const info = detail.data?.info;
  const mine = !!info && waitingForMe(info);
  const signature = useQuery({ queryKey: ["report-signs", "my-signature"], queryFn: signService.mySignature, enabled: mine, staleTime: 0 });
  const done = async (message: string) => {
    toast.success(message);
    setRejecting(false);
    setNote("");
    await client.invalidateQueries({ queryKey: ["report-signs"] });
  };
  const fail = (e: unknown) => toast.error(errorMessage(e));
  const sign = useMutation({ mutationFn: () => signService.sign(id), onSuccess: () => done("Đã ký biên bản."), onError: fail });
  const reject = useMutation({ mutationFn: () => signService.reject(id, note.trim()), onSuccess: () => done("Đã từ chối ký."), onError: fail });
  const cancel = useMutation({ mutationFn: () => signService.cancel(id), onSuccess: () => done("Đã thu hồi biên bản."), onError: fail });
  const busy = sign.isPending || reject.isPending || cancel.isPending;

  return (
    <div className="overflow-hidden rounded-xl border border-slate-200 bg-white shadow-sm">
      <div className="flex flex-wrap items-center gap-2 border-b border-slate-200 px-3 py-2">
        <Button size="sm" variant="outline" onClick={onBack}><ArrowLeft className="h-4 w-4" /> Danh sách</Button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-bold text-slate-800" title={info?.title}>{info?.title ?? "Biên bản"}</h1>
        {info && <Badge status={info.status} />}
        <Button size="sm" variant="outline" disabled={!detail.data} onClick={() => frame.current?.print()}><Printer className="h-4 w-4" /> In</Button>
        {info?.createdByMe && info.status === "PENDING" && (
          <Button
            size="sm"
            variant="outline"
            disabled={busy}
            onClick={async () => {
              if (await confirm({ title: "Thu hồi biên bản?", description: "Người được gửi sẽ không ký được nữa.", confirmText: "Thu hồi", variant: "warning" })) cancel.mutate();
            }}
          >
            <RotateCcw className="h-4 w-4" /> Thu hồi
          </Button>
        )}
        {mine && (
          <>
            <Button size="sm" variant="outline" className="border-rose-500 text-rose-700 hover:bg-rose-50" disabled={busy} onClick={() => setRejecting((v) => !v)}>
              <XCircle className="h-4 w-4" /> Từ chối
            </Button>
            <Button
              size="sm"
              className="bg-emerald-600 text-white hover:bg-emerald-700"
              disabled={busy || !signature.data?.image}
              onClick={async () => {
                if (await confirm({ title: "Ký biên bản này?", description: "Chữ ký của bạn sẽ được đóng vào biên bản.", confirmText: "Ký", variant: "primary", icon: "info" })) sign.mutate();
              }}
            >
              <PenLine className="h-4 w-4" /> Ký
            </Button>
          </>
        )}
      </div>
      {mine && signature.isSuccess && !signature.data?.image && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Bạn chưa có ảnh chữ ký nên chưa ký được. Nhờ quản trị thêm ở <b>Danh mục › Nhân viên</b> (nút Chữ ký).
        </div>
      )}
      {rejecting && mine && (
        <div className="flex flex-wrap items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2">
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lý do từ chối" maxLength={500} className="h-8 min-w-[240px] flex-1 rounded border px-2 text-sm" />
          <Button size="sm" className="bg-rose-600 text-white hover:bg-rose-700" disabled={!note.trim() || busy} onClick={() => reject.mutate()}>Xác nhận từ chối</Button>
        </div>
      )}
      {info && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-100 px-4 py-2 text-xs text-slate-600">
          <span>Người trình: <b>{info.createdByName}</b> · {at(info.createdAt)}</span>
          {info.tasks.map((t) => (
            <span key={t.ord}>
              {t.name}{t.title ? ` (${t.title.split("\n")[0]})` : ""}: <b>{STATUS[t.status].label}</b>
              {t.actedAt ? ` ${at(t.actedAt)}` : ""}{t.note ? ` — ${t.note}` : ""}
            </span>
          ))}
        </div>
      )}
      <div className="overflow-auto bg-slate-50">
        {detail.isLoading && <div className="p-8 text-center text-sm text-slate-400">Đang tải…</div>}
        {detail.isError && <div className="p-8 text-center text-sm text-rose-600">{errorMessage(detail.error)}</div>}
        {detail.data && <DocFrame ref={frame} html={detail.data.html} signatures={detail.data.signatures} maxHeight={paperHeight} />}
      </div>
      {ConfirmDialogComponent}
    </div>
  );
}
