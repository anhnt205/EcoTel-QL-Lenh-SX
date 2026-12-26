import React, { useEffect, useState } from "react";
import {
  Box,
  Card,
  CardContent,
  Typography,
  Grid,
  LinearProgress,
  useTheme,
  alpha,
  Chip,
  Tabs,
  Tab,
} from "@mui/material";
import MemoryIcon from "@mui/icons-material/Memory";
import StorageIcon from "@mui/icons-material/Storage";
import SpeedIcon from "@mui/icons-material/Speed";
import PaletteIcon from "@mui/icons-material/Palette";
import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import LockClockIcon from "@mui/icons-material/LockClock";
import SyncAltIcon from "@mui/icons-material/SyncAlt";
import {
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  ResponsiveContainer,
  CartesianGrid,
} from "recharts";
import { useQuery } from "@tanstack/react-query";
import SystemService from "../../services/SystemService";
import BrandingSettings from "./BrandingSettings";
import AccessControlSettings from "../../components/permissions/AccessControlSettings";
import ThongKeFrame from "../../components/thongke/ThongKeFrame";
import DataLockSettings from "./DataLockSettings";
import { LEGACY_BACKEND, NO_BRANDING, NO_DATALOCK, NO_TAISAN_SYNC, NO_TK_PRODUCTIVITY } from "../../config/features";
import TaiSanSyncSettings from "./TaiSanSyncSettings";
import ThongKeKetNoiSettings from "./ThongKeKetNoiSettings";
import LinkIcon from "@mui/icons-material/Link";
import VpnKeyIcon from "@mui/icons-material/VpnKey";

type CpuPoint = {
  time: string;
  value: number;
};

const toGB = (bytes: number) => (bytes / 1024 / 1024 / 1024).toFixed(2);
const percentUsed = (total: number, free: number) =>
  Math.round(((total - free) / total) * 100);

const CustomTooltip = ({ active, payload, label }: any) => {
  if (active && payload && payload.length) {
    return (
      <Box
        sx={{
          bgcolor: "rgba(255, 255, 255, 0.95)",
          p: 1.5,
          border: "1px solid #eee",
          borderRadius: 2,
          boxShadow: "0 4px 20px rgba(0,0,0,0.1)",
        }}
      >
        <Typography variant="body2" color="textSecondary" sx={{ mb: 0.5 }}>
          {label}
        </Typography>
        <Typography variant="body1" fontWeight="bold" color="primary">
          CPU: {payload[0].value}%
        </Typography>
      </Box>
    );
  }
  return null;
};

