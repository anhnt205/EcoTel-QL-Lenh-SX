import React, { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Checkbox,
  Chip,
  CircularProgress,
  Collapse,
  MenuItem,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Sync as SyncIcon, DoneAll as DoneAllIcon } from "@mui/icons-material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import TaiSanSyncService, { BangRaSoat, DongRaSoat, HanhDong, KetNoiService, KetQuaApDung } from "../../services/taiSanSyncService";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../../components/Alert";

const LINE = "#e5e9f0";
const errorMessage = (e: any) => e?.response?.data?.message || e?.message || "Đã xảy ra lỗi";

const NHAN: Record<HanhDong, { label: string; color: "success" | "info" | "default" | "warning" }> = {
  moi: { label: "Thêm mới", color: "success" },
  capNhat: { label: "Cập nhật", color: "info" },
  khongDoi: { label: "Không đổi", color: "default" },
  canXem: { label: "Cần xử lý tay", color: "warning" },
};

const Stat = ({ label, value, color, hint }: { label: string; value: number; color?: string; hint?: string }) => (
  <Box sx={{ p: 1.5, border: `1px solid ${LINE}`, borderRadius: 2, minWidth: 140, flex: "1 1 140px", bgcolor: "#fff" }}>
    <Typography variant="caption" color="textSecondary">
      {label}
    </Typography>
    <Typography sx={{ fontSize: 24, fontWeight: 800, color: color || "#1a2027", lineHeight: 1.2 }}>{value.toLocaleString("vi-VN")}</Typography>
    {hint && (
      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
        {hint}
      </Typography>
    )}
  </Box>
);

/**
 * Hệ thống > Đồng bộ Tài sản (chỉ admin).
 * Bước 1: "Kéo dữ liệu" → máy chủ lấy xe/máy từ Quản lý tài sản, so với danh mục thiết bị, trả BẢNG RÀ SOÁT (chưa ghi gì).
 * Bước 2: admin tick các dòng muốn nhận → "Cập nhật vào danh mục" mới ghi (thêm mới + cập nhật thiết bị cũ).
 */
