// MODULE 4/5 — CÁC BẢNG HUD cạnh bản đồ: tổng quan, sản lượng, đồng hồ + nút sáng/tối, thang màu. Chỉ hiển thị, không biết gì về khu/ảnh.
import React, { useEffect, useRef, useState } from 'react';
import { Box, IconButton, Tooltip, Typography } from '@mui/material';
import { DarkMode as DarkModeIcon, LightMode as LightModeIcon, Map as MapIcon, ViewInAr as ViewInArIcon } from '@mui/icons-material';
import { useNavigate } from 'react-router-dom';
import dayjs, { Dayjs } from 'dayjs';
import { fmt, MONO, ProductionMetric } from '../overviewShared';
import { hudPanelSx, useOverviewTheme } from '../overviewTheme';
import { THANG_CSS } from './heat';

function AnimatedNumber({ value }: { value: number }) {
    const ref = useRef<HTMLSpanElement>(null);
    const shown = useRef(0);
    useEffect(() => {
        const from = shown.current;
        const start = performance.now();
        let raf = 0;
        const step = (now: number) => {
            const k = Math.min(1, (now - start) / 900);
            const eased = 1 - Math.pow(1 - k, 3);
            shown.current = from + (value - from) * eased;
            if (ref.current) ref.current.textContent = fmt(shown.current);
            if (k < 1) raf = requestAnimationFrame(step);
        };
        raf = requestAnimationFrame(step);
        return () => cancelAnimationFrame(raf);
    }, [value]);
    return <span ref={ref}>0</span>;
}

function HudClock({ inline = false }: { inline?: boolean }) {
    const { p } = useOverviewTheme();
    const [now, setNow] = useState(() => dayjs());
    useEffect(() => {
        const id = setInterval(() => setNow(dayjs()), 1000);
        return () => clearInterval(id);
    }, []);
    if (inline) {
        return (
            <Box sx={{ display: 'flex', alignItems: 'baseline', gap: 1 }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 18, fontWeight: 700, letterSpacing: 0.8, lineHeight: 1, color: p.ink }}>{now.format('HH:mm:ss')}</Typography>
                <Typography sx={{ fontFamily: MONO, fontSize: 11.5, color: p.muted }}>{now.format('DD/MM/YYYY')}</Typography>
            </Box>
        );
    }
    return (
        <Box sx={{ textAlign: 'right' }}>
            <Typography sx={{ fontFamily: MONO, fontSize: 26, fontWeight: 700, letterSpacing: 1, lineHeight: 1.1, color: p.ink }}>
                {now.format('HH:mm:ss')}
            </Typography>
            <Typography sx={{ fontFamily: MONO, fontSize: 12, color: p.muted }}>{now.format('DD/MM/YYYY')}</Typography>
        </Box>
    );
}

function PanelTitle({ no, children }: { no: string; children: React.ReactNode }) {
    const { p } = useOverviewTheme();
    return (
        <Typography sx={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1.2, color: p.muted, mb: 0.75 }}>
            <b style={{ color: p.accent, marginRight: 8 }}>{no}</b>
            {children}
        </Typography>
    );
}

export function OverviewPanel(props: { machineCount: number; vehicleCount: number; departmentCount: number; userCount: number }) {
    const navigate = useNavigate();
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ ...hudPanelSx(p), p: '10px 14px' }}>
            <PanelTitle no="01">TỔNG QUAN</PanelTitle>
            {[
                { label: 'Máy', value: props.machineCount, to: '/machines' },
                { label: 'Xe', value: props.vehicleCount, to: '/vehicles' },
                { label: 'Đơn vị', value: props.departmentCount, to: '/departments' },
                { label: 'Nhân viên', value: props.userCount, to: '/users' },
            ].map((r) => (
                <Box
                    key={r.label}
                    onClick={() => navigate(r.to)}
                    sx={{
                        display: 'flex',
                        justifyContent: 'space-between',
                        gap: 2,
                        py: '2px',
                        cursor: 'pointer',
                        fontSize: 12.5,
                        '&:hover b': { color: p.ink },
                        '&:hover span': { color: p.ink },
                    }}
                >
                    <span style={{ color: p.soft }}>{r.label}</span>
                    <b style={{ color: p.accent, fontWeight: 700 }}>{Number(r.value || 0).toLocaleString()}</b>
                </Box>
            ))}
        </Box>
    );
}

