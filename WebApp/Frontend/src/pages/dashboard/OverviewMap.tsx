import React, { useEffect, useMemo, useRef, useState, type MouseEvent as ReactMouseEvent } from 'react';
import { createPortal } from 'react-dom';
import { Box, Typography, useMediaQuery } from '@mui/material';
import { MONO, useDeptCards, useProductionMetrics } from './overviewShared';
import { hudPanelSx, useOverviewTheme } from './overviewTheme';
import { ClockPanel, LegendPanel, MapView, OverviewPanel, ProductionPanel } from './distribution/Hud';
import { NO_TWIN } from '../../config/features';
import TwinMap from './twin/TwinMap';
import { TwinInfoPanel, TwinTypePanel } from './twin/TwinPanels';
import { PANEL_ROW_HEIGHT, SLIM_ROW_HEIGHT } from './OverviewPanels';
import type { TwinDevice } from './twin/twinTypes';
import { useTwinState } from './twin/useTwin';
import { useScene } from './twin/demo/sceneStore';
import MapSvg from './distribution/MapSvg';
import ZoneTip from './distribution/ZoneTip';
import { heatLevels, renderHeat } from './distribution/heat';
import { groupZones, ZoneStat } from './distribution/layout';
import { ANH_RONG, SIDE_ZONES, ZONES } from './distribution/zones';

/**
 * Bản đồ phân bố thiết bị công trường – phân xưởng (thay quả cầu 3D, 2026-12-23). File này chỉ ghép các module trong distribution/:
 *   zones.ts   — hình học khu + ô đặt chip (sửa ở đây khi đổi ảnh hay chỗ đặt)
 *   layout.ts  — gom đơn vị vào khu, xếp chip (đơn vị mới tự được xếp vào khu theo mã)
 *   heat.ts    — bản đồ nhiệt tô lên ảnh
 *   MapSvg.tsx — vẽ ảnh + khu + chip;  ZoneTip.tsx — hộp chi tiết;  Hud.tsx — các bảng cạnh bản đồ
 * Số liệu lấy từ useDeptCards (mọi đơn vị có thiết bị).
 */

interface Props {
    machineCount: number;
    vehicleCount: number;
    departmentCount: number;
    userCount: number;
    /** hàng bảng bên dưới bản đồ; Digital Twin truyền card danh sách thiết bị làm cột đầu hàng */
    renderPanels?: (lead?: React.ReactNode, slim?: boolean) => React.ReactNode;
    /** chỗ trên thanh tab của trang để đặt đồng hồ Digital Twin */
    headerSlot?: HTMLElement | null;
}

interface Tip {
    x: number;
    y: number;
    w: number;
    h: number;
    zone: ZoneStat;
}

const so = (n: number) => n.toLocaleString('vi-VN');

// Mỗi lần vào Tổng quan luôn mở Digital Twin trước (chủ dự án 2026-12-26); bấm nút chuyển để sang màn phân bố thiết bị theo khu.
// Backend cũ chưa có /dispatch-board/twin (xem NO_TWIN) → không có màn Digital Twin, mở thẳng màn phân bố.
const initialView = (): MapView => (NO_TWIN ? 'map' : 'twin');

