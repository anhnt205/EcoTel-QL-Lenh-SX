import React, { useMemo, useState } from 'react';
import { Box, Dialog, DialogContent, IconButton, Typography } from '@mui/material';
import {
    ChevronRight,
    Close as CloseIcon,
    Construction,
    Fullscreen as FullscreenIcon,
    FullscreenExit as FullscreenExitIcon,
    Business as DepartmentIcon,
    DirectionsCar,
    Person2 as PersonIcon,
} from '@mui/icons-material';
import { useQuery } from '@tanstack/react-query';
import api from '../../config/api.config';
import { NO_BOARD_SHEET } from '../../config/features';
import { DeviceTypeEnum, StatusDeviceEnum, StatusOrderEnum } from '../../enums';
import SummaryCard from './SummaryCard';
import SummaryCardDevice from './SummaryCardDevice';
// Các màn chi tiết (biểu đồ, bảng nặng) chỉ nạp khi bấm mở hộp tương ứng, không kéo vào gói mở Dashboard lần đầu
const DeviceAnalysic = React.lazy(() => import('./DeviceAnalysis'));
const OrderAnalysic = React.lazy(() => import('./OrderAnalysic'));
const ProductionAnalysic = React.lazy(() => import('./ProductionAnalysic'));
import {
    countByStatus,
    fmt,
    MONO,
    STATUS,
    StatusTotals,
    totalOf,
    useDeptCards,
    useProductionMetrics,
} from './overviewShared';
import { hudPanelSx, LIGHT, LightSurface, statusWith, useOverviewTheme } from './overviewTheme';
import { errorMessage, pctColor, ProductivityDetail, useProductivityReport } from './ProductivityReport';
import dayjs from 'dayjs';

export const PANEL_ROW_HEIGHT = 190;
/** Digital Twin: hàng card thu nhỏ, chỉ số chính + bấm để xem chi tiết (chủ dự án 2026-12-26) */
export const SLIM_ROW_HEIGHT = 96;

type DetailKey = 'fleet' | 'dept' | 'order' | 'production' | 'productivity';

const ORDER_ROWS = [
    { key: StatusOrderEnum.PENDING, name: 'Chưa nhận lệnh'},
    { key: StatusOrderEnum.INPROGRESS, name: 'Đã nhận lệnh'},
    { key: StatusOrderEnum.WARNING, name: 'Lỗi'},
    { key: StatusOrderEnum.COMPLETED, name: 'Đã hoàn thành'},
    { key: StatusOrderEnum.CANCEL, name: 'Đã hủy'},
];

// Tên rút gọn các chỉ tiêu sản lượng cho vừa khung bảng.
const SHORT_PRODUCTION: Record<string, string> = {
    KLD: 'Khối lượng đất (m³)',
    TLT: 'Trọng lượng than (tấn)',
    MKS: 'Mét khoan sâu (mks)',
    SLD: 'Vận chuyển than, đất (Tkm)',
    CD: 'Cung độ BQ (km)',
};

// ───────────────────────── Thành phần nhỏ ─────────────────────────
function Panel({
    no,
    title,
    hint,
    onClick,
    children,
}: {
    no: string;
    title: string;
    hint?: string;
    onClick: () => void;
    children: React.ReactNode;
}) {
    const { p } = useOverviewTheme();
    return (
        <Box
            role="button"
            tabIndex={0}
            aria-label={`${title} — bấm để xem chi tiết`}
            onClick={onClick}
            onKeyDown={(e) => {
                if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    onClick();
                }
            }}
            sx={{
                ...hudPanelSx(p),
                bgcolor: p.panelBg,
                p: '8px 12px 6px',
                minWidth: 0,
                overflow: 'hidden',
                display: 'flex',
                flexDirection: 'column',
                cursor: 'pointer',
                outline: 'none',
                transition: 'border-color .2s, box-shadow .2s',
                '&:hover, &:focus-visible': {
                    borderColor: p.accent,
                    boxShadow: p.panelHoverShadow,
                },
                '&:hover .more, &:focus-visible .more': { opacity: 1, transform: 'translateX(0)' },
            }}
        >
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, mb: 0.75, flex: 'none' }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 11, letterSpacing: 1.1, color: p.muted, whiteSpace: 'nowrap' }}>
                    <b style={{ color: p.accent, marginRight: 8 }}>{no}</b>
                    {title}
                </Typography>
                <Box sx={{ flex: 1 }} />
                {hint && (
                    <Typography noWrap sx={{ fontFamily: MONO, fontSize: 11, color: p.muted }}>
                        {hint}
                    </Typography>
                )}
                <ChevronRight
                    className="more"
                    sx={{ fontSize: 16, color: p.accent, opacity: 0.35, transform: 'translateX(-3px)', transition: 'all .2s', flex: 'none' }}
                />
            </Box>
            <Box sx={{ flex: 1, minHeight: 0 }}>{children}</Box>
        </Box>
    );
}

