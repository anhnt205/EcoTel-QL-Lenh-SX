import { ChevronLeft, ChevronRight, Minus, Plus, Scan } from "lucide-react";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { A4_LANDSCAPE_PX, measurePaper } from "@/lib/printPaper";
import { clampZoom, fitPageZoom, fitWidthZoom, pageAt, pageCount, pageScrollTop, PAPER_PADDING, sheetFor, VIEW_GAP, type Sheet } from "./pages";
import { documentHtml } from "./signDoc";

const VIEWER_CSS = `
@media screen {
  html body { background: transparent !important; margin: 0 !important; padding: 0 !important; overflow: hidden !important; }
  html body #print-root { background: #fff !important; box-sizing: border-box; position: relative; margin: ${VIEW_GAP}px auto !important; padding: ${PAPER_PADDING}px !important; box-shadow: 0 1px 10px rgba(15, 23, 42, 0.18) !important; }
  .tk-page-guide { position: absolute; left: 0; right: 0; border-top: 2px dashed #a9bbdd; pointer-events: none; }
}
`;

const ZOOMS = [0.5, 0.75, 1, 1.25, 1.5];
const BTN = "flex h-8 w-8 items-center justify-center rounded-md text-slate-700 hover:bg-white disabled:opacity-35 disabled:hover:bg-transparent";

