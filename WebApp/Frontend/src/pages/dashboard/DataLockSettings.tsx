import React, { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  Divider,
  FormControlLabel,
  Grid,
  MenuItem,
  Paper,
  Switch,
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
import { LockOpen as LockOpenIcon, Lock as LockIcon, Search as SearchIcon } from "@mui/icons-material";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import dayjs from "dayjs";
import DataLockService from "../../services/dataLockService";
import { showConfirmAlert, showErrorAlert, showSuccessAlert } from "../../components/Alert";

const LINE = "#e5e9f0";
const UNLOCK_HOURS = [1, 6, 12, 24, 48, 72, 168];
const errorMessage = (e: any) => e?.response?.data?.message || e?.message || "Đã xảy ra lỗi";
const fmtTime = (v?: string) => (v ? dayjs(v).format("HH:mm DD/MM/YYYY") : "—");

const Stat = ({ label, value, hint, color }: { label: string; value: number | string; hint?: string; color?: string }) => (
  <Box sx={{ p: 1.5, border: `1px solid ${LINE}`, borderRadius: 2, minWidth: 150, flex: "1 1 150px" }}>
    <Typography variant="caption" color="textSecondary">
      {label}
    </Typography>
    <Typography sx={{ fontSize: 24, fontWeight: 800, color: color || "#1a2027", lineHeight: 1.2 }}>
      {typeof value === "number" ? value.toLocaleString("vi-VN") : value}
    </Typography>
    {hint && (
      <Typography variant="caption" color="textSecondary" sx={{ display: "block" }}>
        {hint}
      </Typography>
    )}
  </Box>
);

/** Hệ thống > Khóa dữ liệu (chỉ admin): trạng thái, bật/tắt + số giờ, mở khoá từng lệnh có thời hạn. */
export default function DataLockSettings() {
  const qc = useQueryClient();
  const status = useQuery({ queryKey: ["dataLock", "status"], queryFn: DataLockService.status, refetchInterval: 60000 });
  const unlocked = useQuery({ queryKey: ["dataLock", "unlocked"], queryFn: DataLockService.unlocked, refetchInterval: 60000 });
  const st = status.data;

  // ── Cấu hình
  const [hoursInput, setHoursInput] = useState<string>("");
  const hoursShown = hoursInput !== "" ? hoursInput : st ? String(st.hours) : "";
  const hoursNum = Number(hoursShown);
  const hoursValid = Number.isInteger(hoursNum) && hoursNum >= 1 && hoursNum <= 720;
  const refresh = () => {
    qc.invalidateQueries({ queryKey: ["dataLock"] });
  };
  const configMutation = useMutation({
    mutationFn: (body: { enabled?: boolean | null; hours?: number | null }) => DataLockService.saveConfig(body),
    onSuccess: (res: any) => {
      showSuccessAlert(res?.message || "Đã lưu");
      setHoursInput("");
      refresh();
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const toggleEnabled = async (next: boolean) => {
    const ok = await showConfirmAlert(
      next
        ? "Bật khoá dữ liệu? Từ lúc này, lệnh hoàn thành quá thời hạn sẽ không sửa được (kể cả báo chuyến, báo công) trừ khi admin mở khoá."
        : "TẮT khoá dữ liệu? Lệnh / báo chuyến / báo công sẽ sửa tự do trở lại và dữ liệu cũ KHÔNG còn được giữ nguyên khi danh mục đổi. Chỉ tắt khi thật cần.",
    );
    if (ok.isConfirmed) configMutation.mutate({ enabled: next });
  };

  // ── Tìm lệnh để mở khoá
  const [from, setFrom] = useState(dayjs().subtract(7, "day").format("YYYY-MM-DD"));
  const [to, setTo] = useState(dayjs().format("YYYY-MM-DD"));
  const [q, setQ] = useState("");
  const [applied, setApplied] = useState({ from, to, q: "" });
  const [page, setPage] = useState(0);
  const [limit, setLimit] = useState(20);
  const orders = useQuery({
    queryKey: ["dataLock", "orders", applied, page, limit],
    queryFn: () =>
      DataLockService.searchOrders({
        page: page + 1,
        limit,
        startTime: dayjs(applied.from).toISOString(),
        endTime: dayjs(applied.to).toISOString(),
        q: applied.q || undefined,
      }),
  });
  const lockState = (o: any): { label: string; color: "success" | "error" | "warning" } => {
    const now = Date.now();
    if (o.unlockedUntil && new Date(o.unlockedUntil).getTime() > now)
      return { label: `Đang mở khoá đến ${fmtTime(o.unlockedUntil)}`, color: "warning" };
    const hours = st?.hours ?? 48;
    const end = o.endTime ? new Date(o.endTime).getTime() : NaN;
    if (!Number.isFinite(end) || now - end > hours * 3600 * 1000) return { label: "Đã khoá", color: "error" };
    return { label: "Còn sửa được", color: "success" };
  };

  // ── Mở khoá / khoá lại
  const [target, setTarget] = useState<any | null>(null);
  const [hours, setHours] = useState(24);
  const [reason, setReason] = useState("");
  const unlockMutation = useMutation({
    mutationFn: () => DataLockService.unlock(target._id, { hours, reason }),
    onSuccess: (res: any) => {
      showSuccessAlert(res?.message || "Đã mở khoá");
      setTarget(null);
      setReason("");
      refresh();
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });
  const lockMutation = useMutation({
    mutationFn: (id: string) => DataLockService.lock(id),
    onSuccess: (res: any) => {
      showSuccessAlert(res?.message || "Đã khoá lại");
      refresh();
    },
    onError: (e: any) => showErrorAlert(errorMessage(e)),
  });

  const orderLabel = (o: any) =>
    `${dayjs(o.workingDate).format("DD/MM/YYYY")} · ${o.shift?.name || "—"} · ${o.assignedTo?.fullName || "—"}${o.assignedTo?.salaryCode ? ` (${o.assignedTo.salaryCode})` : ""}`;

  return (
    <Box p={3} sx={{ bgcolor: "#f4f6f8", minHeight: "100vh" }}>
      <Typography variant="h4" fontWeight="bold" gutterBottom sx={{ mb: 1, color: "#1a2027" }}>
        Khóa dữ liệu
      </Typography>
      <Typography variant="body1" color="textSecondary" sx={{ mb: 3 }}>
        Lệnh sản xuất hoàn thành quá thời hạn (mặc định 48 giờ) bị khoá: lệnh, báo chuyến và báo công không sửa được nữa, và thông tin xe, máy,
        danh mục đổi về sau không làm đổi dữ liệu cũ. Chỉ admin mở khoá được. Máy chủ báo lỗi 409 cho mọi người khác (kể cả trên điện thoại).
      </Typography>

      {status.isError && <Alert severity="error" sx={{ mb: 2 }}>{errorMessage(status.error)}</Alert>}

      {/* Trạng thái */}
      <Paper elevation={0} sx={{ p: 3, borderRadius: 3, boxShadow: "0 4px 20px rgba(0,0,0,0.08)", mb: 3 }}>
        <Box sx={{ display: "flex", alignItems: "center", gap: 1.5, mb: 2, flexWrap: "wrap" }}>
          <Typography variant="h6" fontWeight="bold">
            Trạng thái
          </Typography>
          {st && (
            <Chip
              icon={st.enabled ? <LockIcon /> : <LockOpenIcon />}
              color={st.enabled ? "success" : "default"}
              label={st.enabled ? `ĐANG BẬT · khoá sau ${st.hours} giờ` : "ĐANG TẮT"}
              sx={{ fontWeight: 700 }}
            />
          )}
          {status.isLoading && <CircularProgress size={18} />}
        </Box>
        {st && !st.enabled && (
          <Alert severity="warning" sx={{ mb: 2 }}>
            Khoá đang TẮT: lệnh, báo chuyến, báo công sửa tự do như trước và dữ liệu cũ không được giữ nguyên khi danh mục đổi.
          </Alert>
        )}
        {st && (
          <>
            <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap" }}>
              <Stat label="Lệnh đã hoàn thành" value={st.counts.completed} />
              <Stat label="Đã khoá (quá hạn)" value={st.counts.locked} color="#c62828" />
              <Stat
                label="Chưa có bản chụp thông tin"
                value={st.counts.notFrozen}
                color={st.counts.notFrozen > 0 ? "#ef6c00" : "#2e7d32"}
                hint={st.counts.notFrozen > 0 ? "Lệnh cũ chờ khôi phục (do quản trị chạy)" : "Đã chốt đủ"}
              />
              <Stat label="Đang được mở khoá" value={st.counts.unlocked} color="#ef6c00" />
            </Box>
            <Typography variant="caption" color="textSecondary" sx={{ display: "block", mt: 1 }}>
              Phạm vi khoá: {st.scope.join(" · ")}. Số liệu cập nhật khoảng mỗi phút (lúc {fmtTime(st.counts.at)}).
            </Typography>
          </>
        )}
      </Paper>

      {/* Cấu hình */}
      <Paper elevation={0} sx={{ p: 3, borderRadius: 3, boxShadow: "0 4px 20px rgba(0,0,0,0.08)", mb: 3 }}>
        <Typography variant="h6" fontWeight="bold" sx={{ mb: 2 }}>
          Cấu hình
        </Typography>
        <Box sx={{ display: "flex", gap: 3, alignItems: "flex-start", flexWrap: "wrap" }}>
          <Box>
            <FormControlLabel
              control={
                <Switch
                  checked={Boolean(st?.enabled)}
                  disabled={!st || configMutation.isPending}
                  onChange={(e) => toggleEnabled(e.target.checked)}
                />
              }
              label="Bật khoá dữ liệu"
            />
            <Typography variant="caption" color="textSecondary" sx={{ display: "block", ml: 1 }}>
              {st?.enabledSource === "setting" ? "Do admin đặt ở màn này." : "Đang theo cấu hình máy chủ (chưa đặt ở màn này)."}
            </Typography>
          </Box>
          <Box sx={{ display: "flex", gap: 1.5, alignItems: "flex-start", flexWrap: "wrap" }}>
            <TextField
              size="small"
              type="number"
              label="Thời hạn sửa sau khi hoàn thành (giờ)"
              value={hoursShown}
              onChange={(e) => setHoursInput(e.target.value)}
              error={hoursShown !== "" && !hoursValid}
              helperText={hoursShown !== "" && !hoursValid ? "Số giờ nguyên từ 1 đến 720" : `Mặc định ${st?.defaultHours ?? 48} giờ. Tính từ giờ kết thúc lệnh.`}
              sx={{ width: 300 }}
              inputProps={{ min: 1, max: 720 }}
            />
            <Button
              variant="contained"
              disabled={!hoursValid || configMutation.isPending || hoursNum === st?.hours}
              onClick={() => configMutation.mutate({ hours: hoursNum })}
              sx={{ mt: 0.25 }}
            >
              Lưu số giờ
            </Button>
            <Button
              disabled={configMutation.isPending || (st?.hoursSource === "env" && st?.enabledSource === "env")}
              onClick={async () => {
                const ok = await showConfirmAlert("Bỏ mọi giá trị đặt ở màn này, quay về cấu hình máy chủ / mặc định (48 giờ)?");
                if (ok.isConfirmed) configMutation.mutate({ enabled: null, hours: null });
              }}
              sx={{ mt: 0.25 }}
            >
              Dùng mặc định
            </Button>
          </Box>
        </Box>
      </Paper>

      {/* Mở khoá lệnh */}
      <Paper elevation={0} sx={{ p: 3, borderRadius: 3, boxShadow: "0 4px 20px rgba(0,0,0,0.08)", mb: 3 }}>
        <Typography variant="h6" fontWeight="bold" sx={{ mb: 0.5 }}>
          Mở khoá lệnh
        </Typography>
        <Typography variant="body2" color="textSecondary" sx={{ mb: 2 }}>
          Mở khoá một lệnh trong thời gian nhất định: trong lúc đó ai có quyền cũng sửa được lệnh, thêm/sửa báo chuyến và báo công (kể cả trên điện thoại);
          hết giờ tự khoá lại. Không mở lại được lệnh đã hoàn thành và không đổi được giờ kết thúc.
        </Typography>
        <Box sx={{ display: "flex", gap: 1.5, flexWrap: "wrap", alignItems: "center", mb: 2 }}>
          <TextField size="small" type="date" label="Từ ngày làm việc" InputLabelProps={{ shrink: true }} value={from} onChange={(e) => setFrom(e.target.value)} />
          <TextField size="small" type="date" label="Đến ngày" InputLabelProps={{ shrink: true }} value={to} onChange={(e) => setTo(e.target.value)} />
          <TextField size="small" label="Số thẻ / tên người nhận lệnh" value={q} onChange={(e) => setQ(e.target.value)} sx={{ width: 260 }} />
          <Button
            variant="contained"
            startIcon={<SearchIcon />}
            disabled={!from || !to || dayjs(to).isBefore(dayjs(from))}
            onClick={() => {
              setApplied({ from, to, q: q.trim() });
              setPage(0);
            }}
          >
            Tìm
          </Button>
        </Box>
        <TableContainer sx={{ border: `1px solid ${LINE}`, borderRadius: 2 }}>
          <Table size="small">
            <TableHead>
              <TableRow sx={{ bgcolor: "#f1f5f9" }}>
                <TableCell>Ngày làm việc</TableCell>
                <TableCell>Ca</TableCell>
                <TableCell>Người nhận lệnh</TableCell>
                <TableCell>Công việc</TableCell>
                <TableCell>Hoàn thành lúc</TableCell>
                <TableCell>Tình trạng</TableCell>
                <TableCell align="right">Thao tác</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {orders.isLoading && (
                <TableRow>
                  <TableCell colSpan={7} align="center">
                    <CircularProgress size={20} />
                  </TableCell>
                </TableRow>
              )}
              {!orders.isLoading && (orders.data?.data ?? []).length === 0 && (
                <TableRow>
                  <TableCell colSpan={7} align="center" sx={{ color: "text.secondary" }}>
                    Không có lệnh đã hoàn thành trong khoảng này
                  </TableCell>
                </TableRow>
              )}
              {(orders.data?.data ?? []).map((o: any) => {
                const s = lockState(o);
                const isUnlocked = s.color === "warning";
                return (
                  <TableRow key={o._id} hover>
                    <TableCell>{dayjs(o.workingDate).format("DD/MM/YYYY")}</TableCell>
                    <TableCell>{o.shift?.name || "—"}</TableCell>
                    <TableCell>
                      {o.assignedTo?.fullName || "—"}
                      {o.assignedTo?.salaryCode ? ` (${o.assignedTo.salaryCode})` : ""}
                    </TableCell>
                    <TableCell>{o.job?.name || "—"}</TableCell>
                    <TableCell>{fmtTime(o.endTime)}</TableCell>
                    <TableCell>
                      <Chip size="small" color={s.color} label={s.label} />
                    </TableCell>
                    <TableCell align="right">
                      {isUnlocked ? (
                        <Button size="small" color="error" startIcon={<LockIcon />} disabled={lockMutation.isPending} onClick={() => lockMutation.mutate(o._id)}>
                          Khoá lại
                        </Button>
                      ) : (
                        <Button
                          size="small"
                          startIcon={<LockOpenIcon />}
                          onClick={() => {
                            setTarget(o);
                            setHours(24);
                            setReason("");
                          }}
                        >
                          Mở khoá
                        </Button>
                      )}
                    </TableCell>
                  </TableRow>
                );
              })}
            </TableBody>
          </Table>
          <TablePagination
            component="div"
            count={orders.data?.totalDocs ?? 0}
            page={page}
            onPageChange={(_, p) => setPage(p)}
            rowsPerPage={limit}
            onRowsPerPageChange={(e) => {
              setLimit(parseInt(e.target.value, 10));
              setPage(0);
            }}
            rowsPerPageOptions={[10, 20, 50]}
            labelRowsPerPage="Số dòng"
          />
        </TableContainer>
      </Paper>

      {/* Đang mở khoá */}
      <Paper elevation={0} sx={{ p: 3, borderRadius: 3, boxShadow: "0 4px 20px rgba(0,0,0,0.08)" }}>
        <Typography variant="h6" fontWeight="bold" sx={{ mb: 1.5 }}>
          Lệnh đang được mở khoá
        </Typography>
        {(unlocked.data ?? []).length === 0 ? (
          <Typography color="textSecondary">Hiện không có lệnh nào đang mở khoá.</Typography>
        ) : (
          <TableContainer sx={{ border: `1px solid ${LINE}`, borderRadius: 2 }}>
            <Table size="small">
              <TableHead>
                <TableRow sx={{ bgcolor: "#f1f5f9" }}>
                  <TableCell>Lệnh</TableCell>
                  <TableCell>Mở khoá đến</TableCell>
                  <TableCell>Người mở</TableCell>
                  <TableCell>Lý do</TableCell>
                  <TableCell align="right">Thao tác</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {(unlocked.data ?? []).map((o) => (
                  <TableRow key={o._id}>
                    <TableCell>{orderLabel(o)}</TableCell>
                    <TableCell>{fmtTime(o.unlockedUntil)}</TableCell>
                    <TableCell>{o.unlockedBy?.fullName || o.unlockedBy?.username || "—"}</TableCell>
                    <TableCell>{o.unlockReason || "—"}</TableCell>
                    <TableCell align="right">
                      <Button size="small" color="error" startIcon={<LockIcon />} disabled={lockMutation.isPending} onClick={() => lockMutation.mutate(o._id)}>
                        Khoá lại ngay
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </TableContainer>
        )}
      </Paper>

      {/* Hộp mở khoá */}
      <Dialog open={Boolean(target)} onClose={() => !unlockMutation.isPending && setTarget(null)} maxWidth="xs" fullWidth>
        <DialogTitle>Mở khoá lệnh</DialogTitle>
        <DialogContent>
          {target && (
            <Typography variant="body2" sx={{ mb: 2 }}>
              {orderLabel(target)}
            </Typography>
          )}
          <Grid container spacing={2}>
            <Grid item xs={12}>
              <TextField select fullWidth size="small" label="Mở khoá trong" value={hours} onChange={(e) => setHours(Number(e.target.value))}>
                {UNLOCK_HOURS.map((h) => (
                  <MenuItem key={h} value={h}>
                    {h < 48 ? `${h} giờ` : `${h} giờ (${h / 24} ngày)`}
                  </MenuItem>
                ))}
              </TextField>
            </Grid>
            <Grid item xs={12}>
              <TextField
                fullWidth
                size="small"
                label="Lý do (không bắt buộc)"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                inputProps={{ maxLength: 300 }}
                helperText="Ghi vào nhật ký máy chủ cùng tên admin."
              />
            </Grid>
          </Grid>
          <Divider sx={{ mt: 2, mb: 1 }} />
          <Typography variant="caption" color="textSecondary">
            Hết thời gian trên, lệnh tự khoá lại. Mọi thay đổi trong lúc mở khoá được chụp lại vào bản chốt của lệnh.
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setTarget(null)} disabled={unlockMutation.isPending}>
            Hủy
          </Button>
          <Button variant="contained" onClick={() => unlockMutation.mutate()} disabled={unlockMutation.isPending} startIcon={<LockOpenIcon />}>
            Mở khoá
          </Button>
        </DialogActions>
      </Dialog>
    </Box>
  );
}
