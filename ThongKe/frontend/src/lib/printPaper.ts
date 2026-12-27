/**
 * In một tờ báo cáo (2026-12-23, chủ dự án: "Thêm tính năng In cho các báo cáo nhé").
 *
 * In ĐÚNG tờ giấy đang xem — không in menu, thanh nút, khung chọn: chép phần tử tờ báo cáo sang một khung ẩn (iframe) cùng toàn
 * bộ CSS của trang rồi gọi lệnh in của trình duyệt (người dùng chọn máy in hoặc "Lưu thành PDF").
 *  - Ô nhập (tiêu đề, người ký, ô số gõ tay…) in ra thành CHỮ đang hiện, không in khung ô nhập.
 *  - Nút bấm và phần đánh dấu `data-no-print` bị bỏ; độ thu phóng trên màn hình (Vừa khung, −/+) không ảnh hưởng bản in.
 *  - Đo bề ngang thật của tờ trong khung in: hẹp hơn khổ dọc → in khổ DỌC; rộng hơn → khổ NGANG; rộng hơn cả khổ ngang → thu
 *    nhỏ vừa bề ngang trang (không mất cột bên phải).
 *  - Bỏ cuộn / chiều cao tối đa của khung cuộn để in đủ mọi dòng; tiêu đề bảng lặp lại đầu mỗi trang; giữ màu nền tiêu đề.
 */

/** Bề ngang in được của A4 (lề 10 mm) theo px CSS (96 dpi): dọc 190 mm, ngang 277 mm. */
export const A4_PORTRAIT_PX = 718;
export const A4_LANDSCAPE_PX = 1047;

/** Khổ giấy + tỉ lệ thu cho một tờ rộng `widthPx`. */
export function printLayout(widthPx: number): { landscape: boolean; zoom: number } {
  const w = Number.isFinite(widthPx) && widthPx > 0 ? widthPx : A4_PORTRAIT_PX;
  const landscape = w > A4_PORTRAIT_PX + 8;
  const page = landscape ? A4_LANDSCAPE_PX : A4_PORTRAIT_PX;
  return { landscape, zoom: w > page ? Math.max(0.3, Math.floor((page / w) * 1000) / 1000) : 1 };
}

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** Chữ đang hiện của một ô nhập. */
function fieldText(el: Element): string {
  if (el instanceof HTMLSelectElement) return el.selectedOptions[0]?.text ?? "";
  if (el instanceof HTMLInputElement) {
    if (el.type === "checkbox" || el.type === "radio") return el.checked ? "☑" : "☐";
    return el.value;
  }
  if (el instanceof HTMLTextAreaElement) return el.value;
  return "";
}

/** Bản sao sạch để in: ô nhập → chữ, bỏ nút / phần không in, bỏ thu phóng màn hình. */
export function cloneForPrint(source: HTMLElement): HTMLElement {
  const clone = source.cloneNode(true) as HTMLElement;
  const srcFields = Array.from(source.querySelectorAll("input, textarea, select"));
  const dstFields = Array.from(clone.querySelectorAll("input, textarea, select"));
  dstFields.forEach((dst, i) => {
    const src = srcFields[i];
    if (!src || (src instanceof HTMLInputElement && (src.type === "hidden" || src.type === "file"))) {
      dst.remove();
      return;
    }
    const span = clone.ownerDocument.createElement("span");
    span.className = dst.className;
    span.setAttribute("data-print-field", "");
    const style = (src as HTMLElement).getAttribute("style");
    if (style) span.setAttribute("style", style);
    // data-print-value: chữ in thay cho giá trị ô (vd. ô Tồn đang hiện số tự tính bằng chữ mờ)
    span.textContent = src.getAttribute("data-print-value") ?? fieldText(src);
    dst.replaceWith(span);
  });
  clone.querySelectorAll("[data-no-print]").forEach((n) => n.remove());
  // nút có chữ (vd. ô chọn ngày hiện «01/11/2026») → in chữ đó; nút chỉ có biểu tượng (xoá, phóng to…) → bỏ
  clone.querySelectorAll("button, [role='button']").forEach((b) => {
    const txt = (b.textContent ?? "").trim();
    if (!txt) return void b.remove();
    const span = clone.ownerDocument.createElement("span");
    span.setAttribute("data-print-field", "");
    span.textContent = txt;
    b.replaceWith(span);
  });
  [clone, ...Array.from(clone.querySelectorAll<HTMLElement>("[style]"))].forEach((n) => {
    if (n.style.zoom) n.style.zoom = "";
  });
  return clone;
}

