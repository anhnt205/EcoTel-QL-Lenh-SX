import React, { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Box, IconButton, Tab, Tabs, useMediaQuery } from '@mui/material';
import { DarkModeOutlined, LightModeOutlined } from '@mui/icons-material';
import { ThemeProvider } from '@mui/material/styles';
import api from '../../config/api.config';
import uiTheme from '../../theme/uiTheme';
import OverviewMap from './OverviewMap';
import OverviewPanels from './OverviewPanels';
import ExcavatorBoard from './ExcavatorBoard';
import { OverviewThemeProvider } from './overviewTheme';
import { activeDepartments, devicesOfActiveUnits } from './activeUnits';
import { DeviceTypeEnum } from '../../enums';
import { NO_BOARD_SHEET } from '../../config/features';
import { useHeaderCollapsed } from '../../layout/headerCollapse';
import { useBranding } from '../../branding/BrandingProvider';

const MIN_PAGE_HEIGHT = 560;
const TAB_KEY = 'dpmm.overview.tab';
type OverviewTab = 'globe' | 'board';

const readTab = (): OverviewTab => {
    if (NO_BOARD_SHEET) return 'globe'; // backend cũ chưa có API Bảng điều hành
    try {
        return localStorage.getItem(TAB_KEY) === 'board' ? 'board' : 'globe';
    } catch {
        return 'globe';
    }
};

