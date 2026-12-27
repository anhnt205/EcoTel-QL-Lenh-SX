import { useEffect, useRef, useState } from "react";
import { Box, Button, Dialog, DialogActions, DialogContent, DialogTitle, Typography } from "@mui/material";
import { signatureCall as call, toSignatureImage } from "./signatureApi";

/**
 * Ảnh chữ ký của cán bộ (2026-12-27, chủ dự án: "Thêm chữ ký vào chỗ danh mục quản lý cán bộ nhân viên") — dùng khi ký duyệt báo cáo ở
 * phần mềm Thống kê, nên lưu bên Thống kê (xem signatureApi).
 */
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
