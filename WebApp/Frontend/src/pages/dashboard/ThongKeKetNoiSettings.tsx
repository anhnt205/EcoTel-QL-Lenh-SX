import { useState } from "react";
import { Alert, Box, Button, Checkbox, Chip, FormControlLabel, Paper, Table, TableBody, TableCell, TableHead, TableRow, TextField, Typography } from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { ThongKeKetNoiService } from "../../services/thongKeKetNoiService";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../../components/Alert";
import { canLuuTruocKhiThu } from "./thongKeKetNoiForm";

const LINE = "#e5e9f0";
const NGUON: Record<string, string> = { giaoDien: "nhập ở đây", env: "từ cấu hình máy chủ", chuaCo: "chưa có" };
const errorMessage = (e: any) => e?.response?.data?.message || e?.message || "Đã xảy ra lỗi";

/**
 * Hệ thống > Kết nối Thống kê (chỉ admin). Token liên thông (chỉ đọc) của Thống kê sinh NGAY Ở ĐÂY (khung "Sinh token Thống kê", bản chạy cùng
 * Thống kê) hoặc dán token do Thống kê khác cấp, cùng địa chỉ Thống kê.
 * Dùng cho Tổng quan: nút "Lấy từ Thống kê" / "So sánh" ở Năng suất PXVT và sản lượng từng xe ở Digital Twin. Token mã hoá khi lưu, không hiển thị lại.
 */