// Tab "Giám sát hệ thống": CPU / RAM / ổ cứng theo thời gian thực (nội dung cũ của trang này)
function SystemMonitor() {
  const theme = useTheme();
  const [cpuHistory, setCpuHistory] = useState<CpuPoint[]>([]);

  const { data } = useQuery({
    queryKey: ["systemInfo"],
    queryFn: async () => {
      const data = await SystemService.getAll();
      return data;
    },
    refetchInterval: 5000,
    refetchOnWindowFocus: false,
  });
  useEffect(() => {
    if (!data?.cpu) return;

    const avgCpu = data.cpu.reduce((a, b) => a + b, 0) / data.cpu.length;

    setCpuHistory((prev) => {
      const newData = [
        ...prev,
        {
          time: new Date().toLocaleTimeString("vi-VN", { hour12: false }),
          value: Math.round(avgCpu),
        },
      ];

      // giữ 30 điểm realtime
      return newData.slice(-30);
    });
  }, [data]);

  if (!data)
    return (
      <Box
        p={3}
        display="flex"
        justifyContent="center"
        alignItems="center"
        minHeight="50vh"
      >
        <LinearProgress sx={{ width: "50%" }} />
      </Box>
    );

  const ramUsed = percentUsed(data?.ram?.total, data?.ram?.free);
  const diskUsed = percentUsed(data?.disk?.total, data?.disk?.free);

  const getStatusColor = (percent: number) => {
    if (percent < 60) return theme.palette.success.main;
    if (percent < 85) return theme.palette.warning.main;
    return theme.palette.error.main;
  };

  return (
    <Box p={3} sx={{ bgcolor: "#f4f6f8", minHeight: "100vh" }}>
      <Typography
        variant="h4"
        fontWeight="bold"
        gutterBottom
        sx={{ mb: 4, color: "#1a2027" }}
      >
        Giám sát hệ thống
      </Typography>

      <Grid container spacing={3}>
        {/* CPU */}
        <Grid item xs={12}>
          <Card
            elevation={0}
            sx={{
              borderRadius: 4,
              boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
              overflow: "visible",
            }}
          >
            <CardContent>
              <Box display="flex" alignItems="center" mb={3}>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: "50%",
                    bgcolor: alpha(theme.palette.primary.main, 0.1),
                    color: theme.palette.primary.main,
                    mr: 2,
                  }}
                >
                  <SpeedIcon fontSize="large" />
                </Box>
                <Box>
                  <Typography variant="h6" fontWeight="bold">
                    Hiệu năng CPU
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    Theo dõi tải CPU theo thời gian thực
                  </Typography>
                </Box>
                <Box flexGrow={1} />
                <Chip
                  label={`${cpuHistory[cpuHistory.length - 1]?.value || 0}%`}
                  color="primary"
                  sx={{ fontWeight: "bold", fontSize: 16 }}
                />
              </Box>

              <Box height={350} width="100%">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={cpuHistory}>
                    <defs>
                      <linearGradient id="colorCpu" x1="0" y1="0" x2="0" y2="1">
                        <stop
                          offset="5%"
                          stopColor={theme.palette.primary.main}
                          stopOpacity={0.3}
                        />
                        <stop
                          offset="95%"
                          stopColor={theme.palette.primary.main}
                          stopOpacity={0}
                        />
                      </linearGradient>
                    </defs>
                    <CartesianGrid
                      strokeDasharray="3 3"
                      vertical={false}
                      stroke="#e0e0e0"
                    />
                    <XAxis
                      dataKey="time"
                      tick={{ fontSize: 12, fill: "#666" }}
                      interval="preserveStartEnd"
                      minTickGap={30}
                      tickLine={false}
                      axisLine={false}
                    />
                    <YAxis
                      domain={[0, 100]}
                      tick={{ fontSize: 12, fill: "#666" }}
                      tickLine={false}
                      axisLine={false}
                    />
                    <Tooltip content={<CustomTooltip />} />
                    <Area
                      type="monotone"
                      dataKey="value"
                      stroke={theme.palette.primary.main}
                      strokeWidth={3}
                      fillOpacity={1}
                      fill="url(#colorCpu)"
                      isAnimationActive={false}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* RAM */}
        <Grid item xs={12} md={6}>
          <Card
            elevation={0}
            sx={{
              borderRadius: 4,
              boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
              height: "100%",
            }}
          >
            <CardContent>
              <Box display="flex" alignItems="center" mb={3}>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: "50%",
                    bgcolor: alpha(theme.palette.secondary.main, 0.1),
                    color: theme.palette.secondary.main,
                    mr: 2,
                  }}
                >
                  <MemoryIcon fontSize="large" />
                </Box>
                <Box>
                  <Typography variant="h6" fontWeight="bold">
                    Bộ nhớ RAM
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {toGB(data.ram.total - data.ram.free)} GB /{" "}
                    {toGB(data.ram.total)} GB
                  </Typography>
                </Box>
              </Box>

              <Box width="100%" py={2}>
                <Box display="flex" justifyContent="space-between" mb={1}>
                  <Typography
                    variant="body2"
                    fontWeight="bold"
                    color="textSecondary"
                  >
                    Đã dùng
                  </Typography>
                  <Typography
                    variant="body2"
                    fontWeight="bold"
                    sx={{ color: getStatusColor(ramUsed) }}
                  >
                    {ramUsed}%
                  </Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={ramUsed}
                  sx={{
                    height: 12,
                    borderRadius: 6,
                    bgcolor: alpha(getStatusColor(ramUsed), 0.2),
                    "& .MuiLinearProgress-bar": {
                      bgcolor: getStatusColor(ramUsed),
                      borderRadius: 6,
                    },
                  }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>

        {/* DISK */}
        <Grid item xs={12} md={6}>
          <Card
            elevation={0}
            sx={{
              borderRadius: 4,
              boxShadow: "0 4px 20px rgba(0,0,0,0.08)",
              height: "100%",
            }}
          >
            <CardContent>
              <Box display="flex" alignItems="center" mb={3}>
                <Box
                  sx={{
                    p: 1.5,
                    borderRadius: "50%",
                    bgcolor: alpha(theme.palette.info.main, 0.1),
                    color: theme.palette.info.main,
                    mr: 2,
                  }}
                >
                  <StorageIcon fontSize="large" />
                </Box>
                <Box>
                  <Typography variant="h6" fontWeight="bold">
                    Ổ cứng (Disk)
                  </Typography>
                  <Typography variant="body2" color="textSecondary">
                    {toGB(data.disk.total - data.disk.free)} GB /{" "}
                    {toGB(data.disk.total)} GB
                  </Typography>
                </Box>
              </Box>

              <Box width="100%" py={2}>
                <Box display="flex" justifyContent="space-between" mb={1}>
                  <Typography
                    variant="body2"
                    fontWeight="bold"
                    color="textSecondary"
                  >
                    Đã dùng
                  </Typography>
                  <Typography
                    variant="body2"
                    fontWeight="bold"
                    sx={{ color: getStatusColor(diskUsed) }}
                  >
                    {diskUsed}%
                  </Typography>
                </Box>
                <LinearProgress
                  variant="determinate"
                  value={diskUsed}
                  sx={{
                    height: 12,
                    borderRadius: 6,
                    bgcolor: alpha(getStatusColor(diskUsed), 0.2),
                    "& .MuiLinearProgress-bar": {
                      bgcolor: getStatusColor(diskUsed),
                      borderRadius: 6,
                    },
                  }}
                />
              </Box>
            </CardContent>
          </Card>
        </Grid>
      </Grid>
    </Box>
  );
}