/** Khung xem tờ báo cáo có thanh công cụ: lật trang, thu phóng, vừa trang. */
export default function DocViewer({ html }: { html: string }) {
  const view = useRef<HTMLDivElement>(null);
  const frame = useRef<HTMLIFrameElement>(null);
  const [size, setSize] = useState({ width: 800, height: 500 });
  const [paper, setPaper] = useState<{ sheet: Sheet; height: number; pages: number }>({ sheet: sheetFor(A4_LANDSCAPE_PX), height: 600, pages: 1 });
  // mặc định 100% như ảnh mẫu: tờ rất rộng mà thu vừa khung thì chữ không đọc được (cuộn ngang, hoặc bấm "Vừa trang")
  const [mode, setMode] = useState<number | "width" | "page">(1);
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState<string | null>(null);
  const source = useMemo(() => documentHtml(html, {}, VIEWER_CSS), [html]);
  const zoom = mode === "width" ? fitWidthZoom(size.width, paper.sheet) : mode === "page" ? fitPageZoom(size.width, size.height, paper.sheet) : mode;
  const paperWidth = paper.sheet.width + PAPER_PADDING * 2;
  const frameWidth = Math.max(size.width, Math.ceil(paperWidth * zoom) + VIEW_GAP * 2);
  const frameHeight = Math.ceil(paper.height * zoom) + VIEW_GAP * 2;

  useEffect(() => {
    const el = view.current;
    if (!el) return;
    const measure = () => setSize({ width: el.clientWidth, height: el.clientHeight });
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const rootOf = () => frame.current?.contentDocument?.getElementById("print-root") ?? null;

  /** Đo tờ ở 100%, đặt bề ngang theo khổ giấy và kẻ vạch ngắt trang. */
  const layout = useCallback(() => {
    const root = rootOf();
    if (!root) return;
    const zoomBefore = root.style.zoom;
    root.querySelectorAll(".tk-page-guide").forEach((n) => n.remove());
    root.style.zoom = "1";
    root.style.minHeight = "";
    root.style.width = `${A4_LANDSCAPE_PX + PAPER_PADDING * 2}px`;
    const sheet = sheetFor(measurePaper(root) - PAPER_PADDING);
    root.style.width = `${sheet.width + PAPER_PADDING * 2}px`;
    const content = root.getBoundingClientRect().height - PAPER_PADDING * 2;
    const pages = pageCount(content, sheet.pageHeight);
    for (let k = 1; k < pages; k++) {
      const guide = root.ownerDocument.createElement("div");
      guide.className = "tk-page-guide";
      guide.style.top = `${PAPER_PADDING + k * sheet.pageHeight}px`;
      root.appendChild(guide);
    }
    // trang cuối (và tờ ngắn) vẫn hiện đủ cỡ một trang giấy
    const height = pages * sheet.pageHeight + PAPER_PADDING * 2;
    root.style.minHeight = `${height}px`;
    root.style.zoom = zoomBefore;
    setPaper({ sheet, height, pages });
    setPage((p) => Math.min(p, pages));
  }, []);

  useEffect(() => {
    const root = rootOf();
    if (root) root.style.zoom = String(zoom);
  }, [zoom, paper]);

  // "Vừa trang" đổi tỉ lệ trước rồi mới cuộn về đầu trang đang xem (cuộn ngay sẽ tính theo tỉ lệ cũ)
  const alignPage = useRef(false);
  useEffect(() => {
    if (!alignPage.current) return;
    alignPage.current = false;
    view.current?.scrollTo({ top: pageScrollTop(page, paper.sheet, zoom) });
  });

  const goTo = (target: number) => {
    const next = Math.min(paper.pages, Math.max(1, Math.round(target) || 1));
    setPage(next);
    view.current?.scrollTo({ top: pageScrollTop(next, paper.sheet, zoom), behavior: "smooth" });
  };
  const step = (delta: number) => setMode(clampZoom(Math.round((zoom + delta) * 10) / 10));
  const commitTyped = () => {
    if (typed != null) goTo(Number(typed));
    setTyped(null);
  };

  return (
    <div className="flex min-h-0 min-w-0 flex-1 flex-col bg-[#e8ecf4]">
      <div className="flex flex-wrap items-center gap-1.5 border-b border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-700">
        <button type="button" className={BTN} title="Trang trước" disabled={page <= 1} onClick={() => goTo(page - 1)}><ChevronLeft className="h-4 w-4" /></button>
        <input
          aria-label="Trang"
          value={typed ?? String(page)}
          onChange={(e) => setTyped(e.target.value.replace(/\D/g, ""))}
          onBlur={commitTyped}
          onKeyDown={(e) => e.key === "Enter" && commitTyped()}
          className="h-8 w-11 rounded-md border bg-white text-center"
        />
        <span className="whitespace-nowrap px-1 text-slate-500">/ {paper.pages}</span>
        <button type="button" className={BTN} title="Trang sau" disabled={page >= paper.pages} onClick={() => goTo(page + 1)}><ChevronRight className="h-4 w-4" /></button>
        <span className="mx-2 h-6 w-px bg-slate-300" />
        <button type="button" className={BTN} title="Thu nhỏ" disabled={zoom <= 0.25} onClick={() => step(-0.1)}><Minus className="h-4 w-4" /></button>
        <select
          aria-label="Tỉ lệ xem"
          value="now"
          onChange={(e) => setMode(e.target.value === "width" ? "width" : Number(e.target.value))}
          className="h-8 rounded-md border border-transparent bg-transparent px-1 hover:border-slate-300 hover:bg-white"
        >
          <option value="now" hidden>{Math.round(zoom * 100)}%</option>
          {ZOOMS.map((z) => (
            <option key={z} value={z}>{z * 100}%</option>
          ))}
          <option value="width">Vừa bề ngang</option>
        </select>
        <button type="button" className={BTN} title="Phóng to" disabled={zoom >= 2} onClick={() => step(0.1)}><Plus className="h-4 w-4" /></button>
        <span className="mx-2 h-6 w-px bg-slate-300" />
        <button type="button" className="flex h-8 items-center gap-1.5 rounded-md border border-slate-200 bg-white px-3 hover:border-blue-400" onClick={() => { alignPage.current = true; setMode("page"); }}>
          <Scan className="h-4 w-4" /> Vừa trang
        </button>
      </div>
      <div
        ref={view}
        className="min-h-0 flex-1 overflow-auto"
        onScroll={(e) => {
          const el = e.currentTarget;
          setPage(pageAt(el.scrollTop, el.clientHeight, el.scrollHeight, paper.sheet, zoom, paper.pages));
        }}
      >
        <iframe
          ref={frame}
          title="Xem trước tờ báo cáo"
          sandbox="allow-same-origin"
          scrolling="no"
          srcDoc={source}
          onLoad={() => {
            layout();
            window.setTimeout(layout, 300); // phông chữ / CSS tải xong thì đo lại
          }}
          className="block border-0"
          style={{ width: frameWidth, height: frameHeight }}
        />
      </div>
    </div>
  );
}
