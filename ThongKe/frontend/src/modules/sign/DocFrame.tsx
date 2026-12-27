import { forwardRef, useImperativeHandle, useMemo, useRef, useState } from "react";
import { measurePaper, PAGE_CSS, printLayout } from "@/lib/printPaper";
import { documentHtml } from "./signDoc";

export interface DocFrameHandle {
  print: () => void;
}

/** Xem tờ báo cáo đã trình trong khung cách ly (không chạy được mã), cao bằng nội dung. */
const DocFrame = forwardRef<DocFrameHandle, { html: string; signatures?: Record<string, string>; className?: string; maxHeight?: number }>(
  ({ html, signatures, className = "", maxHeight }, ref) => {
    const frame = useRef<HTMLIFrameElement>(null);
    const [height, setHeight] = useState(320);
    const source = useMemo(() => documentHtml(html, signatures), [html, signatures]);
    const fit = () => {
      const body = frame.current?.contentDocument?.body;
      if (body) setHeight(body.scrollHeight + 24);
    };
    useImperativeHandle(ref, () => ({
      print: () => {
        const w = frame.current?.contentWindow;
        const doc = frame.current?.contentDocument;
        const root = doc?.getElementById("print-root");
        if (!w || !doc || !root) return;
        const { landscape, zoom } = printLayout(measurePaper(root));
        const style = doc.createElement("style");
        style.textContent = `@media print { ${PAGE_CSS(landscape, zoom)} }`;
        doc.head.appendChild(style);
        w.focus();
        w.print();
        style.remove();
      },
    }));
    return (
      <iframe
        ref={frame}
        title="Tờ báo cáo trình ký"
        sandbox="allow-same-origin allow-modals"
        srcDoc={source}
        onLoad={() => {
          fit();
          window.setTimeout(fit, 300); // phông chữ / CSS tải xong thì đo lại
        }}
        className={`w-full border-0 bg-white ${className}`}
        style={{ height: maxHeight ? Math.min(height, maxHeight) : height }}
      />
    );
  },
);
DocFrame.displayName = "DocFrame";

export default DocFrame;