export default function ThongKeKetNoiSettings() {
  const qc = useQueryClient();
  const kn = useQuery({ queryKey: ["thongKeKetNoi"], queryFn: ThongKeKetNoiService.lay });
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [ketQuaThu, setKetQuaThu] = useState<number | null>(null);
  const d = kn.data;
  const url = baseUrl ?? d?.baseUrl ?? "";
  const dayDu = !!d && d.coToken && !!d.baseUrl;

  const luu = useMutation({
    mutationFn: (body: { baseUrl?: string; token?: string; xoaToken?: boolean }) => ThongKeKetNoiService.luu(body),
    onSuccess: () => {
      showSuccessAlert("Đã lưu kết nối");
      setToken("");
      setBaseUrl(null);
      setKetQuaThu(null);
      qc.invalidateQueries({ queryKey: ["thongKeKetNoi"] });
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const thu = useMutation({
    mutationFn: () => ThongKeKetNoiService.thu(),
    onSuccess: (r) => setKetQuaThu(r.soDong),
    onError: (e: any) => {
      setKetQuaThu(null);
      showErrorAlert(errorMessage(e));
    },
  });
  const xoaToken = async () => {
    const ok = await showConfirmAlert("Xoá token đã lưu? Điều phối sẽ không lấy được số liệu từ Thống kê cho tới khi dán token mới.");
    if (ok.isConfirmed) luu.mutate({ xoaToken: true });
  };
  // Bấm "Kiểm tra kết nối" khi còn địa chỉ / token gõ dở chưa lưu → tự lưu trước rồi mới thử (máy chủ chỉ thử bằng giá trị đã lưu)
  const kiemTra = async () => {
    const can = canLuuTruocKhiThu(d?.baseUrl, { baseUrl, token });
    if (can) {
      try {
        await luu.mutateAsync(can);
      } catch (_) {
        return; // lỗi lưu đã báo ở onError
      }
    }
    thu.mutate();
  };

  return (
    <Box p={3} sx={{ bgcolor: "#f4f6f8", minHeight: "100vh" }}>
      <Typography variant="h5" fontWeight="bold" gutterBottom>
        Kết nối phần mềm Thống kê
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 2, maxWidth: 900 }}>
        Điều phối lấy số liệu thực hiện từ Thống kê (chỉ đọc) để hiện ở Tổng quan: nút "Lấy từ Thống kê" / "So sánh" của Năng suất PXVT và sản lượng từng xe ở màn Digital Twin.
      </Typography>

      <Paper variant="outlined" sx={{ borderColor: LINE, borderRadius: 2, p: 2, mb: 2 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
          <Typography variant="subtitle1" fontWeight="bold">
            Kết nối với Thống kê
          </Typography>
          {d && <Chip size="small" color={dayDu ? "success" : "warning"} label={dayDu ? "Đã có đủ thông tin kết nối" : "Chưa đủ thông tin kết nối"} />}
        </Box>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
          {d?.theoNguoiXem
            ? "Sinh token ở khung \"Sinh token Thống kê\" bên dưới (tích \"Dùng cho chính Điều phối này\" là tự lưu vào đây), hoặc dán token do Thống kê khác cấp vào ô Token."
            : "Dán địa chỉ API và token (dạng tkx_…) do phần mềm Thống kê cấp vào hai ô bên dưới."}{" "}
          Token chỉ được đọc 2 API số liệu, được mã hoá khi lưu và không hiển thị lại.
          {d?.theoNguoiXem && !d.coToken ? " Máy chủ này chạy cùng Thống kê nên chưa dán token vẫn dùng được (Thống kê kiểm quyền theo từng người xem)." : ""}
        </Typography>
        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "flex-start" }}>
          <TextField
            size="small"
            label="Địa chỉ API Thống kê"
            placeholder="http://14.225.71.145:6883/tk-api/api"
            value={url}
            onChange={(e) => setBaseUrl(e.target.value)}
            sx={{ minWidth: 280, flex: "2 1 280px" }}
            helperText={d ? `Hiện tại: ${NGUON[d.nguon.baseUrl]}` : " "}
          />
          <TextField
            size="small"
            type="password"
            autoComplete="new-password"
            label="Token do Thống kê sinh"
            placeholder={d?.coToken ? "Đã có token — để trống để giữ" : "Dán token vào đây"}
            value={token}
            onChange={(e) => setToken(e.target.value)}
            sx={{ minWidth: 260, flex: "2 1 260px" }}
            helperText={d ? `Hiện tại: ${NGUON[d.nguon.token]}${d.capNhatLuc ? ` · lưu lúc ${dayjs(d.capNhatLuc).format("HH:mm DD/MM/YYYY")}` : ""}` : " "}
          />
        </Box>
        <Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap", alignItems: "center" }}>
          <Button variant="contained" size="small" onClick={() => luu.mutate({ baseUrl: url, ...(token.trim() ? { token: token.trim() } : {}) })} disabled={luu.isPending || !url.trim()}>
            Lưu kết nối
          </Button>
          <Button variant="outlined" size="small" onClick={kiemTra} disabled={thu.isPending || luu.isPending}>
            {luu.isPending ? "Đang lưu…" : thu.isPending ? "Đang thử…" : "Kiểm tra kết nối"}
          </Button>
          {d?.nguon.token === "giaoDien" && (
            <Button color="error" size="small" onClick={xoaToken} disabled={luu.isPending}>
              Xoá token
            </Button>
          )}
          {ketQuaThu !== null && (
            <Typography variant="body2" color="success.main">
              Kết nối được: báo cáo tháng này có {ketQuaThu} dòng
            </Typography>
          )}
        </Box>
      </Paper>

      {d?.theoNguoiXem && <SinhTokenThongKe onSaved={() => qc.invalidateQueries({ queryKey: ["thongKeKetNoi"] })} />}
    </Box>
  );
}

const TRANG_THAI: Record<string, { label: string; color: "success" | "default" | "error" }> = {
  ACTIVE: { label: "Đang dùng được", color: "success" },
  EXPIRED: { label: "Hết hạn", color: "default" },
  REVOKED: { label: "Đã thu hồi", color: "error" },
};
const fmt = (s?: string | null) => (s ? dayjs(s).format("HH:mm DD/MM/YYYY") : "—");

/** Chép chữ vào bộ nhớ tạm — trang chạy http (không phải https) thì navigator.clipboard không có, dùng cách cũ. */
async function chep(text: string) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch (_) {
    /* thử cách cũ */
  }
  const ta = document.createElement("textarea");
  ta.value = text;
  ta.setAttribute("readonly", "");
  ta.style.position = "fixed";
  ta.style.opacity = "0";
  document.body.appendChild(ta);
  ta.select();
  let ok = false;
  try {
    ok = document.execCommand("copy");
  } catch (_) {
    ok = false;
  }
  document.body.removeChild(ta);
  return ok;
}