const DashBoard: React.FC = () => {
    // Hai tab của Tổng quan: "Dashboard" (bản đồ phân bố + 5 bảng, cái đang có; mã tab nội bộ vẫn là 'globe') và "Bảng điều hành" (máy xúc – xe – sản lượng theo lệnh).
    const [tab, setTab] = useState<OverviewTab>(readTab);
    const [headerSlot, setHeaderSlot] = useState<HTMLElement | null>(null);
    const changeTab = (t: OverviewTab) => {
        setTab(t);
        try {
            localStorage.setItem(TAB_KEY, t);
        } catch {
            /* bộ nhớ trình duyệt bị chặn: vẫn đổi được trong phiên này */
        }
    };

    const { data: allDepartments = [] } = useQuery({
        queryKey: ['departments'],
        queryFn: () => api.get('/departments').then(res => res.data.data),
    });
    // Đơn vị đã ngừng hoạt động (Danh mục → Đơn vị → Trạng thái) không tính lên Tổng quan
    const departments = useMemo(() => activeDepartments(allDepartments), [allDepartments]);

    const { data: userCount = 0 } = useQuery({
        queryKey: ['userCount'],
        queryFn: () => api.get('/users/count').then(res => res.data.data),
    });

    const { data: allDevices = [] } = useQuery({
        queryKey: ['devices'],
        queryFn: () => api.get('/devices').then(res => res.data.data),
    });
    const devices = useMemo(() => devicesOfActiveUnits(allDevices), [allDevices]);

    const oldestDepartments = useMemo(() => {
        const map = new Map<string, any>();

        devices.forEach((d: any) => {
            if (d.department?._id && !map.has(d.department?._id)) {
                map.set(d.department?._id, d?.department);
            }
        });

        return Array.from(map.values())
            .sort(
                (a: any, b: any) =>
                    new Date(a?.createdAt).getTime() - new Date(b?.createdAt).getTime()
            )
            .slice(0, 15);
    }, [devices]);

    const oldestDepartmentIds = useMemo(
        () => new Set(oldestDepartments.map((d: any) => d._id)),
        [oldestDepartments]
    );

    const filteredDevices = useMemo(
        () => devices.filter((d: any) => oldestDepartmentIds.has(d.department?._id)),
        [devices, oldestDepartmentIds]
    );

    const machineDevices = useMemo(
        () => filteredDevices.filter((d: any) => d.category?.group === DeviceTypeEnum.MACHINE),
        [filteredDevices]
    );
    const vehicleDevices = useMemo(
        () => filteredDevices.filter((d: any) => d.category?.group === DeviceTypeEnum.VEHICLE),
        [filteredDevices]
    );

    // Màn rộng: cả trang vừa khít khung nhìn (không cuộn) — chiều cao = phần còn lại dưới thanh tiêu đề.
    const fitPage = useMediaQuery('(min-width:1200px)');
    const rootRef = useRef<HTMLDivElement>(null);
    const [pageHeight, setPageHeight] = useState<number | undefined>(undefined);

    useLayoutEffect(() => {
        if (!fitPage) {
            setPageHeight(undefined);
            return;
        }
        const measure = () => {
            const el = rootRef.current;
            if (!el) return;
            const top = el.getBoundingClientRect().top + window.scrollY;
            // 4px = phần đệm còn lại của MainLayout sau khi trang bù lề âm.
            setPageHeight(Math.max(MIN_PAGE_HEIGHT, window.innerHeight - top - 4));
        };
        measure();
        window.addEventListener('resize', measure);
        return () => window.removeEventListener('resize', measure);
    }, [fitPage]);

    // Thanh tiêu đề (banner) có thể đổi chiều cao khi ảnh/phông tải xong → đo lại sau khi tải trang.
    useEffect(() => {
        if (!fitPage) return;
        const t = setTimeout(() => window.dispatchEvent(new Event('resize')), 600);
        return () => clearTimeout(t);
    }, [fitPage]);

    // Đổi độ cao banner ở Cấu hình giao diện (và banner tự co khi cuộn) làm header đổi chiều cao theo hiệu ứng ~250ms → đo lại để trang giãn
    // đầy phần trống (không để trắng phía dưới) hoặc co lại vừa khung nhìn.
    const bannerScale = useBranding().bannerScale;
    const headerCollapsed = useHeaderCollapsed();
    useEffect(() => {
        if (!fitPage) return;
        const ids = [0, 120, 300, 600].map((ms) => setTimeout(() => window.dispatchEvent(new Event('resize')), ms));
        return () => ids.forEach(clearTimeout);
    }, [fitPage, bannerScale, headerCollapsed]);

    return (
        <ThemeProvider theme={uiTheme}>
            <OverviewThemeProvider>
                {({ p, toggle }) => (
                    /* Bù lại padding 24px của MainLayout để trang tận dụng được bề ngang/dọc */
                    <Box
                        ref={rootRef}
                        sx={{
                            bgcolor: p.pageBg,
                            transition: 'background-color .25s',
                            m: -2.5,
                            p: 1.25,
                            display: 'flex',
                            flexDirection: 'column',
                            gap: 1,
                            boxSizing: 'border-box',
                            height: pageHeight,
                            overflow: pageHeight ? 'hidden' : 'visible',
                        }}
                    >
                        {/* Thanh chọn tab (+ nút sáng/tối khi đang ở Bảng điều hành; ở tab Quả cầu nút này nằm trong khung đồng hồ) */}
                        <Box sx={{ flex: 'none', display: 'flex', alignItems: 'center', gap: 1 }}>
                            {!NO_BOARD_SHEET && (
                            <Tabs
                                value={tab}
                                onChange={(_, v: OverviewTab) => changeTab(v)}
                                aria-label="Chế độ xem Tổng quan"
                                sx={{
                                    minHeight: 34,
                                    '& .MuiTabs-indicator': { bgcolor: p.accent },
                                    '& .MuiTab-root': { minHeight: 34, py: 0.25, textTransform: 'none', fontFamily: 'Arial, Helvetica, sans-serif', fontWeight: 700, fontSize: 13, color: p.muted },
                                    '& .Mui-selected': { color: `${p.accent} !important` },
                                }}
                            >
                                <Tab value="globe" label="Dashboard" />
                                <Tab value="board" label="Bảng điều hành" />
                            </Tabs>
                            )}
                            <Box sx={{ flex: 1 }} />
                            {/* Chỗ để OverviewMap đặt đồng hồ + nút chuyển màn / sáng-tối của Digital Twin ngay trên thanh tab (bản đồ khỏi mất chỗ) */}
                            <Box ref={setHeaderSlot} sx={{ display: 'flex', alignItems: 'center' }} />
                            {tab === 'board' && (
                                <IconButton size="small" onClick={toggle} aria-label="Đổi nền sáng/tối" title="Đổi nền sáng/tối" sx={{ color: p.accent }}>
                                    {p.mode === 'dark' ? <LightModeOutlined fontSize="small" /> : <DarkModeOutlined fontSize="small" />}
                                </IconButton>
                            )}
                        </Box>
                        {tab === 'globe' ? (
                            <Box sx={{ flex: 1, minHeight: 0 }}>
                                {/* Bản đồ phân bố thiết bị / Digital Twin + hàng bảng bên dưới (bấm vào bảng để xem chi tiết); Digital Twin thêm card danh sách thiết bị đầu hàng */}
                                <OverviewMap
                                    machineCount={machineDevices.length}
                                    vehicleCount={vehicleDevices.length}
                                    departmentCount={departments.length}
                                    userCount={userCount}
                                    headerSlot={headerSlot}
                                    renderPanels={(lead, slim) => (
                                        <OverviewPanels
                                            departments={departments}
                                            machineDevices={machineDevices}
                                            vehicleDevices={vehicleDevices}
                                            userCount={userCount}
                                            lead={lead}
                                            slim={slim}
                                        />
                                    )}
                                />
                            </Box>
                        ) : (
                            <Box sx={{ flex: 1, minHeight: 520 }}>
                                <ExcavatorBoard />
                            </Box>
                        )}
                    </Box>
                )}
            </OverviewThemeProvider>
        </ThemeProvider>
    );
};

export default DashBoard;
