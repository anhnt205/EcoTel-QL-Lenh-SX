/**
 * Đọc chữ trong ảnh (OCR) bằng tesseract.js — nạp từ CDN jsdelivr khi cần, KHÔNG đóng gói vào ứng dụng
 * (nên máy người dùng cần Internet lần đầu dùng; mất mạng thì báo lỗi rõ ràng). Dùng chung cho mọi cửa sổ "Nhập nhanh".
 */
interface TessWorker {
  setParameters: (p: Record<string, string>) => Promise<unknown>;
  recognize: (img: Blob) => Promise<{ data: { text: string } }>;
  terminate: () => Promise<unknown>;
}
interface TessLib {
  createWorker: (lang: string, oem?: number, opts?: { logger?: (m: { status: string; progress: number }) => void }) => Promise<TessWorker>;
}
declare global {
  interface Window {
    Tesseract?: TessLib;
  }
}

const loadTesseract = () =>
  new Promise<TessLib>((resolve, reject) => {
    if (window.Tesseract) return resolve(window.Tesseract);
    const s = document.createElement("script");
    s.src = "https://cdn.jsdelivr.net/npm/tesseract.js@5.1.1/dist/tesseract.min.js";
    s.onload = () => (window.Tesseract ? resolve(window.Tesseract) : reject(new Error("Không khởi động được bộ đọc ảnh.")));
    s.onerror = () => reject(new Error("Không tải được bộ đọc ảnh (máy cần có Internet)."));
    document.head.appendChild(s);
  });

/**
 * Tiền xử lý ảnh trước khi đọc: ảnh chụp bảng Excel thường nhỏ (chữ ~13px) nên tesseract đọc sai rất nhiều
 * ("NKST-2" → "NKST2", "Than_CN" → "Than _CN"). Phóng to (tới 4 lần, đích ~3200px ngang) + chuyển thang xám giúp
 * đọc đúng nhiều hơn hẳn (đo trên ảnh bảng 4 cột × 8 dòng: 12/32 → 27/32 ô đúng). Lỗi bất kỳ → dùng ảnh gốc.
 */
async function prepareImage(img: Blob): Promise<Blob> {
  try {
    const bmp = await createImageBitmap(img);
    let k = Math.max(1, Math.min(4, Math.round(3200 / bmp.width)));
    while (k > 1 && bmp.width * k * bmp.height * k > 40_000_000) k--; // giữ bộ nhớ trong tầm
    if (k === 1) return img;
    const c = document.createElement("canvas");
    c.width = bmp.width * k;
    c.height = bmp.height * k;
    const g = c.getContext("2d");
    if (!g) return img;
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    g.drawImage(bmp, 0, 0, c.width, c.height);
    const data = g.getImageData(0, 0, c.width, c.height);
    const d = data.data;
    for (let i = 0; i < d.length; i += 4) {
      const y = 0.299 * d[i] + 0.587 * d[i + 1] + 0.114 * d[i + 2];
      d[i] = d[i + 1] = d[i + 2] = y;
    }
    g.putImageData(data, 0, 0);
    return await new Promise<Blob>((resolve) => c.toBlob((b) => resolve(b ?? img), "image/png"));
  } catch {
    return img;
  }
}

/** Sửa lỗi OCR hay gặp trong mã: khoảng trắng chen quanh dấu gạch dưới ("Than _CN" → "Than_CN"). */
const cleanOcrText = (text: string) => text.replace(/(?<=\S) _(?=\S)/g, "_").replace(/(?<=\S)_ (?=\S)/g, "_");

/**
 * Đọc ảnh → chữ (giữ khoảng cách giữa các cột). `lang`: "eng" cho khoá chữ-số; "vie" khi có tiếng Việt có dấu.
 * `whitelist`: giới hạn ký tự cho đỡ đọc nhầm (chỉ dùng được với khoá chữ-số). `onStatus` nhận chữ tiến độ để hiện cho người dùng.
 */
export async function recognizeImage(
  img: Blob,
  opts: { lang?: string; whitelist?: string; onStatus?: (s: string) => void } = {},
): Promise<string> {
  opts.onStatus?.("Đang nạp bộ đọc ảnh…");
  const lib = await loadTesseract();
  const worker = await lib.createWorker(opts.lang ?? "eng", 1, {
    logger: (m) => opts.onStatus?.(m.status === "recognizing text" ? `Đang đọc ảnh… ${Math.round(m.progress * 100)}%` : "Đang chuẩn bị bộ đọc ảnh…"),
  });
  try {
    await worker.setParameters({
      ...(opts.whitelist ? { tessedit_char_whitelist: opts.whitelist } : null),
      preserve_interword_spaces: "1",
      tessedit_pageseg_mode: "6", // một khối chữ đồng nhất (bảng) — bớt tách/ghép dòng sai
    });
    opts.onStatus?.("Đang xử lý ảnh…");
    const { data } = await worker.recognize(await prepareImage(img));
    return cleanOcrText(data.text);
  } finally {
    await worker.terminate();
  }
}