/**
 * Sinh / thu hồi token liên thông của Thống kê NGAY Ở ĐÂY (2026-12-26, chủ dự án: "Sinh token để ở đây không để ở danh mục") — token cấp cho
 * Điều phối hoặc Tài sản lấy để kết nối. Chỉ hiện ở bản Điều phối chạy cùng Thống kê. Token rõ hiện MỘT lần ngay sau khi sinh.
 */
function SinhTokenThongKe({ onSaved }: { onSaved: () => void }) {
  const qc = useQueryClient();
  const ds = useQuery({ queryKey: ["thongKeToken"], queryFn: ThongKeKetNoiService.dsToken });
  const [ten, setTen] = useState("Tài sản");
  const [soNgay, setSoNgay] = useState("365");
  const [dungChoDieuPhoi, setDungChoDieuPhoi] = useState(false);
  const [thuHoiCu, setThuHoiCu] = useState(false);
  const [moi, setMoi] = useState<{ ten: string; token: string; daLuu: boolean } | null>(null);
  const diaChiNgoai = `${window.location.origin}/tk-api/api`;

  const sinh = useMutation({
    mutationFn: () => ThongKeKetNoiService.sinhToken({ ten: ten.trim(), soNgay: Number(soNgay) || undefined, thuHoiCu, dungChoDieuPhoi }),
    onSuccess: (r) => {
      setMoi({ ten: r.info?.name ?? ten, token: r.token, daLuu: r.daLuuChoDieuPhoi });
      qc.invalidateQueries({ queryKey: ["thongKeToken"] });
      if (r.daLuuChoDieuPhoi) onSaved();
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const thuHoi = useMutation({
    mutationFn: (id: number) => ThongKeKetNoiService.thuHoiToken(id),
    onSuccess: () => {
      showSuccessAlert("Đã thu hồi token");
      qc.invalidateQueries({ queryKey: ["thongKeToken"] });
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const xacNhanThuHoi = async (id: number, name: string, prefix: string) => {
    const ok = await showConfirmAlert(`Thu hồi token "${name}" (${prefix}…)? Bên nào đang dùng token này (Điều phối, Tài sản…) sẽ bị từ chối ngay.`);
    if (ok.isConfirmed) thuHoi.mutate(id);
  };
  const chepVa = async (text: string, what: string) => ((await chep(text)) ? showSuccessAlert(`Đã chép ${what}`) : showErrorAlert("Không chép được — bôi đen rồi chuột phải để sao chép"));

  return (
    <Paper variant="outlined" sx={{ borderColor: LINE, borderRadius: 2, p: 2, mb: 2 }}>
      <Typography variant="subtitle1" fontWeight="bold" sx={{ mb: 0.5 }}>
        Sinh token Thống kê
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
        Cấp token chỉ-đọc của Thống kê cho Điều phối hoặc phần mềm khác (vd Tài sản) lấy để kết nối. Mỗi bên nên dùng một token riêng để thu hồi riêng được. Token chỉ hiện MỘT lần ngay sau khi sinh.
      </Typography>
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center" }}>
        <TextField size="small" label="Tên gợi nhớ (cấp cho ai)" value={ten} onChange={(e) => setTen(e.target.value)} sx={{ minWidth: 240, flex: "2 1 240px" }} />
        <TextField
          size="small"
          type="number"
          label="Thời hạn (ngày)"
          value={soNgay}
          onChange={(e) => setSoNgay(e.target.value)}
          inputProps={{ min: 1, max: 730 }}
          sx={{ width: 150 }}
        />
        <FormControlLabel control={<Checkbox size="small" checked={dungChoDieuPhoi} onChange={(e) => setDungChoDieuPhoi(e.target.checked)} />} label="Dùng cho chính Điều phối này" />
        <FormControlLabel control={<Checkbox size="small" checked={thuHoiCu} onChange={(e) => setThuHoiCu(e.target.checked)} />} label="Thu hồi mọi token cũ" />
        <Button variant="contained" size="small" onClick={() => sinh.mutate()} disabled={sinh.isPending || !ten.trim()}>
          {sinh.isPending ? "Đang sinh…" : "Sinh token"}
        </Button>
      </Box>

      {moi && (
        <Alert severity="success" sx={{ mt: 1.5 }} onClose={() => setMoi(null)}>
          <Typography variant="body2" sx={{ mb: 1 }}>
            Token mới cho <b>{moi.ten}</b> — chỉ hiện MỘT lần, sao chép ngay.{moi.daLuu ? " Đã lưu làm token kết nối của Điều phối này." : ""} Bên kia dán token và địa chỉ API dưới đây.
          </Typography>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center", mb: 1 }}>
            <TextField size="small" label="Token" value={moi.token} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} sx={{ minWidth: 360, flex: "1 1 360px", bgcolor: "#fff" }} />
            <Button size="small" variant="outlined" onClick={() => chepVa(moi.token, "token")}>
              Sao chép token
            </Button>
          </Box>
          <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap", alignItems: "center" }}>
            <TextField size="small" label="Địa chỉ API Thống kê (cho bên khác)" value={diaChiNgoai} InputProps={{ readOnly: true }} onFocus={(e) => e.target.select()} sx={{ minWidth: 360, flex: "1 1 360px", bgcolor: "#fff" }} />
            <Button size="small" variant="outlined" onClick={() => chepVa(diaChiNgoai, "địa chỉ")}>
              Sao chép địa chỉ
            </Button>
          </Box>
        </Alert>
      )}

      <Typography variant="subtitle2" fontWeight="bold" sx={{ mt: 2, mb: 1 }}>
        Token đã cấp
      </Typography>
      {ds.isError ? (
        <Typography variant="body2" color="error">
          {errorMessage(ds.error)}
        </Typography>
      ) : (
        <Box sx={{ overflowX: "auto" }}>
          <Table size="small" sx={{ "& th": { fontWeight: 700, whiteSpace: "nowrap" }, "& td": { whiteSpace: "nowrap" } }}>
            <TableHead>
              <TableRow>
                <TableCell>Tên gợi nhớ</TableCell>
                <TableCell>Mã đầu</TableCell>
                <TableCell>Trạng thái</TableCell>
                <TableCell>Sinh lúc</TableCell>
                <TableCell>Người sinh</TableCell>
                <TableCell>Hết hạn</TableCell>
                <TableCell>Dùng lần cuối</TableCell>
                <TableCell />
              </TableRow>
            </TableHead>
            <TableBody>
              {(ds.data ?? []).map((t) => (
                <TableRow key={t.id}>
                  <TableCell>{t.name}</TableCell>
                  <TableCell sx={{ fontFamily: "monospace" }}>{t.tokenPrefix}…</TableCell>
                  <TableCell>
                    <Chip size="small" color={TRANG_THAI[t.status]?.color ?? "default"} label={TRANG_THAI[t.status]?.label ?? t.status} />
                  </TableCell>
                  <TableCell>{fmt(t.createdAt)}</TableCell>
                  <TableCell>{t.createdBy || "—"}</TableCell>
                  <TableCell>{fmt(t.expiresAt)}</TableCell>
                  <TableCell>{fmt(t.lastUsedAt)}</TableCell>
                  <TableCell align="right">
                    {t.status === "ACTIVE" && (
                      <Button color="error" size="small" onClick={() => xacNhanThuHoi(t.id, t.name, t.tokenPrefix)} disabled={thuHoi.isPending}>
                        Thu hồi
                      </Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
              {!ds.isLoading && (ds.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={8} sx={{ color: "text.secondary" }}>
                    Chưa cấp token nào.
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </Box>
      )}
    </Paper>
  );
}