export default function TaiSanSyncSettings() {
  const [bang, setBang] = useState<BangRaSoat | null>(null);
  const [chon, setChon] = useState<Set<string>>(new Set());
  const [loc, setLoc] = useState<"tatCa" | HanhDong>("tatCa");
  const [q, setQ] = useState("");
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(25);
  const [ketQua, setKetQua] = useState<KetQuaApDung | null>(null);

  const keo = useMutation({
    mutationFn: () => TaiSanSyncService.xemTruoc(),
    onSuccess: (d) => {
      setBang(d);
      setKetQua(null);
      setPage(0);
      setChon(new Set(d.dong.filter((r) => r.macDinhChon).map((r) => r.idTaiSan)));
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });

  const apDung = useMutation({
    mutationFn: (ids: string[]) => TaiSanSyncService.apDung(ids),
    onSuccess: (r) => {
      setKetQua(r);
      showSuccessAlert(`Đã thêm ${r.tao}, cập nhật ${r.capNhat}${r.boQua ? `, bỏ qua ${r.boQua}` : ""}`);
      keo.mutate(); // kéo lại để bảng phản ánh trạng thái sau khi ghi
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });

  const dsLoc = useMemo(() => {
    if (!bang) return [] as DongRaSoat[];
    const k = q.trim().toLowerCase();
    return bang.dong.filter(
      (r) =>
        (loc === "tatCa" || r.hanhDong === loc) &&
        (!k || [r.ma, r.kieu, r.ten, r.donVi, r.loai, r.thietBi?.code, r.thietBi?.name].some((v) => (v || "").toLowerCase().includes(k))),
    );
  }, [bang, loc, q]);
  const trang = dsLoc.slice(page * limit, page * limit + limit);
  const ghiDuoc = (r: DongRaSoat) => r.hanhDong === "moi" || r.hanhDong === "capNhat";
  const ghiDuocTrongLoc = dsLoc.filter(ghiDuoc);
  const tatCaDaChon = ghiDuocTrongLoc.length > 0 && ghiDuocTrongLoc.every((r) => chon.has(r.idTaiSan));
  const doiChon = (id: string) =>
    setChon((s) => {
      const n = new Set(s);
      if (n.has(id)) n.delete(id);
      else n.add(id);
      return n;
    });
  const chonTatCaTrongLoc = () =>
    setChon((s) => {
      const n = new Set(s);
      if (tatCaDaChon) ghiDuocTrongLoc.forEach((r) => n.delete(r.idTaiSan));
      else ghiDuocTrongLoc.forEach((r) => n.add(r.idTaiSan));
      return n;
    });

  const soMoi = bang ? bang.dong.filter((r) => chon.has(r.idTaiSan) && r.hanhDong === "moi").length : 0;
  const soCu = bang ? bang.dong.filter((r) => chon.has(r.idTaiSan) && r.hanhDong === "capNhat").length : 0;
  const capNhat = async () => {
    const ok = await showConfirmAlert(
      `Ghi vào danh mục thiết bị: thêm mới ${soMoi}, cập nhật ${soCu} thiết bị đã có?\nChỉ đổi mã, tên, biển số, loại, đơn vị, công suất và liên kết Tài sản. Trạng thái, toạ độ, file đính kèm giữ nguyên.`,
    );
    if (ok.isConfirmed) apDung.mutate([...chon]);
  };

  const t = bang?.thongKe;
  return (
    <Box p={3} sx={{ bgcolor: "#f4f6f8", minHeight: "100vh" }}>
      <Typography variant="h5" fontWeight="bold" gutterBottom>
        Đồng bộ thiết bị từ Quản lý tài sản
      </Typography>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 2, maxWidth: 900 }}>
        Kéo danh sách xe/máy từ phần mềm Quản lý tài sản, rà soát từng dòng rồi mới cập nhật vào danh mục thiết bị. Thiết bị đã có được ghép theo liên kết Tài sản,
        sau đó theo mã / biển số — không tạo trùng. Dòng mơ hồ chỉ được liệt kê để xử lý tay.
      </Typography>

      <KetNoiTaiSan />

      <Box sx={{ display: "flex", gap: 1.5, alignItems: "center", flexWrap: "wrap", mb: 2 }}>
        <Button variant="contained" startIcon={keo.isPending ? <CircularProgress size={16} color="inherit" /> : <SyncIcon />} disabled={keo.isPending || apDung.isPending} onClick={() => keo.mutate()}>
          {bang ? "Kéo lại dữ liệu" : "Kéo dữ liệu từ Tài sản"}
        </Button>
        {bang && (
          <Typography variant="caption" color="textSecondary">
            Kéo lúc {dayjs(bang.daKeoLuc).format("HH:mm:ss DD/MM/YYYY")}
          </Typography>
        )}
      </Box>

      {keo.isError && (
        <Alert severity="error" sx={{ mb: 2 }}>
          {errorMessage(keo.error)}
        </Alert>
      )}
      {bang?.khoaGhi && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          Danh mục thiết bị đang do phần mềm Thống kê quản lý nên không ghi trực tiếp từ Tài sản được. Bảng dưới chỉ để xem và đối chiếu.
        </Alert>
      )}
      {ketQua && ketQua.loi.length > 0 && (
        <Alert severity="warning" sx={{ mb: 2 }}>
          {ketQua.loi.length} dòng không ghi được:
          <ul style={{ margin: "4px 0 0", paddingLeft: 18 }}>
            {ketQua.loi.slice(0, 8).map((l) => (
              <li key={l.idTaiSan}>
                {l.idTaiSan}: {l.thongBao}
              </li>
            ))}
          </ul>
        </Alert>
      )}

      {bang && t && (
        <>
          <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", mb: 2 }}>
            <Stat label="Thêm mới" value={t.moi} color="#2e7d32" hint="Chưa có thiết bị tương ứng" />
            <Stat label="Cập nhật" value={t.capNhat} color="#0277bd" hint="Thiết bị đã có, khác thông tin / chưa gắn" />
            <Stat label="Không đổi" value={t.khongDoi} />
            <Stat label="Cần xử lý tay" value={t.canXem} color="#ed6c02" hint="Trùng / xung đột liên kết" />
            <Stat label="Chỉ có ở Điều phối" value={t.chiCoOLocal} hint={`Trên tổng ${t.tongThietBiDieuPhoi.toLocaleString("vi-VN")} thiết bị`} />
            <Stat label="Mất liên kết" value={t.matLienKet} hint="Đã gắn Tài sản nhưng không còn trong danh sách xe/máy (nhóm chưa gắn cờ hoặc đã xóa)" />
          </Box>

          <Paper variant="outlined" sx={{ borderColor: LINE, borderRadius: 2, mb: 2 }}>
            <Box sx={{ p: 1.5, display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", borderBottom: `1px solid ${LINE}` }}>
              <TextField select size="small" label="Hiển thị" value={loc} onChange={(e) => { setLoc(e.target.value as any); setPage(0); }} sx={{ minWidth: 170 }}>
                <MenuItem value="tatCa">Tất cả ({bang.tong})</MenuItem>
                <MenuItem value="moi">Thêm mới ({t.moi})</MenuItem>
                <MenuItem value="capNhat">Cập nhật ({t.capNhat})</MenuItem>
                <MenuItem value="canXem">Cần xử lý tay ({t.canXem})</MenuItem>
                <MenuItem value="khongDoi">Không đổi ({t.khongDoi})</MenuItem>
              </TextField>
              <TextField size="small" label="Tìm mã / biển số / tên / đơn vị" value={q} onChange={(e) => { setQ(e.target.value); setPage(0); }} sx={{ minWidth: 260 }} />
              <Box flexGrow={1} />
              <Typography variant="body2">
                Đã chọn <b>{chon.size}</b> (thêm {soMoi} · cập nhật {soCu})
              </Typography>
              <Button
                variant="contained"
                color="success"
                startIcon={apDung.isPending ? <CircularProgress size={16} color="inherit" /> : <DoneAllIcon />}
                disabled={apDung.isPending || keo.isPending || chon.size === 0 || bang.khoaGhi}
                onClick={capNhat}
              >
                Cập nhật vào danh mục
              </Button>
            </Box>
            <TableContainer sx={{ maxHeight: "60vh" }}>
              <Table size="small" stickyHeader>
                <TableHead>
                  <TableRow>
                    <TableCell padding="checkbox">
                      <Checkbox size="small" checked={tatCaDaChon} indeterminate={!tatCaDaChon && ghiDuocTrongLoc.some((r) => chon.has(r.idTaiSan))} onChange={chonTatCaTrongLoc} disabled={bang.khoaGhi || ghiDuocTrongLoc.length === 0} />
                    </TableCell>
                    <TableCell>Kết quả rà soát</TableCell>
                    <TableCell>Số thẻ / biển số · Kiểu (Tài sản)</TableCell>
                    <TableCell>Tên</TableCell>
                    <TableCell>Loại · Xe/Máy</TableCell>
                    <TableCell>Đơn vị</TableCell>
                    <TableCell>Thiết bị Điều phối / Khác biệt</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {trang.map((r) => (
                    <TableRow key={r.idTaiSan} hover selected={chon.has(r.idTaiSan)}>
                      <TableCell padding="checkbox">
                        <Checkbox size="small" checked={chon.has(r.idTaiSan)} disabled={!ghiDuoc(r) || bang.khoaGhi} onChange={() => doiChon(r.idTaiSan)} />
                      </TableCell>
                      <TableCell>
                        <Chip size="small" label={NHAN[r.hanhDong].label} color={NHAN[r.hanhDong].color} variant={r.hanhDong === "khongDoi" ? "outlined" : "filled"} />
                        {r.lyDo && (
                          <Typography variant="caption" color="textSecondary" sx={{ display: "block", maxWidth: 220 }}>
                            {r.lyDo}
                          </Typography>
                        )}
                      </TableCell>
                      <TableCell>
                        <b>{r.ma || "—"}</b>
                        <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
                          {r.kieu || "(không kiểu)"}
                        </Typography>
                      </TableCell>
                      <TableCell>{r.ten || "—"}</TableCell>
                      <TableCell>
                        {r.loai || r.nhom || "—"}
                        <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
                          {r.xeMay === "XE" ? "Xe" : r.xeMay === "MAY" ? "Máy" : r.xeMay}
                          {!r.dangSuDung ? " · dừng hoạt động" : ""}
                        </Typography>
                      </TableCell>
                      <TableCell>{r.donVi || "—"}</TableCell>
                      <TableCell sx={{ minWidth: 260 }}>
                        {r.thietBi && (
                          <Typography variant="body2" sx={{ mb: 0.5 }}>
                            {r.thietBi.code} · {r.thietBi.name} {r.thietBi.vehicleNumber ? `· ${r.thietBi.vehicleNumber}` : ""}
                          </Typography>
                        )}
                        {r.thietBiLienQuan?.map((d) => (
                          <Typography key={d.id} variant="body2" color="warning.main">
                            ↔ {d.code} · {d.name} {d.vehicleNumber ? `· ${d.vehicleNumber}` : ""}
                          </Typography>
                        ))}
                        {r.khacBiet.map((k) => (
                          <Typography key={k.truong} variant="caption" sx={{ display: "block" }}>
                            <b>{k.nhan}:</b> <span style={{ color: "#b71c1c", textDecoration: k.cu && k.cu !== "(chưa gắn)" ? "line-through" : "none" }}>{k.cu || "(trống)"}</span> → <span style={{ color: "#1b5e20" }}>{k.moi}</span>
                          </Typography>
                        ))}
                        {r.canhBao.map((c) => (
                          <Typography key={c} variant="caption" color="warning.main" sx={{ display: "block" }}>
                            ⚠ {c}
                          </Typography>
                        ))}
                      </TableCell>
                    </TableRow>
                  ))}
                  {trang.length === 0 && (
                    <TableRow>
                      <TableCell colSpan={7} align="center" sx={{ py: 4, color: "text.secondary" }}>
                        Không có dòng nào
                      </TableCell>
                    </TableRow>
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={dsLoc.length}
              page={page}
              rowsPerPage={limit}
              rowsPerPageOptions={[25, 50, 100]}
              onPageChange={(_, p) => setPage(p)}
              onRowsPerPageChange={(e) => { setLimit(Number(e.target.value)); setPage(0); }}
              labelRowsPerPage="Số dòng"
            />
          </Paper>

          <ThietBiRieng tieuDe="Thiết bị chỉ có ở Điều phối (không khớp tài sản nào — giữ nguyên)" ds={bang.chiCoOLocal} tong={t.chiCoOLocal} />
          <ThietBiRieng tieuDe="Thiết bị mất liên kết (đã gắn Tài sản nhưng tài sản không còn trong danh sách xe/máy — có thể do nhóm chưa gắn cờ, chưa chắc là đã xóa)" ds={bang.matLienKet} tong={t.matLienKet} />
        </>
      )}
    </Box>
  );
}


const NGUON: Record<string, string> = { giaoDien: "nhập ở đây", env: "từ cấu hình máy chủ", chuaCo: "chưa có" };

/** Mục "Kết nối": Tài sản sinh token → admin dán vào đây cùng địa chỉ + mã công ty. Token chỉ gửi đi một chiều, không hiện lại. */
function KetNoiTaiSan() {
  const qc = useQueryClient();
  const kn = useQuery({ queryKey: ["taiSanKetNoi"], queryFn: KetNoiService.lay });
  const [baseUrl, setBaseUrl] = useState<string | null>(null);
  const [idCongTy, setIdCongTy] = useState<string | null>(null);
  const [token, setToken] = useState("");
  const [ketQuaThu, setKetQuaThu] = useState<{ tong: number; xe: number; may: number } | null>(null);
  const d = kn.data;
  const url = baseUrl ?? d?.baseUrl ?? "";
  const cty = idCongTy ?? d?.idCongTy ?? "";
  const luu = useMutation({
    mutationFn: (body: { baseUrl?: string; idCongTy?: string; token?: string; xoaToken?: boolean }) => KetNoiService.luu(body),
    onSuccess: () => {
      showSuccessAlert("Đã lưu kết nối");
      setToken("");
      setBaseUrl(null);
      setIdCongTy(null);
      setKetQuaThu(null);
      qc.invalidateQueries({ queryKey: ["taiSanKetNoi"] });
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const thu = useMutation({
    mutationFn: () => KetNoiService.thu(),
    onSuccess: (r) => setKetQuaThu(r),
    onError: (e: any) => {
      setKetQuaThu(null);
      showErrorAlert(errorMessage(e));
    },
  });
  const luuKetNoi = () => luu.mutate({ baseUrl: url, idCongTy: cty, ...(token.trim() ? { token: token.trim() } : {}) });
  const xoaToken = async () => {
    const ok = await showConfirmAlert("Xoá token đã lưu? Điều phối sẽ không kéo được dữ liệu từ Tài sản cho tới khi dán token mới.");
    if (ok.isConfirmed) luu.mutate({ xoaToken: true });
  };
  return (
    <Paper variant="outlined" sx={{ borderColor: LINE, borderRadius: 2, p: 2, mb: 2 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, mb: 1.5, flexWrap: "wrap" }}>
        <Typography variant="subtitle1" fontWeight="bold">
          Kết nối với Quản lý tài sản
        </Typography>
        {d && <Chip size="small" color={d.coToken && d.baseUrl && d.idCongTy ? "success" : "warning"} label={d.coToken && d.baseUrl && d.idCongTy ? "Đã có đủ thông tin kết nối" : "Chưa đủ thông tin kết nối"} />}
      </Box>
      <Typography variant="body2" color="textSecondary" sx={{ mb: 1.5 }}>
        Vào Quản lý tài sản tạo token cho Điều phối, rồi dán vào ô bên dưới. Token được mã hoá khi lưu và không hiển thị lại.
      </Typography>
      <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "flex-start" }}>
        <TextField size="small" label="Địa chỉ Quản lý tài sản" placeholder="http://14.225.71.145:6886" value={url} onChange={(e) => setBaseUrl(e.target.value)} sx={{ minWidth: 280, flex: "2 1 280px" }} helperText={d ? `Hiện tại: ${NGUON[d.nguon.baseUrl]}` : " "} />
        <TextField size="small" label="Mã công ty" placeholder="CT001" value={cty} onChange={(e) => setIdCongTy(e.target.value)} sx={{ minWidth: 120, flex: "0 1 140px" }} helperText={d ? `Hiện tại: ${NGUON[d.nguon.idCongTy]}` : " "} />
        <TextField
          size="small"
          type="password"
          autoComplete="new-password"
          label="Token do Tài sản sinh"
          placeholder={d?.coToken ? "Đã có token — để trống để giữ" : "Dán token vào đây"}
          value={token}
          onChange={(e) => setToken(e.target.value)}
          sx={{ minWidth: 260, flex: "2 1 260px" }}
          helperText={d ? `Hiện tại: ${NGUON[d.nguon.token]}` : " "}
        />
      </Box>
      <Box sx={{ display: "flex", gap: 1, mt: 1, flexWrap: "wrap", alignItems: "center" }}>
        <Button variant="contained" size="small" onClick={luuKetNoi} disabled={luu.isPending || !url.trim() || !cty.trim()}>
          Lưu kết nối
        </Button>
        <Button variant="outlined" size="small" onClick={() => thu.mutate()} disabled={thu.isPending || luu.isPending}>
          {thu.isPending ? "Đang thử…" : "Kiểm tra kết nối"}
        </Button>
        {d?.nguon.token === "giaoDien" && (
          <Button color="error" size="small" onClick={xoaToken} disabled={luu.isPending}>
            Xoá token
          </Button>
        )}
        {ketQuaThu && (
          <Typography variant="body2" color="success.main">
            Kết nối được: {ketQuaThu.tong} thiết bị (xe {ketQuaThu.xe} · máy {ketQuaThu.may})
          </Typography>
        )}
      </Box>
    </Paper>
  );
}

function ThietBiRieng({ tieuDe, ds, tong }: { tieuDe: string; ds: { id: string; code?: string; name?: string; vehicleNumber?: string }[]; tong: number }) {
  const [mo, setMo] = useState(false);
  if (tong === 0) return null;
  return (
    <Paper variant="outlined" sx={{ borderColor: LINE, borderRadius: 2, mb: 1.5, p: 1.5 }}>
      <Box sx={{ display: "flex", alignItems: "center", gap: 1, cursor: "pointer" }} onClick={() => setMo(!mo)}>
        <Typography variant="subtitle2" fontWeight="bold">
          {tieuDe}: {tong.toLocaleString("vi-VN")}
        </Typography>
        <Box flexGrow={1} />
        <Button size="small">{mo ? "Thu gọn" : "Xem"}</Button>
      </Box>
      <Collapse in={mo}>
        <Box sx={{ mt: 1, columnCount: { xs: 1, md: 3 }, fontSize: 13 }}>
          {ds.map((d) => (
            <div key={d.id}>
              {d.code} · {d.name} {d.vehicleNumber ? `· ${d.vehicleNumber}` : ""}
            </div>
          ))}
          {tong > ds.length && <div>… và {tong - ds.length} thiết bị nữa</div>}
        </Box>
      </Collapse>
    </Paper>
  );
}
