// Cài phần mềm ra màn hình (shortcut desktop) — 2026-12-09, chủ dự án: "icon cài đặt cạnh chuông thông báo, ấn vào sẽ thêm shortcut lên desktop".
// Trình duyệt KHÔNG cho trang web tự ghi file ra desktop; cách chuẩn là "cài ứng dụng" (PWA): Chrome/Edge tạo shortcut ngoài
// màn hình + Start menu. Sự kiện beforeinstallprompt chỉ bắn MỘT lần sau khi tải trang nên phải bắt ngay từ lúc khởi động (index.tsx).
type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

let deferred: InstallPromptEvent | null = null;

export function installPwaPromptCapture() {
  window.addEventListener("beforeinstallprompt", (e) => {
    e.preventDefault();
    deferred = e as InstallPromptEvent;
  });
  window.addEventListener("appinstalled", () => {
    deferred = null;
  });
}

export const isStandalone = () =>
  window.matchMedia?.("(display-mode: standalone)").matches || (navigator as any).standalone === true;

export const canPromptInstall = () => deferred !== null;

/** Hiện hộp thoại cài của trình duyệt. true = người dùng đồng ý cài. */
export async function promptInstall(): Promise<boolean> {
  if (!deferred) return false;
  const ev = deferred;
  deferred = null; // mỗi sự kiện chỉ dùng được một lần
  await ev.prompt();
  const choice = await ev.userChoice;
  return choice.outcome === "accepted";
}

/** Phương án dự phòng (trình duyệt không hỗ trợ cài trực tiếp): tải file lối tắt .url về máy để kéo ra desktop. */
export function downloadUrlShortcut(name = "Dieu phoi - Thong ke") {
  const url = `${window.location.origin}/`;
  const blob = new Blob([`[InternetShortcut]\r\nURL=${url}\r\n`], { type: "application/octet-stream" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `${name}.url`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}
