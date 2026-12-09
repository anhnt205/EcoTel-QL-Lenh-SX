import { useLayoutEffect, useRef, useState, type CSSProperties } from "react";
import api from "../config/api.config";
import { useAtom } from "jotai";
import { useQuery } from "@tanstack/react-query";
import {
  IconButton,
  Typography,
  Box,
  Avatar,
  Badge,
  Tooltip,
  ButtonBase,
  Menu,
  MenuItem,
  Button,
  Popover,
  Divider,
  useTheme,
  useMediaQuery,
  Drawer,
  List,
  ListItemText,
  ListItem,
  MenuList,
  ListItemIcon,
} from "@mui/material";
import AddShortcutButton from "../components/AddShortcutButton";
import {
  Work,
  People,
  MenuOpen,
  ExpandMore,
  VpnKeyOutlined,
  Person,
  Notifications,
  Logout,
  KeyboardArrowRight,
  Security,
  Construction,
  Route,
  DirectionsCar,
  Terrain,
  LocationOn,
  Business,
  AccessTime,
  Badge as BadgeIcon,
  Category,
  WorkOutline,
  Dashboard,
  Settings,
  OpenInNew,
} from "@mui/icons-material";
import { ChartColumn, ChartNoAxesCombined, ClipboardPaste, MonitorCog, Wrench } from "lucide-react";
import { userAtom } from "../atoms/userAtoms";
import { useLocation, useNavigate } from "react-router-dom";
import ChangePassword from "../components/Modal/ChangePassword";
import Profile from "../components/Modal/Profile";
import { RoleEnum } from "../enums";
import { ThemeProvider, alpha } from "@mui/material/styles";
import { appFontTheme, uiSansTheme, UI_FONT } from "../theme/uiTheme";
import { brandAccent, brandHeaderBg, brandNavy, brandOnColor, useBranding } from "../branding/BrandingProvider";
import { LEGACY_BACKEND, openThietBi, openThongKe, SHOW_THONGKE_LINK, TK_EMBED } from "../config/features";
import { allowModule, showModule } from "../permissions/access";
import { CATALOG_PATHS_MOVED_TO_TK } from "./thongkeMenu";
import ThongKeNav from "./ThongKeNav";
import HeaderBanner from "./HeaderBanner";
import SideNav from "./SideNav";
import { useHeaderCollapsed } from "./headerCollapse";
import { setHeaderBottom } from "./headerMetrics";
import { SHOW_REPORTS_PAGE } from "./reportsPage";

