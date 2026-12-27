import { useMemo, useState, type RefObject } from "react";
import { Info, Maximize2, Minimize2, Plus, Send, Trash2, X } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import DocViewer from "./DocViewer";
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
    return slots.map((s) => ({ slot: s.index, title: s.title, person: s.userId ? { id: s.userId, name: s.name } : null, current: s.userId ? "" : s.name }));
  });
  const [busy, setBusy] = useState(false);
  // đo một lần lúc mở: đặt hộp thoại vào đúng phần màn hình đang thấy
  const [box] = useState(() => visibleBox());
  const [wide, setWide] = useState(false);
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

  // hộp thoại: nhúng thì đặt đúng phần đang thấy; "phóng to" = hết bề ngang + hết chiều cao màn hình
  const style = {
    ...(box ? { top: box.top, height: box.height, maxHeight: box.height, translate: "-50% 0" } : wide ? { height: "calc(100vh - 16px)", maxHeight: "calc(100vh - 16px)" } : {}),
    ...(wide ? { width: "calc(100vw - 16px)", maxWidth: "none" } : {}),
  };
  const remove = (i: number) => setRows((all) => all.filter((_, n) => n !== i));
  const icon = "flex h-8 w-8 items-center justify-center rounded-md text-slate-700 hover:bg-slate-100";

  return (
    <Dialog open onOpenChange={(open) => !open && !busy && onClose()}>
      <DialogContent
        showWindowControls={false}
        showCloseButton={false}
        {...(Object.keys(style).length ? { style } : {})}
        className="flex h-[92vh] max-h-[92vh] w-[96vw] max-w-[1200px] flex-col gap-0 overflow-hidden p-0 sm:max-w-[1200px]"
      >
        <div className="flex items-center gap-1 border-b border-slate-200 px-5 py-3">
          <DialogTitle className="flex-1 text-xl font-bold text-[#0b2154]">Trình duyệt báo cáo</DialogTitle>
          <button type="button" className={icon} title={wide ? "Khôi phục kích thước" : "Phóng to"} onClick={() => setWide((v) => !v)}>
            {wide ? <Minimize2 className="h-4 w-4" /> : <Maximize2 className="h-4 w-4" />}
          </button>
          <button type="button" className={icon} title="Đóng" disabled={busy} onClick={onClose}>
            <X className="h-5 w-5" />
          </button>
        </div>
        <DialogDescription className="border-b border-slate-200 px-5 py-2.5 text-sm text-slate-600">
          Chọn người ký cho từng chỗ ký. Chỗ ký để trống sẽ không gửi duyệt. Người ký phải được bật “Phần mềm Thống kê” ở danh mục Nhân viên.
        </DialogDescription>
        <div className="flex min-h-0 flex-1 flex-col md:flex-row">
          <aside className="flex max-h-[45%] shrink-0 flex-col gap-3 overflow-y-auto border-slate-200 p-5 md:max-h-none md:w-[300px] md:border-r">
            <label className="block text-sm font-semibold text-slate-800">
              Tên biên bản
              <input value={name} onChange={(e) => setName(e.target.value)} className="mt-1.5 h-9 w-full rounded-md border px-3 text-sm font-normal" />
            </label>
            <div className="text-sm font-semibold text-slate-800">Người ký</div>
            {rows.map((r, i) => (
              <div key={i} className="rounded-lg border border-slate-200 p-2">
                {r.slot != null && <div className="mb-1.5 whitespace-pre-line text-xs font-semibold uppercase text-slate-600">{r.title || `Chỗ ký ${r.slot + 1}`}</div>}
                {r.current && !r.person && <div className="-mt-1 mb-1.5 text-xs text-slate-500">Mẫu đang ghi: {r.current}</div>}
                <div className="flex items-center gap-1.5">
                  <div className="min-w-0 flex-1">
                    <PeoplePicker
                      value={r.person}
                      // người ký thêm: chức danh in trên khối ký lấy theo chức vụ của người được chọn
                      onPick={(person) => patch(i, r.slot == null ? { person, title: person?.position || "Người ký" } : { person })}
                    />
                  </div>
                  <button
                    type="button"
                    title={r.slot == null ? "Bỏ người ký này" : "Bỏ chọn"}
                    disabled={r.slot != null && !r.person}
                    onClick={() => (r.slot == null ? remove(i) : patch(i, { person: null }))}
                    className="rounded-md p-1.5 text-red-500 hover:bg-red-50 disabled:opacity-30 disabled:hover:bg-transparent"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>
            ))}
            <button type="button" className="flex items-center gap-2 self-start text-sm font-semibold text-blue-600 hover:underline" onClick={() => setRows((all) => [...all, { slot: null, title: "Người ký", person: null }])}>
              <Plus className="h-4 w-4" /> Thêm người ký
            </button>
            <div className="mt-1 space-y-2 border-t border-slate-200 pt-3 text-xs text-slate-500">
              <p className="flex gap-2"><Info className="h-4 w-4 shrink-0" /> Chỗ ký để trống sẽ không gửi duyệt.</p>
              <p className="flex gap-2"><Info className="h-4 w-4 shrink-0" /> Chỉ người dùng được bật “Phần mềm Thống kê” mới đủ điều kiện ký.</p>
            </div>
          </aside>
          <DocViewer html={built.html} />
        </div>
        <div className="flex justify-end gap-2 border-t border-slate-200 px-5 py-3">
          <Button variant="outline" onClick={onClose} disabled={busy}>Đóng</Button>
          <Button className="bg-blue-600 text-white hover:bg-blue-700" disabled={busy || built.signers.length === 0 || !name.trim()} onClick={() => void submit()}>
            <Send className="h-4 w-4" /> Trình duyệt
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