export default function OverviewMap({ machineCount, vehicleCount, departmentCount, userCount, renderPanels, headerSlot }: Props) {
    const isNarrow = useMediaQuery('(max-width:1199px)');
    const demoScene = useScene() !== 'live'; // cảnh demo (v2 3D, v3 phối cảnh) có danh sách máy xúc riêng → ẩn thanh thiết bị thật
    const { p } = useOverviewTheme();
    // Hai màn trong cùng khung: Digital Twin (twin) và phân bố thiết bị theo khu (map); nút chuyển nằm cạnh nút sáng/tối ở khung đồng hồ.
    const [view, setView] = useState<MapView>(initialView);
    // thanh danh sách thiết bị (Digital Twin) thu nhỏ được; nhớ lựa chọn giữa các lần mở
    const [sideOpen, setSideOpen] = useState(() => {
        try {
            return localStorage.getItem('twin.sideOpen') !== '0';
        } catch {
            return true;
        }
    });
    const toggleSide = () =>
        setSideOpen((o) => {
            try {
                localStorage.setItem('twin.sideOpen', o ? '0' : '1');
            } catch {
                /* bỏ qua */
            }
            return !o;
        });
    const isTwin = view === 'twin';
    const twin = useTwinState(isTwin);
    const { cards, grandTotal } = useDeptCards({ all: true });
    const { today, metrics } = useProductionMetrics();
    const zones = useMemo(() => groupZones(cards), [cards]);
    const [heatUrl, setHeatUrl] = useState<string | null>(null);
    const [tip, setTip] = useState<Tip | null>(null);
    // Tỉ lệ rộng/cao của khung bản đồ: khung rộng thì bản đồ giãn ra hai bên bằng phần ảnh nối dài (xem MapSvg).
    const khung = useRef<HTMLDivElement>(null);
    const [aspect, setAspect] = useState<number | undefined>(undefined);
    useEffect(() => {
        const el = khung.current;
        if (!el) return;
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) setAspect(Number((r.width / r.height).toFixed(2)));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    // Bản đồ nhiệt tô lại khi số thiết bị từng khu đổi.
    const totalsKey = zones.map((z) => z.total).join(',');
    useEffect(() => {
        let cancelled = false;
        const byId = new Map(zones.map((z) => [z.def.id, z.total]));
        renderHeat(heatLevels((id) => byId.get(id) ?? 0))
            .then((url) => {
                if (!cancelled) setHeatUrl(url);
            })
            .catch(() => undefined); // thiếu lớp nhiệt thì vẫn còn ảnh nền + nhãn số liệu
        return () => {
            cancelled = true;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [totalsKey]);

    const enter = (zone: ZoneStat) => (e: ReactMouseEvent) => {
        const r = (e.currentTarget as Element).closest('[data-khung]')!.getBoundingClientRect();
        setTip({ x: e.clientX - r.left, y: e.clientY - r.top, w: r.width, h: r.height, zone });
    };

    const overview = <OverviewPanel machineCount={machineCount} vehicleCount={vehicleCount} departmentCount={departmentCount} userCount={userCount} />;
    const production = <ProductionPanel metrics={metrics} today={today} />;
    const clock = <ClockPanel view={view} onView={NO_TWIN ? undefined : setView} />;
    const legend = <LegendPanel unitCount={cards.length} deviceCount={grandTotal} />;

    // Thẻ thông tin thiết bị nổi trên bản đồ Digital Twin: rê chuột (gọn) hoặc ghim sau khi bấm chọn (đủ dòng, có nút đóng)
    const infoCard = (d: TwinDevice, mode: 'hover' | 'pin', onClose?: () => void) => (
        <Box sx={{ borderRadius: '10px', bgcolor: p.panelBg, boxShadow: '0 6px 24px rgba(0,0,0,.45)', backdropFilter: 'blur(6px)', overflow: 'hidden' }}>
            <TwinInfoPanel twin={twin} device={d} compact onClose={onClose} />
        </Box>
    );

    return (
        <Box sx={{ position: 'relative', display: 'flex', flexDirection: 'column', gap: 1, height: { xs: 'auto', lg: '100%' }, minHeight: 0 }}>
        <Box
            sx={{
                position: 'relative',
                isolation: 'isolate',
                overflow: 'hidden',
                // lg+ (>=1200px): lấp đầy khung cha (Dashboard tính chiều cao vừa 1 trang), bản đồ phủ cả khung dưới hai cột HUD; nhỏ hơn: xếp dọc, cao tự do.
                flex: { lg: '1 1 0' },
                minHeight: { lg: 300 },
                borderRadius: { xs: '14px', lg: isTwin ? 0 : '14px' },
                mx: { lg: isTwin ? -1.25 : 0 }, // Digital Twin: bản đồ tràn sát hai mép trang (bù lề 10px của trang)
                fontFamily: MONO,
                background: p.heroBg,
                border: { xs: `1px solid ${p.heroBorder}`, lg: isTwin ? 'none' : `1px solid ${p.heroBorder}` },
                display: 'flex',
                flexDirection: { xs: 'column', lg: 'row' },
                justifyContent: { lg: 'space-between' },
                gap: 1.25,
                p: { xs: 1.25, lg: isTwin ? 0 : 1.25 },
                '@keyframes mapRoad': { to: { strokeDashoffset: -52 } },
                '& .map-road': { animation: 'mapRoad 1.6s linear infinite' },
                '@media (prefers-reduced-motion: reduce)': { '& .map-road': { animation: 'none' } },
            }}
        >
            {/* Nền mờ cùng ảnh mô hình để hai bên bản đồ không bị trống */}
            <img
                src={ANH_RONG}
                alt=""
                aria-hidden
                draggable={false}
                style={{
                    position: 'absolute',
                    inset: 0,
                    width: '100%',
                    height: '100%',
                    objectFit: 'cover',
                    zIndex: -1,
                    filter: 'blur(12px) saturate(1.15)',
                    opacity: p.mode === 'dark' ? 0.85 : 0.6,
                    pointerEvents: 'none',
                }}
            />

            {!isNarrow && !isTwin && (
                <Box sx={{ flex: 'none', width: 240, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 1, zIndex: 2, minHeight: 0 }}>
                    {overview}
                    {production}
                </Box>
            )}

            <Box
                data-khung
                ref={khung}
                onMouseLeave={() => setTip(null)}
                // lg+: màn phân bố — bản đồ phủ cả khung (nằm dưới hai cột HUD); Digital Twin — bản đồ tràn TOÀN khung hai bên, chỉ còn các card ở hàng dưới (chủ dự án 2026-12-26);
                // màn hẹp: khối riêng theo tỉ lệ ảnh
                sx={{
                    position: { xs: 'relative', lg: 'absolute' },
                    inset: { lg: 0 },
                    flex: 'none',
                    minWidth: 0,
                    minHeight: { xs: 220 },
                    aspectRatio: { xs: '1452 / 900', lg: 'auto' },
                    borderRadius: { xs: '10px', lg: 0 },
                    overflow: 'hidden',
                }}
            >
                {isTwin ? (
                    <TwinMap twin={twin} card={infoCard} bottomInset={!isNarrow && renderPanels ? SLIM_ROW_HEIGHT + 14 : 0} />
                ) : (
                    <>
                        <MapSvg zones={zones} heatUrl={heatUrl} activeId={tip?.zone.def.id} onEnter={enter} compact={isNarrow} aspect={aspect} />
                        {tip && <ZoneTip zone={tip.zone} x={tip.x} y={tip.y} w={tip.w} h={tip.h} />}
                    </>
                )}
            </Box>

            {!isNarrow && !isTwin && (
                <Box sx={{ flex: 'none', width: 240, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', gap: 1, zIndex: 2, minHeight: 0 }}>
                    {clock}
                    {legend}
                </Box>
            )}

            {/* Digital Twin (màn rộng): đồng hồ + nút chuyển màn / sáng-tối đưa lên thanh tab của trang cho bản đồ rộng hơn */}
            {!isNarrow && isTwin && headerSlot && <>{createPortal(<ClockPanel view={view} onView={NO_TWIN ? undefined : setView} inline />, headerSlot)}</>}

            {/* Màn hẹp (Digital Twin): bản đồ ở trên, danh sách + thông tin thiết bị bên dưới */}
            {isNarrow && isTwin && (
                <>
                    {clock}
                    <TwinTypePanel twin={twin} maxList={260} />
                </>
            )}

            {/* Màn hẹp: chữ trên ảnh quá nhỏ → liệt kê khu + đơn vị bên dưới, rồi các bảng HUD */}
            {isNarrow && !isTwin && (
                <>
                    <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr' }, gap: 1 }}>
                        {[...ZONES, ...SIDE_ZONES].map((d) => {
                            const z = zones.find((x) => x.def.id === d.id)!;
                            if (!z.depts.length && !ZONES.some((a) => a.id === d.id)) return null;
                            return (
                                <Box key={d.id} sx={{ ...hudPanelSx(p), borderLeft: `4px solid ${d.mau}`, p: '6px 10px' }}>
                                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 1 }}>
                                        <Typography noWrap sx={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 700, color: p.ink }}>{d.ten}</Typography>
                                        <Typography sx={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, color: p.ink }}>{so(z.total)}</Typography>
                                    </Box>
                                    <Typography sx={{ fontFamily: MONO, fontSize: 11, color: p.muted }}>
                                        {z.depts.length ? z.depts.map((c) => `${c.name} ${c.total}`).join(' · ') : 'chưa có đơn vị'}
                                    </Typography>
                                </Box>
                            );
                        })}
                    </Box>
                    {overview}
                    {production}
                    {clock}
                    {legend}
                </>
            )}
        </Box>
            {/* Digital Twin (màn rộng): danh sách thiết bị thành thanh bên PHẢI, rất hẹp, nổi trên bản đồ (phía trên chú giải và hàng card dưới) */}
            {!isNarrow && isTwin && !demoScene && (
                <Box sx={{ position: 'absolute', right: 8, top: 8, ...(sideOpen ? { bottom: SLIM_ROW_HEIGHT + 14 + 74, width: 158 } : {}), zIndex: 5, display: 'flex', flexDirection: 'column', minHeight: 0 }}>
                    <Box
                        component="button"
                        type="button"
                        onClick={toggleSide}
                        title={sideOpen ? 'Thu nhỏ danh sách thiết bị' : 'Mở danh sách thiết bị'}
                        sx={{
                            alignSelf: 'flex-end', mb: sideOpen ? 0.5 : 0, px: 1, height: 24, flex: 'none', cursor: 'pointer',
                            border: '1px solid rgba(255,255,255,0.18)', borderRadius: 1, background: 'rgba(15,17,20,0.72)', color: 'rgba(255,255,255,0.85)',
                            fontFamily: MONO, fontSize: 11, backdropFilter: 'blur(4px)', '&:hover': { borderColor: 'rgba(255,255,255,0.4)' },
                        }}
                    >
                        {sideOpen ? 'Thu nhỏ ›' : '‹ Thiết bị'}
                    </Box>
                    {sideOpen && (
                        <Box sx={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                            <TwinTypePanel twin={twin} compact side />
                        </Box>
                    )}
                </Box>
            )}

            {renderPanels && (
                <Box sx={!isNarrow && isTwin ? { position: 'absolute', left: 6, right: 6, bottom: 6, zIndex: 6 } : { flex: 'none', minHeight: { lg: PANEL_ROW_HEIGHT } }}>{renderPanels(undefined, !isNarrow && isTwin)}</Box>
            )}
        </Box>
    );
}
