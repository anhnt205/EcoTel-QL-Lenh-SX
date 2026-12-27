/**
 * Tờ báo cáo đem trình ký: chụp đúng tờ đang xem (cùng cách với nút In — lib/printPaper), điền tên người ký vào chỗ ký, và khi xem thì đóng
 * ảnh chữ ký vào chỗ đã ký.
 *  - Chỗ ký sẵn có của tờ: phần tử `data-sign-slot="<chức danh>"`, bên trong có `data-sign-name` (chỗ hiện tên).
 *  - Người ký thêm (tờ không có chỗ ký, hoặc bấm "Thêm người ký"): nối một khối ký ở cuối tờ.
 *  - Mỗi người được gửi mang số `data-sign-ord` = thứ tự trong danh sách gửi lên máy chủ.
 */
import { BASE_CSS, cloneForPrint, pageStyles } from "@/lib/printPaper";

export interface Slot {
  index: number;
  title: string;
  name: string;
  userId: number | null;
}

export interface SignRow {
  /** chỗ ký sẵn có của tờ (theo thứ tự), null = người ký thêm ở cuối tờ */
  slot: number | null;
  title: string;
  person: { id: number; name: string } | null;
  /** tên tờ đang ghi sẵn ở chỗ ký này (gợi ý) */
  current?: string;
}

export const readSlots = (paper: ParentNode): Slot[] =>
  Array.from(paper.querySelectorAll("[data-sign-slot]")).map((el, index) => {
    const name = el.querySelector("[data-sign-name]");
    const id = Number(name?.getAttribute("data-sign-user"));
    return { index, title: el.getAttribute("data-sign-slot") ?? "", name: (name?.textContent ?? "").trim(), userId: Number.isInteger(id) && id > 0 ? id : null };
  });

/** Tờ (đã là bản sạch) + danh sách người ký → HTML gửi lên máy chủ và danh sách người ký theo đúng thứ tự `data-sign-ord`. */
export function buildSignedHtml(clean: HTMLElement, rows: SignRow[]): { html: string; signers: { userId: number; title: string }[] } {
  const paper = clean.cloneNode(true) as HTMLElement;
  const doc = paper.ownerDocument;
  const slots = Array.from(paper.querySelectorAll("[data-sign-slot]"));
  const signers: { userId: number; title: string }[] = [];
  const extra = doc.createElement("div");
  extra.setAttribute("style", "display:flex;flex-wrap:wrap;justify-content:space-around;gap:16px 32px;margin-top:24px;text-align:center;font-family:'Times New Roman',serif;color:#000");
  for (const row of rows) {
    if (!row.person) continue;
    const ord = String(signers.length);
    let nameEl = row.slot == null ? null : (slots[row.slot]?.querySelector("[data-sign-name]") ?? null);
    if (!nameEl) {
      const block = doc.createElement("div");
      block.setAttribute("style", "min-width:200px");
      const head = doc.createElement("div");
      head.setAttribute("style", "font-weight:bold;text-transform:uppercase;white-space:pre-line");
      head.textContent = row.title;
      nameEl = doc.createElement("div");
      nameEl.setAttribute("style", "font-weight:bold;padding-top:72px");
      nameEl.setAttribute("data-sign-name", "");
      block.append(head, nameEl);
      extra.appendChild(block);
    }
    nameEl.textContent = row.person.name;
    nameEl.setAttribute("data-sign-ord", ord);
    signers.push({ userId: row.person.id, title: row.title });
  }
  if (extra.childElementCount) paper.appendChild(extra);
  return { html: paper.outerHTML, signers };
}

/** Chụp tờ đang hiển thị thành bản sạch (ô nhập → chữ, bỏ nút). */
export const snapshotPaper = (paper: HTMLElement): HTMLElement => cloneForPrint(paper);

const URL_ATTRS = ["href", "src", "action", "formaction", "xlink:href"];

/** HTML do người khác gửi lên: bỏ mọi thứ chạy được mã. (Khung xem cũng chặn chạy mã — hai lớp.) */
export function sanitize(html: string): HTMLElement {
  const doc = new DOMParser().parseFromString(`<!DOCTYPE html><body>${html}</body>`, "text/html");
  doc.body.querySelectorAll("script, iframe, frame, object, embed, link, meta, base, form, template, noscript").forEach((n) => n.remove());
  doc.body.querySelectorAll("*").forEach((n) => {
    for (const a of Array.from(n.attributes)) {
      const name = a.name.toLowerCase();
      const value = a.value.replace(/[\u0000- ]/g, "").toLowerCase();
      if (name.startsWith("on") || name === "srcdoc" || (URL_ATTRS.includes(name) && value.startsWith("javascript:"))) n.removeAttribute(a.name);
    }
  });
  return doc.body;
}

/**
 * Cỡ ảnh chữ ký theo cỡ chữ của chính tờ báo cáo (em): tờ chữ to chữ ký to, tờ chữ nhỏ chữ ký nhỏ. `room` = chỗ trống (px) giữa chức danh
 * và tên ở tờ mẫu — chữ ký không cao quá khoảng đó.
 */
export function signatureStyle(inCell: boolean, room = 0): string {
  const height = room > 0 ? `min(3.6em,${Math.max(28, Math.round(room))}px)` : "3.6em";
  const size = `height:${height};max-width:12em;object-fit:contain`;
  // trong ô bảng (tờ mẫu) ảnh nổi lên khoảng trống phía trên tên, không đẩy giãn dòng
  return inCell ? `position:absolute;bottom:100%;left:50%;transform:translateX(-50%);${size}` : `display:block;margin:4px auto;${size}`;
}

/** Đóng ảnh chữ ký vào chỗ `data-sign-ord`. */
export function stampSignatures(body: HTMLElement, signatures: Record<string, string>): void {
  for (const [ord, image] of Object.entries(signatures)) {
    const el = body.querySelector<HTMLElement>(`[data-sign-ord="${Number(ord)}"]`);
    if (!el || !image.startsWith("data:image/")) continue;
    const img = body.ownerDocument.createElement("img");
    img.setAttribute("src", image);
    img.setAttribute("alt", "Chữ ký");
    const cell = el.closest("td");
    img.setAttribute("style", signatureStyle(!!cell, Number(cell?.getAttribute("data-sign-room")) || 0));
    if (cell) {
      cell.style.position = "relative";
      cell.appendChild(img);
      continue;
    }
    el.style.paddingTop = "0";
    el.prepend(img);
  }
}

/** Trang hoàn chỉnh cho khung xem / in. */
export function documentHtml(html: string, signatures: Record<string, string> = {}, extraCss = ""): string {
  const body = sanitize(html);
  stampSignatures(body, signatures);
  return `<!DOCTYPE html><html lang="vi"><head><meta charset="utf-8">${pageStyles()}
<style>${BASE_CSS}
@media screen { body { padding: 16px !important; } }
${extraCss}</style></head><body><div id="print-root">${body.innerHTML}</div></body></html>`;
}
