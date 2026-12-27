import { useMemo, useState, type RefObject } from "react";
import { Plus, Send, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import DocFrame from "./DocFrame";
import PeoplePicker from "./PeoplePicker";
import { buildSignedHtml, readSlots, snapshotPaper, type SignRow } from "./signDoc";
import { signService } from "./signService";
import { visibleBox } from "./viewport";

/** Nút "Trình duyệt" cạnh nút In của mọi báo cáo: chọn người ký → tên hiện ở phần ký của tờ → gửi cho họ ký. */
export function SubmitSignButton({ target, title, disabled, className }: { target: RefObject<HTMLElement | null>; title: string; disabled?: boolean; className?: string }) {
  const [paper, setPaper] = useState<HTMLElement | null>(null);
  return (
    <>
      <Button
        size="sm"
        variant="outline"
        className={`border-violet-600 text-violet-700 hover:bg-violet-50 hover:text-violet-800 ${className ?? ""}`}
        disabled={disabled}
        title="Chọn người ký và gửi tờ báo cáo đang xem đi ký duyệt"
        onClick={() => {
          if (!target.current) return void toast.error("Chưa có tờ báo cáo để trình.");
          setPaper(snapshotPaper(target.current));
        }}
      >
        <Send className="h-4 w-4" /> Trình duyệt
      </Button>
      {paper && <SubmitDialog paper={paper} title={title} onClose={() => setPaper(null)} />}
    </>
  );
}

function SubmitDialog({ paper, title, onClose }: { paper: HTMLElement; title: string; onClose: () => void }) {
  const [name, setName] = useState(title);
  const [rows, setRows] = useState<SignRow[]>(() => {
    const slots = readSlots(paper);
    if (slots.length === 0) return [{ slot: null, title: "Người ký", person: null }];
    return slots.map((s) => ({ slot: s.index, title: s.title, person: s.userId ? { id: s.userId, name: s.name } : null }));
  });
  const [busy, setBusy] = useState(false);
  // đo một lần lúc mở: đặt hộp thoại vào đúng phần màn hình đang thấy
  const [box] = useState(() => visibleBox());
  const built = useMemo(() => buildSignedHtml(paper, rows), [paper, rows]);
  const patch = (i: number, p: Partial<SignRow>) => setRows((all) => all.map((r, n) => (n === i ? { ...r, ...p } : r)));

  const submit = async () => {
    setBusy(true);
    try {
      await signService.create({ title: name.trim(), html: built.html, signers: built.signers });
      toast.success(`Đã trình ${built.signers.length} người ký. Theo dõi ở menu Ký duyệt › Tôi đã trình.`);
      onClose();
    } catch (e) {
      const message = (e as { response?: { data?: { message?: string } } }).response?.data?.message;
      toast.error(message || "Không trình được, thử lại.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        showWindowControls={false}
        className="flex max-h-[92vh] w-[96vw] max-w-[1200px] flex-col gap-3 overflow-hidden p-4 sm:max-w-[1200px]"
        {...(box ? { style: { top: box.top, height: box.height, maxHeight: box.height, translate: "-50% 0" } } : {})}
      >
        <DialogHeader>
          <DialogTitle>Trình duyệt báo cáo</DialogTitle>
          <DialogDescription>Chọn người ký cho từng chỗ ký; chỗ để trống sẽ không gửi cho ai. Người ký phải được bật «Phần mềm Thống kê» ở danh mục Nhân viên.</DialogDescription>
        </DialogHeader>
        <div className="grid min-h-0 flex-1 gap-3 md:grid-cols-[320px_minmax(0,1fr)]">
          <div className="flex min-h-0 flex-col gap-2 overflow-y-auto pr-1">
            <label className="text-xs font-semibold text-slate-600">
              Tên biên bản
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1 h-9 w-full rounded-md border px-3 text-sm font-normal" />
            </label>
            {rows.map((r, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-2">
                <div className="mb-1 flex items-center gap-1">
                  {r.slot == null ? (
                    <>
                      <input value={r.title} aria-label="Chức danh ký" onChange={(e) => patch(i, { title: e.target.value })} className="h-7 min-w-0 flex-1 rounded border px-2 text-xs font-semibold uppercase" />
                      <button type="button" title="Bỏ chỗ ký này" onClick={() => setRows((all) => all.filter((_, n) => n !== i))} className="rounded p-1 text-red-500 hover:bg-red-50">
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </>
                  ) : (
                    <div className="whitespace-pre-line text-xs font-semibold uppercase text-slate-700">{r.title || `Chỗ ký ${r.slot + 1}`}</div>
                  )}
                </div>
                <PeoplePicker value={r.person} onPick={(person) => patch(i, { person })} />
              </div>
            ))}
            <Button size="sm" variant="ghost" className="justify-start" onClick={() => setRows((all) => [...all, { slot: null, title: "Người ký", person: null }])}>
              <Plus className="h-4 w-4" /> Thêm người ký
            </Button>
          </div>
          <div className="min-h-[240px] overflow-auto rounded-lg border bg-slate-50">
            <DocFrame html={built.html} />
          </div>
        </div>
        <div className="flex justify-end gap-2">
          <Button variant="outline" onClick={onClose} disabled={busy}>Đóng</Button>
          <Button className="bg-violet-600 text-white hover:bg-violet-700" disabled={busy || built.signers.length === 0 || !name.trim()} onClick={() => void submit()}>
            <Send className="h-4 w-4" /> Trình duyệt
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