export const BASE_CSS = `
html, body { margin: 0; padding: 0; background: #fff !important; }
* { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
#print-root, #print-root * { overflow: visible !important; max-height: none !important; box-shadow: none !important; }
#print-root [class*="sticky"], #print-root [data-tk-freeze] { position: static !important; }
#print-root > * { margin: 0 !important; padding: 0 !important; background: #fff !important; border: 0 !important; }
#print-root [data-print-field] { border: 0 !important; background: transparent !important; outline: 0 !important; white-space: pre-wrap; }
#print-root thead { display: table-header-group; }
#print-root tr { break-inside: avoid; page-break-inside: avoid; }
`;

export const PAGE_CSS = (landscape: boolean, zoom: number) => `
@page { size: A4 ${landscape ? "landscape" : "portrait"}; margin: 10mm; }
#print-root { zoom: ${zoom}; }
`;

/** Toàn bộ CSS của trang (thẻ link → địa chỉ tuyệt đối, thẻ style → chép nội dung). */
export function pageStyles(): string {
  return Array.from(document.querySelectorAll('link[rel="stylesheet"], style'))
    .map((n) => (n instanceof HTMLLinkElement ? `<link rel="stylesheet" href="${escapeHtml(n.href)}">` : `<style>${n.textContent ?? ""}</style>`))
    .join("\n");
}

/**
 * Bề ngang thật của tờ đã dựng trong khung in: mép phải xa nhất của các bảng và các khối có bề ngang ghi sẵn (tờ giấy cố định
 * bề ngang → đúng bề ngang đó, kể cả hẹp hơn khung; tờ co giãn → bảng giãn theo bề ngang khung). Không có gì để đo → bề ngang khung.
 */
export function measurePaper(root: HTMLElement): number {
  const left = root.getBoundingClientRect().left;
  const edges = Array.from(root.querySelectorAll<HTMLElement>("table, [style*='width']")).map((n) => n.getBoundingClientRect().right - left);
  return Math.ceil(edges.length ? Math.max(...edges) : root.scrollWidth);
}

/** In tờ báo cáo `el`. `title` = tên tài liệu (tên file khi "Lưu thành PDF"). */
export function printPaper(el: HTMLElement, title: string): void {
  const clone = cloneForPrint(el);
  const html = `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8"><title>${escapeHtml(title)}</title>
${pageStyles()}
<style>${BASE_CSS}</style></head><body><div id="print-root">${clone.outerHTML}</div></body></html>`;

  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.setAttribute("tabindex", "-1");
  // khung rộng bằng khổ ngang để tờ co giãn dựng đúng bề ngang trang; nằm ngoài màn hình
  frame.style.cssText = `position:fixed;left:-20000px;top:0;width:${A4_LANDSCAPE_PX}px;height:600px;border:0;opacity:0;pointer-events:none`;
  let done = false;
  const cleanup = () => {
    if (done) return;
    done = true;
    window.setTimeout(() => frame.remove(), 500);
  };
  frame.onload = () => {
    const w = frame.contentWindow;
    const doc = frame.contentDocument;
    const root = doc?.getElementById("print-root");
    if (!w || !doc || !root) return cleanup();
    const go = () => {
      const { landscape, zoom } = printLayout(measurePaper(root));
      const style = doc.createElement("style");
      style.textContent = PAGE_CSS(landscape, zoom);
      doc.head.appendChild(style);
      w.addEventListener("afterprint", cleanup);
      try {
        w.focus();
        w.print();
      } finally {
        // Một số trình duyệt không bắn afterprint — dọn sau 1 phút
        window.setTimeout(cleanup, 60_000);
      }
    };
    const fonts = (doc as Document & { fonts?: FontFaceSet }).fonts;
    if (fonts?.ready) void fonts.ready.then(go, go);
    else go();
  };
  frame.srcdoc = html;
  document.body.appendChild(frame);
}