/** Thanh nhiều đoạn (tỉ lệ). */
function StackBar({ parts, height = 6 }: { parts: { v: number; color: string }[]; height?: number }) {
    const { p } = useOverviewTheme();
    const sum = parts.reduce((n, p) => n + p.v, 0);
    return (
        <Box sx={{ display: 'flex', height, borderRadius: height / 2, overflow: 'hidden', bgcolor: p.track }}>
            {sum > 0 &&
                parts.map((p, i) =>
                    p.v > 0 ? <Box key={i} sx={{ width: `${(p.v / sum) * 100}%`, bgcolor: p.color }} /> : null,
                )}
        </Box>
    );
}

/** Một dòng kiểu bảng điều khiển: nhãn | thanh | giá trị. */
function BarRow({
    label,
    labelColor,
    bar,
    value,
    sub,
}: {
    label: string;
    labelColor?: string;
    bar: React.ReactNode;
    value: React.ReactNode;
    sub?: React.ReactNode;
}) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, height: 23, fontSize: 12 }}>
            <Box sx={{ flex: '0 0 38%', minWidth: 0, color: labelColor ?? p.soft }}>
                <Typography noWrap title={label} sx={{ fontFamily: MONO, fontSize: 12, color: 'inherit' }}>
                    {label}
                </Typography>
            </Box>
            <Box sx={{ flex: 1, minWidth: 0 }}>{bar}</Box>
            <Box sx={{ flex: 'none', minWidth: 34, textAlign: 'right', fontFamily: MONO, fontWeight: 700, color: p.ink }}>{value}</Box>
            {sub !== undefined && (
                <Box sx={{ flex: 'none', minWidth: 58, textAlign: 'right', fontFamily: MONO, fontSize: 11, color: p.muted }}>{sub}</Box>
            )}
        </Box>
    );
}

function FleetBlock({ label, totals }: { label: string; totals: StatusTotals }) {
    const { p } = useOverviewTheme();
    const status = statusWith(STATUS, p);
    const total = totalOf(totals);
    return (
        <Box sx={{ mb: 0.75 }}>
            <Box sx={{ display: 'flex', alignItems: 'baseline', justifyContent: 'space-between' }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 12.5, fontWeight: 700, color: p.ink }}>{label}</Typography>
                <Typography sx={{ fontFamily: MONO, fontSize: 16, fontWeight: 700, color: p.accent, lineHeight: 1 }}>{total}</Typography>
            </Box>
            <Box sx={{ my: 0.5 }}>
                <StackBar parts={status.map((s) => ({ v: totals[s.key], color: s.color }))} />
            </Box>
            <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', fontFamily: MONO, fontSize: 11 }}>
                {status.map((s) => (
                    <Box key={s.key} sx={{ whiteSpace: 'nowrap' }}>
                        <b style={{ color: totals[s.key] > 0 ? s.color : p.faint, fontSize: 13 }}>{totals[s.key]}</b>{' '}
                        <span style={{ color: p.muted, fontSize: 10 }}>{s.short}</span>
                    </Box>
                ))}
            </Box>
        </Box>
    );
}

// ───────────────────────── Hàng bảng + hộp chi tiết ─────────────────────────
interface Props {
    departments: any[];
    machineDevices: any[];
    vehicleDevices: any[];
    userCount: number;
    /** card đứng đầu hàng (Digital Twin: danh sách thiết bị) — thêm một cột */
    lead?: React.ReactNode;
    /** thu gọn: mỗi card chỉ còn tiêu đề + vài chỉ số chính */
    slim?: boolean;
}