/** Sản lượng ngày sản xuất hiện tại; chỉ tiêu tự đổi mỗi 6 giây, bấm chấm tròn để chọn tay. */
export function ProductionPanel({ metrics, today }: { metrics: ProductionMetric[]; today: Dayjs }) {
    const { p } = useOverviewTheme();
    const [idx, setIdx] = useState(0);
    useEffect(() => {
        const id = setInterval(() => setIdx((i) => (i + 1) % Math.max(1, metrics.length)), 6000);
        return () => clearInterval(id);
    }, [metrics.length, idx]);
    const metric = metrics[idx] ?? metrics[0];
    return (
        <Box
            sx={{
                ...hudPanelSx(p),
                p: '10px 14px',
                textAlign: 'center',
                '@keyframes mapFade': { from: { opacity: 0, transform: 'translateY(6px)' }, to: { opacity: 1, transform: 'translateY(0)' } },
            }}
        >
            {metric && (
                <Box key={metric.key} sx={{ animation: 'mapFade .5s ease both' }}>
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.6, color: p.accent }}>
                        SẢN LƯỢNG · {today.format('DD/MM/YYYY')}
                    </Typography>
                    <Typography noWrap sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: p.centerName, mt: 0.25 }}>
                        {metric.name}
                    </Typography>
                    <Typography
                        component="div"
                        sx={{
                            fontFamily: MONO,
                            fontWeight: 700,
                            fontSize: 38,
                            lineHeight: 1.15,
                            letterSpacing: '-0.02em',
                            color: p.centerBig,
                            textShadow: p.mode === 'dark' ? '0 0 22px rgba(255,122,26,.45)' : 'none',
                        }}
                    >
                        <AnimatedNumber value={metric.cumulative} />
                    </Typography>
                    <Typography sx={{ fontFamily: MONO, fontSize: 10.5, letterSpacing: 1.4, color: p.centerLabel }}>LŨY KẾ</Typography>
                    <Typography sx={{ fontFamily: MONO, fontSize: 12, color: p.centerText, mt: 0.5 }}>
                        Ngày <b style={{ color: p.centerStrong }}>{fmt(metric.day)}</b>
                        {metric.shifts.map((v, i) => (
                            <span key={i} style={{ marginLeft: 10 }}>
                                Ca {i + 1} <b style={{ color: p.centerShiftStrong }}>{fmt(v)}</b>
                            </span>
                        ))}
                    </Typography>
                </Box>
            )}
            <Box sx={{ display: 'flex', justifyContent: 'center', gap: 0.75, mt: 1 }}>
                {metrics.map((m, i) => (
                    <Box
                        key={m.key}
                        role="button"
                        aria-label={m.name}
                        title={m.name}
                        onClick={() => setIdx(i)}
                        sx={{
                            width: i === idx ? 22 : 7,
                            height: 7,
                            borderRadius: '4px',
                            cursor: 'pointer',
                            bgcolor: i === idx ? p.accent : p.faint,
                            transition: 'all .25s',
                            '&:hover': { bgcolor: i === idx ? p.accent : p.dotHover },
                        }}
                    />
                ))}
            </Box>
        </Box>
    );
}

/** Hai màn của khung bản đồ: phân bố thiết bị theo khu (map) và Digital Twin (twin). */
export type MapView = 'map' | 'twin';

/** onView: có thì hiện nút chuyển màn (ngay cạnh nút sáng/tối); không có (máy chủ cũ chưa có màn Digital Twin) thì ẩn nút. */
export function ClockPanel({ view = 'map', onView, bare = false, inline = false }: { view?: MapView; onView?: (v: MapView) => void; bare?: boolean; /** một hàng gọn nằm trên thanh tab (giờ + nút chuyển màn + nút sáng/tối) */ inline?: boolean } = {}) {
    const { p, toggle } = useOverviewTheme();
    const label = p.mode === 'dark' ? 'Chuyển sang nền sáng' : 'Chuyển sang nền tối';
    const viewLabel = view === 'map' ? 'Xem màn Digital Twin' : 'Xem màn phân bố thiết bị';
    const buttonSx = { color: p.accent, border: `1px solid ${p.accentLine}`, '&:hover': { bgcolor: p.track }, ...(inline ? { p: '3px' } : {}) };
    return (
        <Box sx={{ ...(bare || inline ? {} : hudPanelSx(p)), p: inline ? 0 : '8px 10px 8px 14px', display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: inline ? 1 : 1.25 }}>
            <HudClock inline={inline} />
            {onView && (
                <Tooltip title={viewLabel}>
                    <IconButton size="small" onClick={() => onView(view === 'map' ? 'twin' : 'map')} aria-label={viewLabel} aria-pressed={view === 'twin'} sx={buttonSx}>
                        {view === 'map' ? <ViewInArIcon fontSize="small" /> : <MapIcon fontSize="small" />}
                    </IconButton>
                </Tooltip>
            )}
            <Tooltip title={label}>
                <IconButton
                    size="small"
                    onClick={toggle}
                    aria-label={label}
                    aria-pressed={p.mode === 'dark'}
                    sx={buttonSx}
                >
                    {p.mode === 'dark' ? <LightModeIcon fontSize="small" /> : <DarkModeIcon fontSize="small" />}
                </IconButton>
            </Tooltip>
        </Box>
    );
}

export function LegendPanel({ unitCount, deviceCount }: { unitCount: number; deviceCount: number }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ ...hudPanelSx(p), p: '10px 14px' }}>
            <PanelTitle no="02">MẬT ĐỘ THIẾT BỊ</PanelTitle>
            <Box sx={{ height: 10, borderRadius: '5px', background: THANG_CSS }} />
            <Box sx={{ display: 'flex', justifyContent: 'space-between', fontSize: 10.5, color: p.muted, mt: 0.5 }}>
                <span>Thấp</span>
                <span>Trung bình</span>
                <span>Cao</span>
            </Box>
            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted, mt: 1 }}>
                Thanh dưới mỗi đơn vị: chờ · hoạt động · SC;BD · niêm cất
            </Typography>
            <Typography sx={{ fontFamily: MONO, fontSize: 13, fontWeight: 700, color: p.accent, mt: 0.75, textAlign: 'right' }}>
                {unitCount} đơn vị · {deviceCount.toLocaleString('vi-VN')} thiết bị
            </Typography>
        </Box>
    );
}