export default function Header() {
  const navigate = useNavigate();
  const [user, setUser] = useAtom(userAtom);
  const [menuAnchorEl, setMenuAnchorEl] = useState<null | HTMLElement>(null);
  const [avatarAnchorEl, setAvatarAnchorEl] = useState<null | HTMLElement>(
    null,
  );
  const theme = useTheme();
  // Logo, tên phần mềm, tên công ty và màu chủ đạo lấy từ Hệ thống > Cấu hình giao diện
  const branding = useBranding();
  const HDR_BLUE = brandAccent(theme.palette.primary.main);
  const HDR_BG = brandHeaderBg(theme.palette.primary.main); // nền thanh trên: đúng màu chủ đạo đã chọn
  const HDR_FG = brandOnColor(HDR_BG); // chữ + biểu tượng trên thanh trên (trắng, hoặc tối nếu nền quá sáng)
  const HDR_NAVY = brandNavy(theme.palette.primary.main); // sắc đậm cho biểu tượng ảnh đại diện
  const isMobile = useMediaQuery(theme.breakpoints.down("lg"));
  // Banner phần mềm (màn rộng): tự thu khi lăn chuột xuống để nhường chỗ cho nội dung, chỉ giữ thanh menu.
  //  - Trang cuộn cả trang: header dính với `top` = -chiều cao banner => banner cuộn trôi đi, thanh menu dính lại.
  //  - Khung nhúng Thống kê (không cuộn cả trang): Thống kê báo "tk:header" => banner co về 0 (xem headerCollapse.ts).
  const headerCollapsed = useHeaderCollapsed();
  // Độ cao banner do admin đặt ở Hệ thống > Cấu hình giao diện (0..100 % so với mặc định; chữ + logo co theo bằng CSS zoom).
  // 0 = ẩn hẳn banner, logo hiện ở thanh menu.
  const bannerScale = branding.bannerScale;
  const bannerHidden = bannerScale === 0;
  const bannerInnerRef = useRef<HTMLDivElement>(null);
  const [bannerH, setBannerH] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = bannerInnerRef.current;
    if (!el) {
      setBannerH(null);
      return;
    }
    const measure = () => setBannerH(el.offsetHeight);
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [isMobile]);
  const bannerVisibleH = bannerH === null ? null : headerCollapsed || bannerHidden ? 0 : bannerH;
  // Đo mép dưới của header đang hiển thị để thanh menu dọc (SideNav) bám theo: đổi khi banner co/giãn (ResizeObserver),
  // khi trang cuộn làm banner trôi đi (scroll) và khi đổi cỡ cửa sổ.
  const headerElRef = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const el = headerElRef.current;
    if (!el) return;
    const measure = () => setHeaderBottom(Math.max(0, Math.round(el.getBoundingClientRect().bottom)));
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    window.addEventListener("scroll", measure, { passive: true });
    window.addEventListener("resize", measure);
    return () => {
      ro.disconnect();
      window.removeEventListener("scroll", measure);
      window.removeEventListener("resize", measure);
    };
  }, []);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [openProfile, setOpenProfile] = useState(false);
  const [openChangePassword, setOpenChangePassword] = useState(false);

  const [submenuAnchorEl, setSubmenuAnchorEl] = useState<null | HTMLElement>(
    null,
  );
  const [submenuItems, setSubmenuItems] = useState<any[]>([]);

  const location = useLocation();

  const { data: notificationCount = 0 } = useQuery({
    queryKey: ["notificationCount"],
    queryFn: () =>
      api.get("/notifications/unread/count").then((res) => res.data.data),
  });

  const { data: url } = useQuery({
    queryKey: ["url", user?.avatar],
    queryFn: () =>
      api.get(`/uploads/get?key=${user?.avatar}`).then((res) => res.data.data),
    enabled: !!user?.avatar,
  });

  const handleLogout = () => {
    localStorage.removeItem("token");
    // phiên Thống kê nhúng (nếu có) cũng phải bỏ, tránh người sau dùng nhầm token cũ
    try { sessionStorage.removeItem("token_portal"); } catch { /* bỏ qua */ }
    setUser(null);
    navigate("/login");
  };
  const menuItems = [
    allowModule(user, "safety-measures", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Biện pháp an toàn",
      icon: <Security fontSize="small" />,
      path: "/safetyMeasures",
    },
    allowModule(user, "device-vehicles", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && {
      text: "Thiết bị",
      icon: <Construction fontSize="small" />,
      path: "#",
      submenu: [
        { text: "Phân loại thiết bị", path: "/deviceTypes" },
        { text: "Chủng loại thiết bị", path: "/deviceModels" },
        { text: "Thông tin xe", path: "/vehicles" },
        { text: "Thông tin máy", path: "/machines" },
      ],
    },
    allowModule(user, "travel-logs", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Cung độ",
      icon: <Route fontSize="small" />,
      path: "/travelLog",
    },
    allowModule(user, "models", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && {
      text: "Mô hình xe",
      icon: <DirectionsCar fontSize="small" />,
      path: "/models",
    },
    allowModule(user, "materials", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Vật liệu",
      icon: <Terrain fontSize="small" />,
      path: "/materials",
    },
    allowModule(user, "locations", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Điểm đổ tải",
      icon: <LocationOn fontSize="small" />,
      path: "/locations",
    },
    allowModule(user, "users", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && {
      text: "Cán bộ nhân viên",
      icon: <People fontSize="small" />,
      path: "/users",
    },
    allowModule(user, "jobs", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Công việc",
      icon: <Work fontSize="small" />,
      path: "/jobs",
    },
    allowModule(user, "positions", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Chức danh",
      icon: <BadgeIcon fontSize="small" />,
      path: "/positions",
    },
    !LEGACY_BACKEND && allowModule(user, "official-positions", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Chức vụ",
      icon: <BadgeIcon fontSize="small" />,
      path: "/official-positions",
    },
    allowModule(user, "departments", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && {
      text: "Đơn vị",
      icon: <Business fontSize="small" />,
      path: "/departments",
    },
    allowModule(user, "tk-shifts", [RoleEnum.ADMIN, RoleEnum.MANAGER]) && {
      text: "Ca làm việc",
      icon: <AccessTime fontSize="small" />,
      path: "/shifts",
    },
  ]
    .filter(Boolean)
    // Khi Thống kê là gốc danh mục (REACT_APP_TK_EMBED): ẩn các mục danh mục đã
    // chuyển sang Thống kê — đơn vị, chức danh, ca (cả mục "Phân loại/Chủng loại
    // thiết bị" trong submenu Thiết bị). Màn vận hành xe/máy vẫn giữ.
    .map((it: any) =>
      TK_EMBED && it?.submenu
        ? {
            ...it,
            submenu: it.submenu.filter(
              (s: any) => !CATALOG_PATHS_MOVED_TO_TK.includes(s.path),
            ),
          }
        : it,
    )
    .filter(
      (it: any) => !(TK_EMBED && CATALOG_PATHS_MOVED_TO_TK.includes(it?.path)),
    );


  // ---- Lớp trình bày theo ảnh mẫu: thanh trên xanh đậm + hàng tab trắng ----
  const isActive = (path: string) => location.pathname === path;
  const catalogActive = menuItems.some(
    (it: any) =>
      it &&
      (it.path === location.pathname ||
        it.submenu?.some((s: any) => s.path === location.pathname)),
  );
  const displayName = user?.fullName || user?.username || "";
  const navBtnSx = (active: boolean) => ({
    height: 54,
    px: TK_EMBED ? 1.25 : 2,
    gap: 0.5,
    borderRadius: 0,
    textTransform: "none",
    fontSize: TK_EMBED ? 14 : 15,
    fontWeight: 600,
    whiteSpace: "nowrap",
    color: active ? HDR_BLUE : "#334155",
    bgcolor: active ? alpha(HDR_BLUE, 0.1) : "transparent",
    borderBottom: `3px solid ${active ? HDR_BLUE : "transparent"}`,
    "&:hover": { bgcolor: active ? alpha(HDR_BLUE, 0.1) : "#f6f8fb" },
    "& .MuiButton-startIcon": { mr: 0.75, color: HDR_BLUE },
  });


  return (
    <ThemeProvider theme={uiSansTheme}>
      <Box
        ref={headerElRef}
        sx={{
          position: "sticky",
          top: bannerVisibleH === null ? 0 : -bannerVisibleH,
          zIndex: (t) => t.zIndex.appBar,
          fontFamily: UI_FONT,
        }}
      >
        {/* Màn rộng: banner theo ảnh mẫu (logo, tên công ty, tên hệ thống, ảnh toà nhà). */}
        {!isMobile && (
          <Box
            sx={{
              overflow: "hidden",
              height: bannerVisibleH === null ? "auto" : bannerVisibleH,
              transition: "height .25s ease",
            }}
          >
            <div ref={bannerInnerRef}>
              {/* zoom co cả chữ lẫn logo theo độ cao banner; nội dung vẫn dàn kín bề ngang (zoom đổi cả bề ngang bố cục) */}
              <div style={bannerScale < 100 ? ({ zoom: Math.max(bannerScale, 1) / 100 } as CSSProperties) : undefined}>
              <HeaderBanner
                logoUrl={branding.logoUrl}
                hasCustomLogo={branding.hasCustomLogo}
                bannerImageUrl={branding.bannerUrl}
                title={branding.loginTitle}
                companyName={branding.companyName}
                baseColor={HDR_BG}
                hasCustomColor={branding.hasCustomColor}
                textColor={HDR_FG}
                compact={TK_EMBED}
                rightSlot={
                  TK_EMBED ? (
                    <>
                      <Tooltip
                        title={`Thông báo${notificationCount ? ` (${notificationCount} chưa đọc)` : ""}`}
                      >
                        <IconButton color="inherit" onClick={() => navigate("/notifications")}>
                          <Badge variant="dot" color="error" invisible={!notificationCount} overlap="circular">
                            <Notifications />
                          </Badge>
                        </IconButton>
                      </Tooltip>
                      <AddShortcutButton />
                      <ButtonBase
                        onClick={(e) => setAvatarAnchorEl(e.currentTarget)}
                        sx={{
                          gap: 1,
                          px: 1,
                          py: 0.5,
                          borderRadius: "999px",
                          color: HDR_FG,
                          "&:hover": { bgcolor: alpha(HDR_FG, 0.12) },
                        }}
                      >
                        <Avatar
                          src={url}
                          sx={{ width: 34, height: 34, bgcolor: "#fff", color: "#0a4db6" }}
                        />
                        <Typography sx={{ fontSize: 13, fontWeight: 700, fontFamily: "Arial, Helvetica, sans-serif" }}>{displayName}</Typography>
                        <ExpandMore fontSize="small" />
                      </ButtonBase>
                    </>
                  ) : undefined
                }
              />
              </div>
            </div>
          </Box>
        )}

        {/* Thanh trên GỌN (60px): logo + tên hệ thống + chuông + tài khoản. Màn hẹp thêm nút mở ngăn kéo; màn rộng nhúng Thống kê thì menu nằm ở thanh dọc bên trái (không banner lớn, không menu ngang) để nhường chỗ cho nội dung */}
        {isMobile && (
        <Box
          sx={{
            bgcolor: HDR_BG,
            color: HDR_FG,
            display: "flex",
            alignItems: "center",
            gap: { xs: 1, lg: 2 },
            px: { xs: 1.5, lg: 3 },
            minHeight: { xs: 56, lg: 60 },
          }}
        >
          {isMobile && (
            <>
              <IconButton color="inherit" onClick={() => setDrawerOpen(true)}>
                <MenuOpen sx={{ fontSize: 30 }} />
              </IconButton>
              <Drawer
                anchor="left"
                open={drawerOpen}
                onClose={() => setDrawerOpen(false)}
              >
                <List sx={{ width: 280 }}>
                  {showModule(user, "dashboard") && (
                  <ListItem
                    button
                    onClick={() => {
                      navigate("/");
                      setDrawerOpen(false);
                    }}
                  >
                    <ListItemIcon sx={{ color: "primary.main" }}>
                      <Dashboard />
                    </ListItemIcon>
                    <ListItemText primary="Tổng quan" />
                  </ListItem>
                  )}
                  {showModule(user, "orders") && (
                  <ListItem
                    button
                    onClick={() => {
                      navigate("/orders");
                      setDrawerOpen(false);
                    }}
                  >
                    <ListItemIcon sx={{ color: "primary.main" }}>
                      <ClipboardPaste />
                    </ListItemIcon>
                    <ListItemText primary="Lệnh sản xuất" />
                  </ListItem>
                  )}
                  {allowModule(user, "my-tasks", [RoleEnum.MANAGER]) && (
                    <ListItem
                      button
                      onClick={() => {
                        navigate("/orderByUsers");
                        setDrawerOpen(false);
                      }}
                    >
                      <ListItemIcon sx={{ color: "primary.main" }}>
                        <WorkOutline />
                      </ListItemIcon>
                      <ListItemText primary="Công việc của tôi" />
                    </ListItem>
                  )}
                  {!TK_EMBED && menuItems.map((item: any) => {
                    if (!item) return null;
                    if (item.submenu) {
                      return (
                        <ListItem
                          key={item.text}
                          secondaryAction={<KeyboardArrowRight />}
                          button
                          onClick={(e) => {
                            setSubmenuAnchorEl(e.currentTarget);
                            setSubmenuItems(item.submenu!);
                          }}
                        >
                          <ListItemIcon sx={{ color: "primary.main" }}>
                            {item.icon}
                          </ListItemIcon>
                          <ListItemText primary={item.text} />
                        </ListItem>
                      );
                    }
                    return (
                      <ListItem
                        key={item.text}
                        button
                        onClick={() => {
                          navigate(item.path!);
                          setDrawerOpen(false);
                        }}
                      >
                        <ListItemIcon sx={{ color: "primary.main" }}>
                          {item.icon}
                        </ListItemIcon>
                        <ListItemText primary={item.text} />
                      </ListItem>
                    );
                  })}
                  {TK_EMBED && (
                    <ThongKeNav
                      user={user}
                      variant="drawer"
                      onNavigate={() => setDrawerOpen(false)}
                    />
                  )}
                  {SHOW_REPORTS_PAGE && allowModule(user, "reports", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && (
                    <ListItem
                      button
                      onClick={() => {
                        navigate("/reports");
                        setDrawerOpen(false);
                      }}
                    >
                      <ListItemIcon sx={{ color: "primary.main" }}>
                        <ChartNoAxesCombined color="currentColor" />
                      </ListItemIcon>
                      <ListItemText primary="Báo cáo" />
                    </ListItem>
                  )}
                  {/* Thống kê sản lượng: mở phần mềm Thống kê ở tab mới */}
                  {SHOW_THONGKE_LINK && (
                  <ListItem
                    button
                    onClick={() => {
                      openThongKe(user);
                      setDrawerOpen(false);
                    }}
                  >
                    <ListItemIcon sx={{ color: "primary.main" }}>
                      <ChartColumn color="currentColor" />
                    </ListItemIcon>
                    <ListItemText primary="Thống kê sản lượng" />
                    <OpenInNew fontSize="small" sx={{ color: "text.secondary" }} />
                  </ListItem>
                  )}
                  {/* Quản lý thiết bị: mở phần mềm Quản lý thiết bị ở tab mới */}
                  <ListItem
                    button
                    onClick={() => {
                      openThietBi(user);
                      setDrawerOpen(false);
                    }}
                  >
                    <ListItemIcon sx={{ color: "primary.main" }}>
                      <Wrench color="currentColor" />
                    </ListItemIcon>
                    <ListItemText primary="Quản lý thiết bị" />
                    <OpenInNew fontSize="small" sx={{ color: "text.secondary" }} />
                  </ListItem>
                  {user?.role === RoleEnum.ADMIN && (
                    <ListItem
                      button
                      onClick={() => {
                        navigate("/system");
                        setDrawerOpen(false);
                      }}
                    >
                      <ListItemIcon sx={{ color: "primary.main" }}>
                        <MonitorCog color="currentColor" />
                      </ListItemIcon>
                      <ListItemText primary="Hệ thống" />
                    </ListItem>
                  )}
                </List>
              </Drawer>
            </>
          )}
          <img
            src={branding.logoUrl}
            alt="logo"
            style={{
              width: 40,
              height: 40,
              objectFit: "contain",
              // logo mặc định là huy hiệu tròn; logo tuỳ chỉnh có thể chữ nhật nên không cắt tròn
              borderRadius: branding.hasCustomLogo ? 6 : "50%",
            }}
          />
          {!isMobile && (
            <Box
              sx={{ width: "1px", height: 30, bgcolor: alpha(HDR_FG, 0.28) }}
            />
          )}
          <Box
            sx={{ minWidth: 0 }}
            title="Điện thoại: 024.35180141 · Fax: 024.38510724"
          >
            <Typography
              noWrap
              sx={{
                fontSize: { xs: 13, lg: 17 },
                fontWeight: 800,
                letterSpacing: 0.3,
                lineHeight: 1.25,
              }}
            >
              {branding.headerTitle}
            </Typography>
            <Typography
              noWrap
              sx={{
                fontSize: { xs: 11, lg: 12.5 },
                color: alpha(HDR_FG, 0.82),
                lineHeight: 1.3,
              }}
            >
              {branding.companyName}
            </Typography>
          </Box>
          <Box sx={{ flex: 1 }} />

          {/* Thông báo + tài khoản (giữ nguyên chức năng cũ) */}
          <Tooltip
            title={`Thông báo${notificationCount ? ` (${notificationCount} chưa đọc)` : ""}`}
          >
            <IconButton color="inherit" onClick={() => navigate("/notifications")}>
              <Badge
                variant="dot"
                color="error"
                invisible={!notificationCount}
                overlap="circular"
              >
                <Notifications />
              </Badge>
            </IconButton>
          </Tooltip>
          <AddShortcutButton />
          <Box
            sx={{ width: "1px", height: 30, bgcolor: alpha(HDR_FG, 0.28) }}
          />
          <Tooltip title="Tài khoản">
            <ButtonBase
              onClick={(e) => setAvatarAnchorEl(e.currentTarget)}
              sx={{
                gap: 1,
                px: 1,
                py: 0.5,
                borderRadius: "10px",
                color: HDR_FG,
                "&:hover": { bgcolor: alpha(HDR_FG, 0.1) },
              }}
            >
              <Avatar
                src={url}
                sx={{ width: 34, height: 34, bgcolor: "#e2e8f0", color: HDR_NAVY }}
              />
              {!isMobile && (
                <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
                  {displayName}
                </Typography>
              )}
              <ExpandMore fontSize="small" />
            </ButtonBase>
          </Tooltip>
        </Box>
        )}

        {/* Hàng tab điều hướng (màn rộng); màn hẹp dùng ngăn kéo ở trên */}
        {!isMobile && !TK_EMBED && (
          <Box
            sx={{
              bgcolor: "#fff",
              borderBottom: "1px solid #e5e9f0",
              boxShadow: "0 1px 2px rgba(15,23,42,.05)",
              px: 3,
              display: "flex",
              alignItems: "center",
              gap: 1,
            }}
          >
            {/* Các mục menu: tự xuống dòng khi nhiều; chuông + tài khoản luôn ở góc phải hàng đầu */}
            {/* Nhúng Thống kê: hàng nút menu ngang hiện khi CHƯA kéo; khi đã kéo (banner thu) thì ẩn, chỉ còn thanh dọc (SideNav) + chuông/tài khoản */}
            <Box sx={{ display: "flex", alignItems: "stretch", gap: 0.5, flexWrap: "nowrap", flex: 1, minWidth: 0 }}>
            {/* Banner đã thu: logo hiện ở đầu thanh menu (bấm về Tổng quan) */}
            {bannerHidden && (
              <Tooltip title={branding.headerTitle}>
                <Box
                  component="img"
                  src={branding.logoUrl}
                  alt="logo"
                  onClick={() => navigate("/")}
                  sx={{
                    height: 40,
                    width: 40,
                    objectFit: "cover",
                    alignSelf: "center",
                    flexShrink: 0,
                    mr: 1,
                    cursor: "pointer",
                    borderRadius: branding.hasCustomLogo ? "8px" : "50%",
                  }}
                />
              </Tooltip>
            )}
            {showModule(user, "dashboard") && (
            <Button
              color="inherit"
              startIcon={<Dashboard />}
              sx={navBtnSx(isActive("/"))}
              onClick={() => navigate("/")}
            >
              Tổng quan
            </Button>
            )}
            {showModule(user, "orders") && (
            <Button
              color="inherit"
              startIcon={<ClipboardPaste size={20} style={{ color: "inherit" }} />}
              sx={navBtnSx(isActive("/orders"))}
              onClick={() => navigate("/orders")}
            >
              Lệnh sản xuất
            </Button>
            )}
            {allowModule(user, "my-tasks", [RoleEnum.MANAGER]) && (
              <Button
                color="inherit"
                startIcon={<WorkOutline />}
                sx={navBtnSx(isActive("/orderByUsers"))}
                onClick={() => navigate("/orderByUsers")}
              >
                Công việc của tôi
              </Button>
            )}
            {!TK_EMBED && menuItems.length > 0 && (
              <>
                <Button
                  color="inherit"
                  sx={navBtnSx(catalogActive)}
                  onClick={(e) => setMenuAnchorEl(e.currentTarget)}
                  startIcon={<Category />}
                  endIcon={<ExpandMore />}
                >
                  Danh mục
                </Button>
                <Menu
                  anchorEl={menuAnchorEl}
                  open={Boolean(menuAnchorEl)}
                  onClose={() => setMenuAnchorEl(null)}
                >
                    {menuItems.map((item: any) => {
                      if (!item) return null;
                      if (item.submenu) {
                        return (
                          <MenuItem
                            key={item.text}
                            onClick={(e) => {
                              setSubmenuAnchorEl(e.currentTarget);
                              setSubmenuItems(item.submenu!);
                            }}
                            sx={{
                              display: "flex",
                              justifyContent: "space-between",
                              minWidth: 200,
                            }}
                          >
                            <Box display="flex" alignItems="center" gap={1.5}>
                              <Box display="flex" color="primary.main">
                                {item.icon}
                              </Box>
                              {item.text}
                            </Box>
                            <KeyboardArrowRight fontSize="small" />
                          </MenuItem>
                        );
                      }
                      return (
                        <MenuItem
                          key={item!.text}
                          sx={{
                            borderLeft:
                              location.pathname === item.path
                                ? `4px solid ${HDR_BLUE}`
                                : "4px solid transparent",
                            display: "flex",
                            gap: 1.5,
                            minWidth: 200,
                          }}
                          onClick={() => {
                            navigate(item!.path!);
                            setMenuAnchorEl(null);
                          }}
                        >
                          <Box display="flex" color="primary.main">
                            {item.icon}
                          </Box>
                          {item!.text}
                        </MenuItem>
                      );
                    })}
                </Menu>
              </>
            )}
            {TK_EMBED && (
              <ThongKeNav user={user} variant="bar" navBtnSx={navBtnSx} />
            )}
            {SHOW_REPORTS_PAGE && allowModule(user, "reports", [RoleEnum.ADMIN, RoleEnum.MANAGER, RoleEnum.DISPATCHER]) && (
              <Button
                color="inherit"
                startIcon={<ChartNoAxesCombined size={20} style={{ color: "inherit" }} />}
                sx={navBtnSx(isActive("/reports"))}
                onClick={() => navigate("/reports")}
              >
                Báo cáo
              </Button>
            )}
            {/* Thống kê sản lượng: mở phần mềm Thống kê ở tab mới */}
            {SHOW_THONGKE_LINK && (
            <Button
              color="inherit"
              startIcon={<ChartColumn size={20} style={{ color: "inherit" }} />}
              endIcon={<OpenInNew sx={{ fontSize: "14px !important", opacity: 0.7 }} />}
              sx={navBtnSx(false)}
              onClick={() => openThongKe(user)}
            >
              Thống kê sản lượng
            </Button>
            )}
            {/* Quản lý thiết bị: mở phần mềm Quản lý thiết bị ở tab mới */}
            <Button
              color="inherit"
              startIcon={<Wrench size={20} style={{ color: "inherit" }} />}
              endIcon={<OpenInNew sx={{ fontSize: "14px !important", opacity: 0.7 }} />}
              sx={navBtnSx(false)}
              onClick={() => openThietBi(user)}
            >
              Quản lý thiết bị
            </Button>
            </Box>

            {/* Thông báo + tài khoản nằm bên phải hàng menu (theo ảnh mẫu) */}
            <Box sx={{ display: "flex", alignItems: "center", gap: 1, pl: 1, ml: "auto", alignSelf: "flex-start", height: 54, flexShrink: 0 }}>
              {user?.role === RoleEnum.ADMIN && (
                <Tooltip title="Hệ thống">
                  <IconButton
                    onClick={() => navigate("/system")}
                    aria-label="Hệ thống"
                    sx={{
                      color: HDR_BLUE,
                      bgcolor: isActive("/system") ? alpha(HDR_BLUE, 0.12) : "transparent",
                    }}
                  >
                    <Settings />
                  </IconButton>
                </Tooltip>
              )}
              <Tooltip
                title={`Thông báo${notificationCount ? ` (${notificationCount} chưa đọc)` : ""}`}
              >
                <IconButton onClick={() => navigate("/notifications")} sx={{ color: HDR_BLUE }}>
                  <Badge
                    variant="dot"
                    color="error"
                    invisible={!notificationCount}
                    overlap="circular"
                  >
                    <Notifications />
                  </Badge>
                </IconButton>
              </Tooltip>
              <AddShortcutButton color={HDR_BLUE} />
              <Box sx={{ width: "1px", height: 34, bgcolor: "#dbe2ec" }} />
              <Tooltip title="Tài khoản">
                <ButtonBase
                  onClick={(e) => setAvatarAnchorEl(e.currentTarget)}
                  sx={{
                    gap: 1,
                    px: 1,
                    py: 0.5,
                    borderRadius: "10px",
                    color: "#1e293b",
                    "&:hover": { bgcolor: "#f6f8fb" },
                  }}
                >
                  <Avatar
                    src={url || branding.logoUrl}
                    sx={{ width: 38, height: 38, bgcolor: "#e2e8f0", color: HDR_NAVY }}
                  />
                  <Typography sx={{ fontSize: 14, fontWeight: 700 }}>
                    {displayName}
                  </Typography>
                  <ExpandMore fontSize="small" />
                </ButtonBase>
              </Tooltip>
            </Box>
          </Box>
        )}

        {/* Màn rộng + nhúng Thống kê: thanh menu DỌC bên trái LUÔN hiện (không còn menu ngang), đứng cố định ngay dưới thanh trên; MainLayout chừa lề trái cho nội dung */}
        {!isMobile && TK_EMBED && (
          <SideNav
            user={user}
            displayName={displayName}
            avatarSrc={url || branding.logoUrl}
            notificationCount={notificationCount}
            onBell={() => navigate("/notifications")}
            onAccount={(el) => setAvatarAnchorEl(el)}
            showAccount={headerCollapsed}
          />
        )}

            <Popover
              open={Boolean(avatarAnchorEl)}
              anchorEl={avatarAnchorEl}
              onClose={() => setAvatarAnchorEl(null)}
              // tài khoản nằm ở banner (xuống dưới, căn phải); khi banner thu thì nằm ở CHÂN thanh dọc (bung lên trên)
              anchorOrigin={!isMobile && TK_EMBED && headerCollapsed ? { vertical: "top", horizontal: "right" } : { vertical: "bottom", horizontal: "right" }}
              transformOrigin={!isMobile && TK_EMBED && headerCollapsed ? { vertical: "bottom", horizontal: "left" } : { vertical: "top", horizontal: "right" }}
            >
              <Box padding={2} display="flex" flexDirection="column" gap={1}>
                <Typography variant="h6" align="center">
                  {user?.fullName}
                </Typography>
                <Divider />
                <MenuItem
                  onClick={() => {
                    setOpenProfile(true);
                    setAvatarAnchorEl(null);
                  }}
                >
                  <Person
                    sx={{ marginRight: 1 }}
                    color="primary"
                    fontSize="small"
                  />
                  Thông tin cá nhân
                </MenuItem>
                <MenuItem
                  onClick={() => {
                    setOpenChangePassword(true);
                    setAvatarAnchorEl(null);
                  }}
                >
                  <VpnKeyOutlined
                    sx={{ marginRight: 1 }}
                    color="primary"
                    fontSize="small"
                  />
                  Đổi mật khẩu
                </MenuItem>
                <MenuItem onClick={handleLogout}>
                  <Logout
                    sx={{ marginRight: 1 }}
                    color="primary"
                    fontSize="small"
                  />
                  Đăng xuất
                </MenuItem>
              </Box>
            </Popover>
            <Popover
              open={Boolean(submenuAnchorEl)}
              anchorEl={submenuAnchorEl}
              onClose={() => setSubmenuAnchorEl(null)}
              anchorOrigin={{ vertical: "bottom", horizontal: "right" }}
              transformOrigin={{ vertical: "center", horizontal: "left" }}
            >
              <MenuList>
                {submenuItems.map((sub) => (
                  <MenuItem
                    key={sub.text}
                    onClick={() => {
                      navigate(sub?.path);
                      setSubmenuAnchorEl(null);
                      setDrawerOpen(false);
                      setMenuAnchorEl(null);
                    }}
                  >
                    {sub.text}
                  </MenuItem>
                ))}
              </MenuList>
            </Popover>

        {/* Đổi mật khẩu / thông tin cá nhân giữ nguyên theme gốc */}
        <ThemeProvider theme={appFontTheme}>
          <ChangePassword
            open={openChangePassword}
            setOpen={setOpenChangePassword}
          />
          <Profile open={openProfile} setOpen={setOpenProfile} />
        </ThemeProvider>
      </Box>
    </ThemeProvider>
  );
}