export default function OverviewPanels({ departments, machineDevices, vehicleDevices, userCount, lead, slim = false }: Props) {
    const { p } = useOverviewTheme();
    const status = statusWith(STATUS, p);
    const [detail, setDetail] = useState<DetailKey | null>(null);
    // Nút mở toàn màn hình của hộp "Năng suất PXVT" (bảng rộng, thao tác kiểu Excel)
    const [expanded, setExpanded] = useState(false);
    const fullScreen = detail === 'productivity' && expanded;

    const { cards } = useDeptCards();
    const { today, metrics } = useProductionMetrics();

    const machineTotals = useMemo(() => countByStatus(machineDevices), [machineDevices]);
    const vehicleTotals = useMemo(() => countByStatus(vehicleDevices), [vehicleDevices]);

    const { data: orderCount = {} } = useQuery({
        queryKey: ['overview-orderCount', today.format('YYYY-MM-DD')],
        queryFn: () =>
            api
                .get('/orders/count_status', { params: { date: today.toISOString(), department: '' } })
                .then((res) => res.data.data),
        refetchInterval: 2 * 60 * 1000,
    });
    const orderDay = (key: string) => Number((orderCount as any)?.[key]?.day ?? 0);
    const orderMax = Math.max(1, ...ORDER_ROWS.map((r) => orderDay(r.key)));

    const topDepts = cards.slice(0, 5);

    // Năng suất PXVT từ Google Sheet: tự làm mới 3 phút/lần (hook dùng chung với hộp chi tiết) + nút Đồng bộ.
    const { query: sheet, sync: sheetSync } = useProductivityReport();
    const sheetRows = (sheet.data?.rows ?? []).filter((r) => r.level !== 'item').slice(0, 6);

    const detailTitle: Record<DetailKey, string> = {
        fleet: 'Máy & Xe',
        dept: 'Thiết bị theo đơn vị',
        order: 'Lệnh sản xuất',
        production: 'Sản lượng',
        productivity: 'Năng suất ca xe PXVT',
    };

    return (
        <>
            <Box
                sx={{
                    display: 'grid',
                    gap: 1,
                    gridTemplateColumns: { xs: 'minmax(0,1fr)', sm: 'repeat(2, minmax(0,1fr))', lg: `${lead ? 'minmax(0,1.9fr) ' : ''}repeat(${NO_BOARD_SHEET ? 4 : 5}, minmax(0,1fr))` },
                    height: { lg: slim ? SLIM_ROW_HEIGHT : PANEL_ROW_HEIGHT },
                }}
            >
                {lead}
                {/* 03 — Máy & Xe */}
                <Panel no="03" title="MÁY & XE" hint={`${machineDevices.length + vehicleDevices.length} thiết bị`} onClick={() => setDetail('fleet')}>
                    {slim ? (
                        <Sum items={[{ l: 'Máy', v: totalOf(machineTotals), c: p.accent }, { l: 'Xe', v: totalOf(vehicleTotals), c: p.accent }, { l: 'Máy hoạt động', v: machineTotals[StatusDeviceEnum.IN_USE] ?? 0 }, { l: 'Xe hoạt động', v: vehicleTotals[StatusDeviceEnum.IN_USE] ?? 0 }]} />
                    ) : (
                        <>
                            <FleetBlock label="Máy" totals={machineTotals} />
                            <FleetBlock label="Xe" totals={vehicleTotals} />
                        </>
                    )}
                </Panel>

                {/* 04 — Thiết bị theo đơn vị */}
                <Panel no="04" title="THIẾT BỊ THEO ĐƠN VỊ" hint={`${cards.length} đơn vị`} onClick={() => setDetail('dept')}>
                    {slim && <Sum items={topDepts.slice(0, 4).map((c) => ({ l: c.name, v: c.total }))} />}
                    {!slim && topDepts.map((c) => (
                        <BarRow
                            key={c.name}
                            label={c.name}
                            bar={<StackBar parts={status.map((s) => ({ v: c.totals[s.key], color: s.color }))} />}
                            value={c.total}
                        />
                    ))}
                    {!slim && cards.length > topDepts.length && (
                        <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: p.muted, mt: 0.25 }}>
                            + {cards.length - topDepts.length} đơn vị khác
                        </Typography>
                    )}
                </Panel>

                {/* 05 — Lệnh sản xuất */}
                <Panel no="05" title="LỆNH SẢN XUẤT" hint={`Ngày ${today.format('DD/MM')}`} onClick={() => setDetail('order')}>
                    {slim && (
                        <Sum items={[{ l: 'Đã nhận', v: orderDay(StatusOrderEnum.INPROGRESS), c: p.order[1] }, { l: 'Hoàn thành', v: orderDay(StatusOrderEnum.COMPLETED), c: p.order[3] }, { l: 'Lỗi', v: orderDay(StatusOrderEnum.WARNING), c: p.order[2] }, { l: 'Chưa nhận', v: orderDay(StatusOrderEnum.PENDING), c: p.order[0] }]} />
                    )}
                    {!slim && ORDER_ROWS.map((r, i) => (
                        <BarRow
                            key={r.key}
                            label={r.name}
                            labelColor={p.order[i]}
                            bar={<StackBar parts={[{ v: orderDay(r.key), color: p.order[i] }, { v: orderMax - orderDay(r.key), color: 'transparent' }]} />}
                            value={orderDay(r.key)}
                        />
                    ))}
                </Panel>

                {/* 06 — Sản lượng */}
                <Panel no="06" title="SẢN LƯỢNG · NGÀY / LŨY KẾ" hint={today.format('DD/MM')} onClick={() => setDetail('production')}>
                    {slim && <Sum items={metrics.slice(0, 4).map((m) => ({ l: (SHORT_PRODUCTION[m.key] ?? m.name).replace(/ \(.*\)/, ''), v: fmt(m.day) }))} />}
                    {!slim && metrics.map((m) => (
                        <BarRow
                            key={m.key}
                            label={SHORT_PRODUCTION[m.key] ?? m.name}
                            bar={<StackBar parts={m.shifts.map((v, i) => ({ v, color: p.shift[i] }))} />}
                            value={fmt(m.day)}
                            sub={fmt(m.cumulative)}
                        />
                    ))}
                </Panel>

                {/* 07 — Năng suất ca xe PXVT (Google Sheet): cần API của backend mới, ẩn khi chạy trên backend cũ */}
                {!NO_BOARD_SHEET && (
                <Panel
                    no="07"
                    title="NĂNG SUẤT PXVT"
                    hint={sheet.data ? `${dayjs(sheet.data.fetchedAt).format('HH:mm')} · Tkm | ca` : 'Tkm | ca'}
                    onClick={() => setDetail('productivity')}
                >
                    {sheet.isLoading && <Typography sx={{ fontFamily: MONO, fontSize: 11.5, color: p.muted }}>Đang tải Google Sheet…</Typography>}
                    {!sheet.data && sheet.isError && (
                        <Typography sx={{ fontFamily: MONO, fontSize: 11.5, color: p.order[3] }}>{errorMessage(sheet.error)}</Typography>
                    )}
                    {slim && sheetRows.length > 0 && <Sum items={sheetRows.slice(0, 4).map((r) => ({ l: r.name, v: r.outPct == null ? '–' : `${fmt(r.outPct)}%`, c: r.level === 'total' ? p.accent : undefined }))} />}
                    {!slim && sheetRows.map((r) => (
                        <BarRow
                            key={`${r.tt}-${r.name}`}
                            label={r.name}
                            labelColor={r.level === 'total' ? p.accent : undefined}
                            bar={<StackBar parts={[{ v: Math.min(r.outPct ?? 0, 100), color: pctColor(r.outPct, p) }, { v: Math.max(100 - (r.outPct ?? 0), 0), color: 'transparent' }]} />}
                            value={r.outPct == null ? '–' : `${fmt(r.outPct)}%`}
                            sub={r.caPct == null ? '' : `ca ${fmt(r.caPct)}%`}
                        />
                    ))}
                </Panel>
                )}
            </Box>

            {/* Hộp chi tiết: dùng lại đúng các khối đầy đủ của trang chủ cũ */}
            <Dialog
                open={detail !== null}
                onClose={() => setDetail(null)}
                fullWidth
                fullScreen={fullScreen}
                maxWidth="xl"
                scroll="paper"
                PaperProps={{ sx: { bgcolor: p.dialogBg, borderRadius: fullScreen ? 0 : 2, maxHeight: fullScreen ? '100vh' : '92vh' } }}
            >
                <Box
                    sx={{
                        display: 'flex',
                        alignItems: 'center',
                        px: 2,
                        py: 0.75,
                        bgcolor: p.dialogHeadBg,
                        color: p.dialogHeadColor,
                        borderBottom: `2px solid ${p.accent}`,
                    }}
                >
                    <Typography sx={{ fontFamily: MONO, fontWeight: 700, fontSize: 15, flex: 1 }}>
                        {detail ? detailTitle[detail].toUpperCase() : ''}
                    </Typography>
                    {detail === 'productivity' && (
                        <IconButton
                            size="small"
                            onClick={() => setExpanded((v) => !v)}
                            aria-label={expanded ? 'Thu nhỏ' : 'Mở toàn màn hình'}
                            title={expanded ? 'Thu nhỏ' : 'Mở toàn màn hình'}
                            sx={{ color: p.dialogHeadColor, mr: 0.5 }}
                        >
                            {expanded ? <FullscreenExitIcon /> : <FullscreenIcon />}
                        </IconButton>
                    )}
                    <IconButton size="small" onClick={() => setDetail(null)} aria-label="Đóng" sx={{ color: p.dialogHeadColor }}>
                        <CloseIcon />
                    </IconButton>
                </Box>
                {/* Thân hộp luôn nền sáng → chữ bên trong dùng màu của nền sáng ở cả hai chế độ (không lẫn chữ trắng vào nền) */}
                {/* toàn màn hình: xếp cột để bảng năng suất kéo xuống sát mép dưới */}
                <DialogContent sx={{ p: 1.25, color: LIGHT.ink, ...(fullScreen ? { display: 'flex', flexDirection: 'column' } : {}) }}>
                    <LightSurface>
                    {detail === 'fleet' && (
                        <Box sx={{ display: 'grid', gap: 1, gridTemplateColumns: { xs: 'minmax(0,1fr)', md: 'repeat(4, minmax(0,1fr))' } }}>
                            <Box sx={{ gridColumn: { md: 'span 1' } }}>
                                <SummaryCardDevice
                                    title="Thông tin máy"
                                    value={machineDevices.length}
                                    icon={<Construction />}
                                    color="#e4d52cff"
                                    data={machineDevices}
                                    type={DeviceTypeEnum.MACHINE}
                                />
                            </Box>
                            <Box>
                                <SummaryCardDevice
                                    title="Thông tin xe"
                                    value={vehicleDevices.length}
                                    icon={<DirectionsCar />}
                                    color="#f34f21ff"
                                    data={vehicleDevices}
                                    type={DeviceTypeEnum.VEHICLE}
                                />
                            </Box>
                            <SummaryCard title="Đơn vị" value={departments.length} icon={<DepartmentIcon />} color="#4caf50" type="department" />
                            <SummaryCard title="Nhân viên" value={userCount} icon={<PersonIcon />} color="#2196f3" type="user" />
                        </Box>
                    )}
                    <React.Suspense fallback={<Typography sx={{ fontFamily: MONO, fontSize: 12, color: LIGHT.muted, p: 1 }}>Đang tải…</Typography>}>
                        {detail === 'dept' && <DeviceAnalysic departments={departments} />}
                        {detail === 'order' && <OrderAnalysic departments={departments} />}
                        {detail === 'production' && <ProductionAnalysic departments={departments} />}
                    </React.Suspense>
                    {detail === 'productivity' && (
                        <>
                            {sheetSync.isError && (
                                <Typography sx={{ fontFamily: MONO, fontSize: 12, color: LIGHT.order[3], mb: 0.5 }}>
                                    Đồng bộ thất bại: {errorMessage(sheetSync.error)}
                                </Typography>
                            )}
                            {sheet.data ? (
                                <ProductivityDetail data={sheet.data} syncing={sheetSync.isPending} onSync={() => sheetSync.mutate()} fullScreen={fullScreen} />
                            ) : (
                                <Typography sx={{ fontFamily: MONO, fontSize: 13, color: sheet.isError ? LIGHT.order[3] : LIGHT.muted }}>
                                    {sheet.isError ? errorMessage(sheet.error) : 'Đang tải Google Sheet…'}
                                </Typography>
                            )}
                        </>
                    )}
                    </LightSurface>
                </DialogContent>
            </Dialog>
        </>
    );
}

/** Dòng chỉ số chính của card thu gọn: "nhãn giá trị" nối nhau, xuống dòng khi hẹp. */
function Sum({ items }: { items: { l: string; v: React.ReactNode; c?: string }[] }) {
    const { p } = useOverviewTheme();
    return (
        // lưới 2 cột cân đối: nhãn bên trái, số căn phải trong từng ô
        <Box sx={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0,1fr))', columnGap: 2, rowGap: 0.25, fontFamily: MONO, fontSize: 11.5, lineHeight: 1.35, overflow: 'hidden' }}>
            {items.map((i) => (
                <Box key={i.l} sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'baseline', gap: 0.75, minWidth: 0, color: p.muted }}>
                    <Box component="span" sx={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{i.l}</Box>
                    <b style={{ color: i.c ?? p.ink, fontSize: 13, whiteSpace: 'nowrap' }}>{i.v}</b>
                </Box>
            ))}
        </Box>
    );
}
