import { useEffect, useRef, useState } from "react";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { getTkToken } from "./ThongKeFrame";

/**
 * Ảnh chữ ký của cán bộ (2026-12-27, chủ dự án: "Thêm chữ ký vào chỗ danh mục quản lý cán bộ nhân viên") — dùng khi ký duyệt báo cáo ở
 * phần mềm Thống kê, nên lưu bên Thống kê (`/tk-api/api/report-signs/signatures/<_id>`).
 */
const url = (userId: string) => `/tk-api/api/report-signs/signatures/${userId}`;
const MAX_W = 600;
const MAX_H = 240;

async function call(userId: string, init: RequestInit = {}): Promise<{ image: string | null } | null> {
  const token = await getTkToken();
  const res = await fetch(url(userId), { ...init, headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" } });
  const body = await res.json().catch(() => null);
  if (!res.ok) throw new Error(body?.message || `Không gọi được phần mềm Thống kê (${res.status})`);
  return body?.data ?? null;
}

/** Thu nhỏ ảnh về tối đa 600×240 và xuất PNG (giữ nền trong suốt nếu có). */
async function toSignatureImage(file: File): Promise<string> {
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

export default function SignatureDialog({ user, onClose }: { user: { _id: string; fullName?: string } | null; onClose: () => void }) {
  const [saved, setSaved] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const input = useRef<HTMLInputElement>(null);
  const id = user?._id;

  useEffect(() => {
    setSaved(null);
    setPicked(null);
    setError("");
    if (!id) return;
    let alive = true;
    setBusy(true);
    call(id)
      .then((d) => alive && setSaved(d?.image ?? null))
      .catch((e) => alive && setError(e.message))
      .finally(() => alive && setBusy(false));
    return () => {
      alive = false;
    };
  }, [id]);

  const run = async (action: () => Promise<void>) => {
    setBusy(true);
    setError("");
    try {
      await action();
    } catch (e: any) {
      setError(e?.message || "Đã xảy ra lỗi");
    } finally {
      setBusy(false);
    }
  };
  const shown = picked ?? saved;

  return (
    <Dialog open={!!user} onClose={onClose} maxWidth="xs" fullWidth>
      <DialogTitle>Chữ ký — {user?.fullName}</DialogTitle>
      <DialogContent>
        <Box sx={{ height: 160, border: "1px dashed #c3ccda", borderRadius: 2, display: "flex", alignItems: "center", justifyContent: "center", mb: 1.5 }}>
          {shown ? (
            <img src={shown} alt="Chữ ký" style={{ maxWidth: "95%", maxHeight: 150 }} />
          ) : (
            <Typography variant="body2" color="textSecondary">{busy ? "Đang tải…" : "Chưa có chữ ký"}</Typography>
          )}
        </Box>
        <Typography variant="caption" color="textSecondary">Ảnh PNG / JPG, nên dùng PNG nền trong suốt.</Typography>
        {error && <Typography variant="body2" color="error" sx={{ mt: 1 }}>{error}</Typography>}
        <input
          ref={input}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          hidden
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = "";
            if (file) void run(async () => setPicked(await toSignatureImage(file)));
          }}
        />
      </DialogContent>
      <DialogActions>
        {saved && !picked && (
          <Button
            color="error"
            disabled={busy}
            onClick={() => void run(async () => {
              await call(id!, { method: "DELETE" });
              setSaved(null);
            })}
          >
            Xoá
          </Button>
        )}
        <Button disabled={busy} onClick={() => input.current?.click()}>Chọn ảnh</Button>
        <Button onClick={onClose}>Đóng</Button>
        <Button
          variant="contained"
          disabled={busy || !picked}
          onClick={() => void run(async () => {
            const d = await call(id!, { method: "PUT", body: JSON.stringify({ image: picked }) });
            setSaved(d?.image ?? picked);
            setPicked(null);
          })}
        >
          Lưu
        </Button>
      </DialogActions>
    </Dialog>
  );
}
