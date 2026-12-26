import { useState } from "react";
import { Box, Button, Chip, Paper, TextField, Typography } from "@mui/material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import { useNavigate } from "react-router-dom";
import { TK_TOKEN_ITEM, tkPageRoute } from "../../layout/thongkeMenu";
import { ThongKeKetNoiService } from "../../services/thongKeKetNoiService";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../../components/Alert";
import { canLuuTruocKhiThu } from "./thongKeKetNoiForm";

const LINE = "#e5e9f0";
const NGUON: Record<string, string> = { giaoDien: "nhập ở đây", env: "từ cấu hình máy chủ", chuaCo: "chưa có" };
const errorMessage = (e: any) => e?.response?.data?.message || e?.message || "Đã xảy ra lỗi";

/**
 * Hệ thống > Kết nối Thống kê (chỉ admin): dán địa chỉ + token liên thông (chỉ đọc) do Thống kê cấp. Token sinh ở phần mềm Thống kê, trang
 * "Token kết nối" (2026-12-26, chủ dự án: "Phải sinh ở phần mềm thống kê chứ") — ở đây không sinh token.
 * Dùng cho Tổng quan: nút "Lấy từ Thống kê" / "So sánh" ở Năng suất PXVT và sản lượng từng xe ở Digital Twin. Token mã hoá khi lưu, không hiển thị lại.
 */
export default function ThongKeKetNoiSettings() {
  const qc = useQueryClient();
  const navigate = useNavigate();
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
            ? "Token sinh ở phần mềm Thống kê, trang «Token kết nối»; chép rồi dán vào ô Token."
            : "Dán địa chỉ API và token (dạng tkx_…) do phần mềm Thống kê cấp vào hai ô bên dưới."}{" "}
          Token chỉ được đọc 2 API số liệu, được mã hoá khi lưu và không hiển thị lại.
          {d?.theoNguoiXem && !d.coToken ? " Máy chủ này chạy cùng Thống kê nên chưa dán token vẫn dùng được (Thống kê kiểm quyền theo từng người xem)." : ""}
        </Typography>
        {d?.theoNguoiXem && (
          <Button size="small" sx={{ mb: 1.5 }} onClick={() => navigate(tkPageRoute(TK_TOKEN_ITEM.to))}>
            Mở trang Token kết nối của Thống kê
          </Button>
        )}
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
    </Box>
  );
}
