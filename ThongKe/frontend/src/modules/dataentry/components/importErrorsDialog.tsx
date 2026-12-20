import { useMemo, useState } from "react";
import { createRoot } from "react-dom/client";

/**
 * HỘP "XEM ĐỦ LỖI" SAU KHI NẠP EXCEL (2026-12-20, chủ dự án: "hiển thị full lỗi cho tôi" — file 23 nghìn dòng có 7375 dòng lỗi mà toast chỉ hiện 5 dòng).
 * Tự gắn vào trang (không cần nối vào từng trang nhập liệu): lọc theo chữ / theo loại lỗi, sao chép, tải về .txt.
 */

/** Gộp lỗi cùng loại: bỏ "Dòng N:", bỏ phần trong nháy đơn và đuôi "(cả … dòng của phiếu chưa cập nhật)" */
export function errorKind(line: string): string {
  return line
    .replace(/^Dòng \d+:\s*/, "")
    .replace(/\s*\(cả .*\)\s*$/, "")
    .replace(/'[^']*'/g, "'…'")
    .trim();
}

export function groupErrors(lines: string[]): { kind: string; count: number }[] {
  const m = new Map<string, number>();
  for (const l of lines) {
    const k = errorKind(l);
    m.set(k, (m.get(k) ?? 0) + 1);
  }
  return [...m.entries()].map(([kind, count]) => ({ kind, count })).sort((a, b) => b.count - a.count);
}

function ErrorsPanel({ title, summary, errors, onClose }: { title: string; summary: string; errors: string[]; onClose: () => void }) {
  const [q, setQ] = useState("");
  const [kind, setKind] = useState("");
  const groups = useMemo(() => groupErrors(errors), [errors]);
  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return errors.filter((l) => (!kind || errorKind(l) === kind) && (!t || l.toLowerCase().includes(t)));
  }, [errors, q, kind]);
  const text = shown.join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      /* trình duyệt chặn: người dùng bôi đen trong ô bên dưới rồi sao chép */
    }
  };
  const download = () => {
    const url = URL.createObjectURL(new Blob(["﻿" + text], { type: "text/plain;charset=utf-8" }));
    const a = document.createElement("a");
    a.href = url;
    a.download = `loi-nap-excel-${title.toLowerCase().replace(/\s+/g, "-")}.txt`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  };

  const btn = "h-8 rounded border border-gray-300 bg-white px-3 text-[13px] font-semibold hover:bg-gray-50";
  return (
    <div className="fixed inset-0 z-[10000] flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div className="flex max-h-[92vh] w-full max-w-[980px] flex-col rounded-xl bg-white text-gray-900 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start gap-3 border-b px-5 py-3">
          <div className="flex-1">
            <div className="text-base font-bold">Lỗi khi nạp file Excel {title} — {errors.length.toLocaleString("vi-VN")} dòng</div>
            <div className="text-xs text-gray-600">{summary}</div>
          </div>
          <button type="button" className={btn} onClick={onClose}>Đóng</button>
        </div>

        <div className="max-h-40 shrink-0 overflow-auto border-b bg-amber-50 px-5 py-2 text-[13px]">
          <div className="mb-1 font-semibold">Theo loại lỗi (bấm để lọc):</div>
          <div className="flex flex-wrap gap-1.5">
            <button type="button" className={`rounded-full border px-2.5 py-0.5 ${kind === "" ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white"}`} onClick={() => setKind("")}>
              Tất cả ({errors.length.toLocaleString("vi-VN")})
            </button>
            {groups.map((g) => (
              <button key={g.kind} type="button" title={g.kind} className={`max-w-full truncate rounded-full border px-2.5 py-0.5 ${kind === g.kind ? "border-blue-600 bg-blue-600 text-white" : "border-gray-300 bg-white"}`} onClick={() => setKind(kind === g.kind ? "" : g.kind)}>
                {g.kind} ({g.count.toLocaleString("vi-VN")})
              </button>
            ))}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 px-5 py-2">
          <input className="h-8 min-w-[240px] flex-1 rounded border border-gray-300 px-2 text-[13px]" placeholder="Lọc theo chữ (vd: P19, Roda, Dòng 24)…" value={q} onChange={(e) => setQ(e.target.value)} />
          <span className="text-xs text-gray-600">Đang hiện {shown.length.toLocaleString("vi-VN")} / {errors.length.toLocaleString("vi-VN")} dòng lỗi</span>
          <button type="button" className={btn} onClick={() => void copy()}>Sao chép</button>
          <button type="button" className={btn} onClick={download}>Tải về (.txt)</button>
        </div>

        <textarea readOnly className="mx-5 mb-4 min-h-[260px] flex-1 resize-none rounded border border-gray-300 bg-gray-50 p-2 font-mono text-[12px] leading-5" value={text} />
      </div>
    </div>
  );
}

/** Mở hộp xem đủ lỗi (gắn tạm vào <body>, đóng thì gỡ) */
export function showImportErrors(opts: { title: string; summary: string; errors: string[] }) {
  const host = document.createElement("div");
  document.body.appendChild(host);
  const root = createRoot(host);
  const close = () => {
    root.unmount();
    host.remove();
  };
  root.render(<ErrorsPanel {...opts} onClose={close} />);
}