// Trang Hệ thống (chỉ admin): các tab Giám sát hệ thống / Cấu hình giao diện / Khóa dữ liệu / Phân quyền / Cấu hình khoá sổ / Token kết nối / Kết nối Thống kê / Đồng bộ Tài sản.
// Tab không được chọn không được dựng nên chỉ tab giám sát mới tải số liệu CPU mỗi 5 giây.
export default function SystemDashboard() {
  // Tab chọn theo khoá (không theo số thứ tự) vì số tab đổi theo cờ build (backend cũ / mới).
  const [tab, setTab] = useState<string>("monitor");
  const tabSx = { textTransform: "none", fontWeight: 600, minHeight: 48 } as const;
  return (
    <Box sx={{ bgcolor: "#f4f6f8", minHeight: "100vh" }}>
      <Box sx={{ bgcolor: "#fff", borderBottom: "1px solid #e5e9f0", px: 2 }}>
        <Tabs
          value={tab}
          onChange={(_, value: string) => setTab(value)}
          variant="scrollable"
          scrollButtons="auto"
          aria-label="Các tab của trang Hệ thống"
        >
          <Tab value="monitor" icon={<SpeedIcon fontSize="small" />} iconPosition="start" label="Giám sát hệ thống" sx={tabSx} />
          {/* Backend cũ (VITE_LEGACY_BACKEND) chỉ có Giám sát hệ thống; các tab còn lại cần API tương ứng của backend */}
          {!NO_BRANDING && (
            <Tab value="branding" icon={<PaletteIcon fontSize="small" />} iconPosition="start" label="Cấu hình giao diện" sx={tabSx} />
          )}
          {!NO_DATALOCK && (
            <Tab value="datalock" icon={<LockClockIcon fontSize="small" />} iconPosition="start" label="Khóa dữ liệu" sx={tabSx} />
          )}
          {!LEGACY_BACKEND && (
            <Tab value="access" icon={<AdminPanelSettingsIcon fontSize="small" />} iconPosition="start" label="Phân quyền" sx={tabSx} />
          )}
          {!LEGACY_BACKEND && (
            <Tab value="closing" icon={<LockClockIcon fontSize="small" />} iconPosition="start" label="Cấu hình khoá sổ" sx={tabSx} />
          )}
          {!LEGACY_BACKEND && (
            <Tab value="token" icon={<VpnKeyIcon fontSize="small" />} iconPosition="start" label="Token kết nối" sx={tabSx} />
          )}
          {!NO_TK_PRODUCTIVITY && (
            <Tab value="thongke" icon={<LinkIcon fontSize="small" />} iconPosition="start" label="Kết nối Thống kê" sx={tabSx} />
          )}
          {!NO_TAISAN_SYNC && (
            <Tab value="taisan" icon={<SyncAltIcon fontSize="small" />} iconPosition="start" label="Đồng bộ Tài sản" sx={tabSx} />
          )}
        </Tabs>
      </Box>
      {tab === "monitor" && <SystemMonitor />}
      {tab === "branding" && !NO_BRANDING && <BrandingSettings />}
      {tab === "datalock" && !NO_DATALOCK && <DataLockSettings />}
      {tab === "access" && !LEGACY_BACKEND && <AccessControlSettings />}
      {tab === "taisan" && !NO_TAISAN_SYNC && <TaiSanSyncSettings />}
      {tab === "thongke" && !NO_TK_PRODUCTIVITY && (
        <ThongKeKetNoiSettings onMoTokenKetNoi={LEGACY_BACKEND ? undefined : () => setTab("token")} />
      )}
      {/* 2026-12-26 (chủ dự án: "Đưa phần này vào trong cài đặt hệ thống"): Token kết nối — trang của Thống kê (nơi sinh và giữ
          token) nhúng vào đây, không còn mục riêng ở thanh menu */}
      {tab === "token" && !LEGACY_BACKEND && <ThongKeFrame path="/he-thong/token-ket-noi" />}
      {/* 2026-11-30 (chủ dự án: "để ở phần cấu hình trong danh mục hệ thống"): Khoá sổ hằng tháng — trang của Thống kê
          (nơi giữ dữ liệu chuyến và chặn sửa) nhúng vào đây */}
      {tab === "closing" && !LEGACY_BACKEND && <ThongKeFrame path="/danh-muc/khoa-so" />}
    </Box>
  );
}
