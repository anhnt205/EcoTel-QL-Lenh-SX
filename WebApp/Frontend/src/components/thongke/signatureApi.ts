import { getTkToken } from "./ThongKeFrame";

/** Ảnh chữ ký dùng khi ký duyệt báo cáo — lưu bên phần mềm Thống kê (`/tk-api/api/report-signs/signatures/<_id>`). */
const MAX_W = 600;
const MAX_H = 240;

export async function signatureCall(userId: string, init: RequestInit = {}): Promise<{ image: string | null } | null> {
  const token = await getTkToken();
  const res = await fetch(`/tk-api/api/report-signs/signatures/${userId}`, {
    ...init,
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
  });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || `Không gọi được phần mềm Thống kê (${res.status})`);
  return body?.data ?? null;
}

/** Thu nhỏ ảnh về tối đa 600×240 và xuất PNG (giữ nền trong suốt nếu có). */
export async function toSignatureImage(file: File): Promise<string> {
  const source = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error("Không đọc được tệp ảnh"));
    reader.readAsDataURL(file);
  });
  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error("Tệp không phải ảnh"));
    el.src = source;
  });
  const scale = Math.min(1, MAX_W / img.width, MAX_H / img.height);
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}
