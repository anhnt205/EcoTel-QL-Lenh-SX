import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { ArrowLeft, PenLine, Printer, RotateCcw, XCircle } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import RowsPerPage, { PageArrows } from "@/components/table/RowsPerPage";
import "@/styles/catalog-design.css";
import DIcon from "@/modules/catalog/design/DIcon";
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
export const waitingForMe = (r: SignRequest) => r.status === "PENDING" && r.myTurn;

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
  // phân trang như các bảng khác (mỗi mục nạp tối đa 300 biên bản gần nhất từ máy chủ)
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(15);
  const pages = Math.max(1, Math.ceil(rows.length / pageSize));
  const curPage = Math.min(page, pages);
  const start = (curPage - 1) * pageSize;
  const visible = rows.slice(start, start + pageSize);

  const tabs: { key: Tab; label: string }[] = [
    { key: "cho-ky", label: `Chờ ký duyệt (${pending.length})` },
    { key: "da-xu-ly", label: "Đã ký duyệt" },
    { key: "da-trinh", label: "Tôi trình ký" },
  ];

  if (openId) return <SignDetailView id={openId} onBack={() => open(null)} />;

  return (
    <div className="tkc">
      <div ref={ref}>
        <div className="breadcrumbs">
          <DIcon name="home" />
          <DIcon name="chevron-right" className="crumb-chev" />
          <strong>Ký duyệt</strong>
        </div>
        <section className="panel">
          <div className="panel-top">
            <div className="heading">
              <span className="heading-icon">
                <DIcon name="edit" />
              </span>
              <div>
                <h1>Ký duyệt</h1>
                <p>Trình ký và ký duyệt báo cáo, biên bản</p>
              </div>
            </div>
            <div className="button-group" role="tablist">
              {tabs.map((t) => (
                <button
                  key={t.key}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.key}
                  onClick={() => {
                    setTab(t.key);
                    setPage(1);
                  }}
                  className={tab === t.key ? "btn btn-primary" : "btn"}
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div className="toolbar">
            <div className="toolbar-left">
              <div className="search">
                <DIcon name="search" />
                <input
                  value={keyword}
                  onChange={(e) => {
                    setKeyword(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Tìm kiếm theo báo cáo/biên bản"
                  aria-label="Tìm báo cáo/biên bản"
                />
                {keyword && (
                  <button type="button" className="search-clear" aria-label="Xóa tìm kiếm" onClick={() => setKeyword("")}>
                    ×
                  </button>
                )}
              </div>
              <select
                className="select"
                aria-label="Lọc theo trạng thái"
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value as SignStatus | "");
                  setPage(1);
                }}
              >
                <option value="">Trạng thái</option>
                {(Object.keys(STATUS) as SignStatus[]).map((k) => (
                  <option key={k} value={k}>{STATUS[k].label}</option>
                ))}
              </select>
              <div className="count">
                Tổng số bản ghi: <strong>{rows.length}</strong>
              </div>
            </div>
            <div className="toolbar-right">
              <button type="button" className="btn btn-icon" title="Làm mới danh sách" aria-label="Làm mới" onClick={() => void client.invalidateQueries({ queryKey: ["report-signs"] })}>
                <DIcon name="refresh" className={query.isFetching ? "animate-spin" : undefined} />
              </button>
            </div>
          </div>

          <div className="table-scroll">
            <table className="data-table" style={{ minWidth: 960 }}>
              <colgroup>
                <col style={{ width: 62 }} />
                <col />
                <col style={{ width: 170 }} />
                <col style={{ width: 170 }} />
                <col style={{ width: 240 }} />
                <col style={{ width: 120 }} />
                <col style={{ width: 100 }} />
              </colgroup>
              <thead>
                <tr>
                  <th>STT</th>
                  <th style={{ textAlign: "left", width: "24%" }}>Báo cáo/Biên bản</th>
                  <th style={{ width: 170 }}>Người trình ký</th>
                  <th style={{ width: 160 }}>Thời gian trình ký</th>
                  <th>Thành phần ký</th>
                  <th style={{ width: 120 }}>Trạng thái</th>
                  <th style={{ width: 90 }}>Thao tác</th>
                </tr>
              </thead>
              <tbody>
                {visible.map((r, i) => (
                  <tr key={r.id} onClick={() => open(r.id)} style={{ cursor: "pointer" }}>
                    <td className="center">{start + i + 1}</td>
                    <td className="code" title={r.title}>{r.title}</td>
                    <td title={r.createdByName ?? undefined}>{r.createdByName}</td>
                    <td>{at(r.createdAt)}</td>
                    <td>
                      {r.tasks.map((t) => (
                        <span key={t.ord} className={`mr-1 rounded px-1.5 py-0.5 text-xs ${STATUS[t.status].className}`} title={`${t.name} — ${STATUS[t.status].label}`}>
                          {r.sequential ? `${t.ord + 1}. ` : ""}{t.name}
                        </span>
                      ))}
                    </td>
                    <td><Badge status={r.status} /></td>
                    <td className="actions-cell">
                      <div className="row-actions">
                        <button type="button" className="row-action view" title="Xem biên bản" aria-label="Xem biên bản">
                          <DIcon name="eye" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            {visible.length === 0 && (
              <div className="empty-state">
                <DIcon name="search" />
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
            )}
          </div>

          <div className="pagination">
            <div className="pagination-info">
              <RowsPerPage
                value={pageSize}
                onChange={(n) => {
                  setPageSize(n);
                  setPage(1);
                }}
                from={rows.length ? start + 1 : 0}
                to={Math.min(start + pageSize, rows.length)}
                total={rows.length}
              />
            </div>
            <PageArrows canPrev={curPage > 1} canNext={curPage < pages} onPrev={() => setPage(curPage - 1)} onNext={() => setPage(curPage + 1)} onFirst={() => setPage(1)} onLast={() => setPage(pages)} />
          </div>
        </section>
      </div>
    </div>
  );
}

function SignDetailView({ id, onBack }: { id: number; onBack: () => void }) {
  const client = useQueryClient();
  const frame = useRef<DocFrameHandle>(null);
  const { confirm, ConfirmDialogComponent } = useConfirmDialog();
  const box = useRef<HTMLDivElement>(null);
  useEmbedAutoHeight(box, 40);
  const [rejecting, setRejecting] = useState(false);
  const [note, setNote] = useState("");
  // tờ cuộn trong khung của nó, trang không dài quá màn hình => hộp xác nhận Ký / Thu hồi hiện ngay trước mắt
  const [paperHeight] = useState(() => Math.max(360, screenHeight() - 300));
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
    <>
    <div className="tkc">
      <div ref={box}>
        <div className="breadcrumbs">
          <DIcon name="home" />
          <button type="button" className="border-0 bg-transparent p-0" onClick={onBack}>Ký duyệt</button>
          <DIcon name="chevron-right" className="crumb-chev" />
          <strong>Xem biên bản</strong>
        </div>
        <section className="panel" style={{ paddingBottom: 14 }}>
          <div className="panel-top">
            <div className="heading">
              <span className="heading-icon">
                <DIcon name="edit" />
              </span>
              <div>
                <h1>{info?.title ?? "Biên bản"}</h1>
                {info && (
                  <p>
                    Người trình ký: <b>{info.createdByName}</b> · {at(info.createdAt)} <Badge status={info.status} /> {info.sequential ? "· Ký theo thứ tự" : ""}
                  </p>
                )}
              </div>
            </div>
            <div className="button-group">
              <button type="button" className="btn" onClick={onBack}><ArrowLeft /> Danh sách</button>
              <button type="button" className="btn" disabled={!detail.data} onClick={() => frame.current?.print()}><Printer /> In</button>
              {info?.createdByMe && info.status === "PENDING" && (
                <button
                  type="button"
                  className="btn"
                  disabled={busy}
                  onClick={async () => {
                    if (await confirm({ title: "Thu hồi biên bản?", description: "Người được gửi sẽ không ký được nữa.", confirmText: "Thu hồi", variant: "warning" })) cancel.mutate();
                  }}
                >
                  <RotateCcw /> Thu hồi
                </button>
              )}
              {mine && (
                <>
                  <button type="button" className="btn btn-danger" disabled={busy} onClick={() => setRejecting((v) => !v)}>
                    <XCircle /> Từ chối
                  </button>
                  <button
                    type="button"
                    className="btn btn-primary"
                    disabled={busy || !signature.data?.image}
                    onClick={async () => {
                      if (await confirm({ title: "Ký biên bản này?", description: "Chữ ký của bạn sẽ được đóng vào biên bản.", confirmText: "Ký", variant: "primary", icon: "info" })) sign.mutate();
                    }}
                  >
                    <PenLine /> Ký
                  </button>
                </>
              )}
            </div>
          </div>
      {info?.sequential && info.status === "PENDING" && !mine && info.tasks.some((t) => t.mine && t.status === "PENDING") && (
        <div className="border-b border-blue-200 bg-blue-50 px-4 py-2 text-sm text-blue-900">
          Chưa tới lượt bạn ký: biên bản ký theo thứ tự, đang chờ <b>{info.tasks.find((t) => t.status === "PENDING")?.name}</b> ký.
        </div>
      )}
      {mine && signature.isSuccess && !signature.data?.image && (
        <div className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-sm text-amber-900">
          Bạn chưa có ảnh chữ ký nên chưa ký được. Thêm ở <b>Thông tin người dùng</b> (bấm tên bạn ở góc trên), hoặc nhờ quản trị thêm ở <b>Danh mục › Nhân viên</b>.
        </div>
      )}
      {rejecting && mine && (
        <div className="flex flex-wrap items-center gap-2 border-b border-rose-200 bg-rose-50 px-4 py-2">
          <input autoFocus value={note} onChange={(e) => setNote(e.target.value)} placeholder="Lý do từ chối" maxLength={500} className="h-8 min-w-[240px] flex-1 rounded border px-2 text-sm" />
          <button type="button" className="btn btn-danger" disabled={!note.trim() || busy} onClick={() => reject.mutate()}>Xác nhận từ chối</button>
        </div>
      )}
      {info && (
        <div className="flex flex-wrap gap-x-6 gap-y-1 border-b border-slate-100 px-4 py-2 text-xs text-slate-600">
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
        </section>
      </div>
    </div>
    {ConfirmDialogComponent}
    </>
  );
}
