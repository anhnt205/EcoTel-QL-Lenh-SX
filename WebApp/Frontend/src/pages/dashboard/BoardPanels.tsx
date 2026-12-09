// Các khối giao diện 3D của Bảng điều hành (màn hình phòng điều khiển): nền mỏ, khối "máy xúc", khối "xe vận tải" có ảnh nổi
// và bảng đơn vị. Chỉ là giao diện — số liệu tính ở boardSummary.ts, dữ liệu lấy ở ExcavatorBoard.tsx.
import React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import { Palette, useOverviewTheme } from './overviewTheme';
import { excavatorState, Output, UnitGroup, VehicleTypeRow } from './boardSummary';
import { BoardExcavator, coalText, fmt, IMG, kindColors, landText, SANS } from './boardTypes';
import { ExcavatorCard } from './BoardCard';

/** Khung nổi 3D: viền dày giả khối, vệt sáng phía trên, hơi nghiêng vào trong; rê chuột thì nổi lên. */
export const slabSx = (p: Palette, tilt: string, origin: string) => {
    const dark = p.mode === 'dark';
    const edge = dark
        ? ['inset 0 1px 0 rgba(255,255,255,.14)', '0 1px 0 rgba(255,138,31,.30)', '0 2px 0 rgba(130,66,12,.55)', '0 3px 0 rgba(60,30,6,.75)', '0 20px 34px rgba(0,0,0,.6)']
        : ['inset 0 1px 0 rgba(255,255,255,.9)', '0 1px 0 rgba(234,106,10,.35)', '0 2px 0 rgba(200,100,20,.28)', '0 3px 0 rgba(150,80,20,.22)', '0 16px 28px rgba(15,23,42,.16)'];
    return {
        position: 'relative',
        minWidth: 0,
        minHeight: 0,
        display: 'flex',
        flexDirection: 'column',
        overflow: 'hidden',
        borderRadius: '14px',
        background: dark
            ? 'linear-gradient(165deg, rgba(42,29,18,.93) 0%, rgba(15,12,10,.95) 55%, rgba(10,8,7,.97) 100%)'
            : 'linear-gradient(165deg, rgba(255,255,255,.97) 0%, rgba(238,243,248,.97) 100%)',
        border: `1px solid ${p.cardBorder}`,
        boxShadow: edge.join(','),
        transform: tilt,
        transformOrigin: origin,
        transition: 'transform .3s ease, box-shadow .3s ease',
        '&::before': { content: '""', position: 'absolute', inset: 0, pointerEvents: 'none', background: `linear-gradient(180deg, ${dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.7)'} 0%, transparent 24%)` },
        '&:hover': { transform: `${tilt} translateY(-3px)`, boxShadow: [...edge.slice(0, 4), `0 26px 40px rgba(0,0,0,${dark ? 0.62 : 0.2})`, `0 0 26px ${dark ? 'rgba(255,138,31,.22)' : 'rgba(234,106,10,.2)'}`].join(',') },
    } as const;
};

/** Nền cả trang: ảnh mỏ lộ thiên phủ tối + lưới mờ — như tường màn hình phòng điều khiển. */
export function Backdrop() {
    const { p } = useOverviewTheme();
    const dark = p.mode === 'dark';
    const veil = dark
        ? 'linear-gradient(180deg, rgba(8,6,5,.84) 0%, rgba(8,6,5,.52) 40%, rgba(8,6,5,.9) 100%)'
        : 'linear-gradient(180deg, rgba(241,245,248,.9) 0%, rgba(241,245,248,.74) 45%, rgba(241,245,248,.94) 100%)';
    return (
        <Box aria-hidden sx={{ position: 'absolute', inset: 0, zIndex: -1, overflow: 'hidden', borderRadius: '10px' }}>
            {/* ảnh gốc có chữ ở sát mép dưới → neo ảnh lên trên để phần đó nằm ngoài khung */}
            <Box sx={{ position: 'absolute', inset: '-4%', backgroundImage: `${veil}, url(${IMG.mine})`, backgroundSize: 'cover', backgroundPosition: 'center 18%', filter: dark ? 'saturate(.85) blur(1.5px)' : 'saturate(.6) blur(2px)' }} />
            <Box
                sx={{
                    position: 'absolute',
                    inset: 0,
                    backgroundImage: `linear-gradient(${dark ? 'rgba(255,138,31,.07)' : 'rgba(234,106,10,.08)'} 1px, transparent 1px), linear-gradient(90deg, ${dark ? 'rgba(255,138,31,.07)' : 'rgba(234,106,10,.08)'} 1px, transparent 1px)`,
                    backgroundSize: '56px 56px',
                    maskImage: 'linear-gradient(180deg, transparent 0%, #000 40%, #000 100%)',
                    WebkitMaskImage: 'linear-gradient(180deg, transparent 0%, #000 40%, #000 100%)',
                }}
            />
        </Box>
    );
}

function SlabHeader({ title, right }: { title: string; right?: React.ReactNode }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.5, py: 0.9, borderBottom: `2px solid ${p.accent}`, background: p.cardSolid, flex: 'none', position: 'relative' }}>
            <Box sx={{ width: 4, alignSelf: 'stretch', borderRadius: 2, bgcolor: p.accent, boxShadow: `0 0 10px ${p.accent}` }} />
            <Typography noWrap sx={{ fontFamily: SANS, fontWeight: 800, fontSize: 14.5, letterSpacing: '.09em', textTransform: 'uppercase', color: p.ink, flex: 1, minWidth: 0 }}>{title}</Typography>
            {right && <Typography component="div" sx={{ fontFamily: SANS, fontSize: 12.5, color: p.soft, whiteSpace: 'nowrap' }}>{right}</Typography>}
        </Box>
    );
}

/** Ô số liệu nhỏ: chấm màu + nhãn + giá trị lớn + ghi chú. */
function Tile({ color, label, value, sub }: { color: string; label: string; value: string; sub?: string }) {
    const { p } = useOverviewTheme();
    return (
        <Box sx={{ width: '100%', px: 1, py: 0.6, borderRadius: '9px', bgcolor: p.mode === 'dark' ? 'rgba(255,255,255,.045)' : 'rgba(15,23,42,.045)', border: `1px solid ${p.hudBorder}`, borderLeft: `3px solid ${color}`, minWidth: 0 }}>
            <Typography noWrap sx={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, letterSpacing: '.08em', textTransform: 'uppercase', color }}>{label}</Typography>
            <Typography noWrap sx={{ fontFamily: SANS, fontWeight: 800, fontSize: 17, lineHeight: 1.15, color: p.ink }}>{value}</Typography>
            {sub && <Typography noWrap sx={{ fontFamily: SANS, fontSize: 10.5, color: p.muted }}>{sub}</Typography>}
        </Box>
    );
}

/** Cột ảnh bên cạnh bảng: ảnh máy nổi 3D, con số lớn kiểu khối và các ô số liệu. */
function Rail({ side, image, photo, big, caption, children }: { side: 'left' | 'right'; image: string; photo?: boolean; big: string; caption: string; children: React.ReactNode }) {
    const { p } = useOverviewTheme();
    const dark = p.mode === 'dark';
    const turn = side === 'left' ? -14 : 14;
    return (
        <Box
            sx={{
                flex: 'none',
                width: 'clamp(156px, 23%, 284px)',
                minHeight: 0,
                p: 1.25,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.75,
                [side === 'left' ? 'borderRight' : 'borderLeft']: `1px solid ${p.hudBorder}`,
                background: `radial-gradient(circle at 50% 28%, ${dark ? 'rgba(255,138,31,.2)' : 'rgba(234,106,10,.14)'} 0%, transparent 62%)`,
                '@keyframes bdFloat': {
                    '0%, 100%': { transform: `translateY(0) translateZ(40px) rotateY(${turn}deg)` },
                    '50%': { transform: `translateY(-7px) translateZ(40px) rotateY(${turn}deg)` },
                },
                '@media (prefers-reduced-motion: reduce)': { '& .bd-float': { animation: 'none !important' } },
            }}
        >
            <Box sx={{ flex: '0 0 auto', height: 'clamp(76px, 14vh, 150px)', width: '100%', display: 'flex', alignItems: 'center', justifyContent: 'center', perspective: '700px' }}>
                <Box
                    component="img"
                    src={image}
                    alt=""
                    draggable={false}
                    className="bd-float"
                    sx={{
                        maxWidth: '100%',
                        maxHeight: '100%',
                        objectFit: 'contain',
                        userSelect: 'none',
                        borderRadius: photo ? '12px' : 0,
                        // ảnh chụp có nền → mờ dần ra mép để hoà vào khối
                        ...(photo ? { maskImage: 'radial-gradient(ellipse 78% 78% at 50% 50%, #000 58%, transparent 100%)', WebkitMaskImage: 'radial-gradient(ellipse 78% 78% at 50% 50%, #000 58%, transparent 100%)' } : {}),
                        filter: 'drop-shadow(0 16px 12px rgba(0,0,0,.6)) drop-shadow(0 0 20px rgba(255,138,31,.22))',
                        transform: `translateZ(40px) rotateY(${turn}deg)`,
                        animation: 'bdFloat 6s ease-in-out infinite',
                    }}
                />
            </Box>
            <Box sx={{ textAlign: 'center', lineHeight: 1 }}>
                <Typography sx={{ fontFamily: SANS, fontWeight: 800, fontSize: 'clamp(38px, 6.4vh, 70px)', lineHeight: 1, color: p.centerBig, textShadow: p.centerBigShadow }}>{big}</Typography>
                <Typography sx={{ fontFamily: SANS, fontSize: 10.5, fontWeight: 700, letterSpacing: '.1em', textTransform: 'uppercase', color: p.muted, mt: 0.6 }}>{caption}</Typography>
            </Box>
            <Box sx={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(104px, 1fr))', gap: 0.6 }}>{children}</Box>
        </Box>
    );
}

// Cột bảng: ở màn hẹp bỏ cột thanh tỉ lệ cho đủ chỗ
const EX_COLS = { xs: 'minmax(84px,1fr) minmax(64px,1.2fr) 48px 74px 74px', xl: 'minmax(104px,1fr) minmax(120px,1.5fr) 58px 92px 92px minmax(70px,.8fr)' };
const VT_COLS = { xs: 'minmax(84px,1fr) 52px 76px 76px', xl: 'minmax(104px,1fr) 58px 92px 92px minmax(70px,.9fr)' };
const ROW = { display: 'grid', alignItems: 'center', columnGap: 1.25, px: 1.5, py: 0.5, fontFamily: SANS, fontSize: 13 } as const;
const Num = ({ children, color, bold }: { children: React.ReactNode; color?: string; bold?: boolean }) => (
    <Box component="span" sx={{ textAlign: 'right', fontVariantNumeric: 'tabular-nums', fontWeight: bold ? 800 : 500, color, whiteSpace: 'nowrap' }}>{children}</Box>
);
const Head = ({ children, right }: { children?: React.ReactNode; right?: boolean }) => (
    <Box component="span" sx={{ textAlign: right ? 'right' : 'left', whiteSpace: 'nowrap' }}>{children}</Box>
);

/** Thanh chồng: phần Đất + phần Than (+ phần khác) so với dòng lớn nhất trong bảng. */
function StackBar({ land, coal, total, max, hide }: { land: number; coal: number; total: number; max: number; hide?: boolean }) {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const w = max > 0 ? Math.max(0, Math.min(100, (total / max) * 100)) : 0;
    const known = land + coal;
    const seg = (v: number, color: string) => (total > 0 && v > 0 ? <Box sx={{ width: `${(v / total) * 100}%`, bgcolor: color }} /> : null);
    return (
        <Box sx={{ display: hide ? { xs: 'none', xl: 'block' } : 'block', height: 8, borderRadius: 4, bgcolor: p.track, overflow: 'hidden', boxShadow: 'inset 0 1px 2px rgba(0,0,0,.35)' }}>
            <Box sx={{ width: `${w}%`, height: '100%', display: 'flex', borderRadius: 4, overflow: 'hidden', boxShadow: `0 0 8px ${p.accent}55` }}>
                {known > 0 ? <>{seg(land, k.land)}{seg(coal, k.coal)}{seg(Math.max(0, total - known), p.accent)}</> : <Box sx={{ width: '100%', bgcolor: p.accent, opacity: 0.8 }} />}
            </Box>
        </Box>
    );
}

const Legend = () => {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    return (
        <Box component="span" sx={{ display: 'inline-flex', gap: 1.25, alignItems: 'center' }}>
            <Box component="span" sx={{ color: k.land, fontWeight: 700 }}>● Đất (m³)</Box>
            <Box component="span" sx={{ color: k.coal, fontWeight: 700 }}>● Than (tấn)</Box>
        </Box>
    );
};

const ScrollBody = ({ children }: { children: React.ReactNode }) => (
    <Box sx={{ overflowY: 'auto', flex: 1, minHeight: 0, minWidth: 0, pb: 0.5 }}>{children}</Box>
);

const headRow = (p: Palette, cols: object) => ({ ...ROW, gridTemplateColumns: cols, color: p.muted, fontSize: 11, fontWeight: 700, letterSpacing: '.05em', textTransform: 'uppercase', position: 'sticky', top: 0, zIndex: 1, background: p.mode === 'dark' ? 'rgba(14,11,9,.96)' : 'rgba(244,247,250,.97)', borderBottom: `1px solid ${p.hudBorder}` } as const);

/** Khối 1: có bao nhiêu máy xúc; mỗi máy xúc ở đâu, cho bao nhiêu xe vận tải, sản lượng Đất / Than. */
export function ExcavatorPanel({ rows, land, coal }: { rows: BoardExcavator[]; land: Output; coal: Output }) {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const max = Math.max(0, ...rows.map((e) => e.cubicMeter));
    const running = rows.filter((e) => excavatorState(e) === 'running').length;
    return (
        <Box sx={slabSx(p, 'rotateY(2.4deg)', 'right center')}>
            <SlabHeader title="Máy xúc" right={<Legend />} />
            <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
                <Rail side="left" image={IMG.excavator} photo big={String(rows.length)} caption={`máy xúc · ${running} đang chạy`}>
                    <Tile color={k.land} label="Đất" value={landText(land)} sub={`${fmt(land.trips, 0)} chuyến`} />
                    <Tile color={k.coal} label="Than" value={coalText(coal)} sub={`${fmt(coal.trips, 0)} chuyến`} />
                </Rail>
                <ScrollBody>
                    <Box sx={headRow(p, EX_COLS)}>
                        <Head>Máy xúc</Head><Head>Xúc / Đổ</Head><Head right>Số xe VT</Head><Head right>Đất</Head><Head right>Than</Head>
                        <Box component="span" sx={{ display: { xs: 'none', xl: 'block' } }} />
                    </Box>
                    {rows.map((e) => (
                        <Box key={e.id} sx={{ ...ROW, gridTemplateColumns: EX_COLS, color: p.ink, borderBottom: `1px solid ${p.mode === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(15,23,42,.05)'}`, '&:hover': { bgcolor: p.track } }}>
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.75, minWidth: 0 }}>
                                <Box sx={{ width: 8, height: 8, borderRadius: '50%', flex: 'none', bgcolor: excavatorState(e) === 'running' ? p.order[1] : p.order[0], boxShadow: excavatorState(e) === 'running' ? `0 0 8px ${p.order[1]}` : 'none' }} />
                                <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 800 }} title={e.model || undefined}>
                                    {e.code}{e.model && <Box component="span" sx={{ fontWeight: 400, color: p.muted, ml: 0.75, fontSize: 12 }}>{e.model}</Box>}
                                </Typography>
                            </Box>
                            <Box sx={{ minWidth: 0, lineHeight: 1.25, fontSize: 12 }}>
                                {e.fromLocations && e.fromLocations.length > 0 && <Typography noWrap sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.soft }} title={e.fromLocations.join(', ')}>Xúc: {e.fromLocations.join(', ')}</Typography>}
                                <Typography noWrap sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.muted }} title={e.locations.join(', ') || undefined}>Đổ: {e.locations.length ? e.locations.join(', ') : '—'}</Typography>
                            </Box>
                            <Num bold>{e.vehicleCount}</Num>
                            <Num color={k.land} bold>{landText(e.land)}</Num>
                            <Num color={k.coal} bold>{coalText(e.coal)}</Num>
                            <StackBar land={e.land?.cubicMeter ?? 0} coal={e.coal?.cubicMeter ?? 0} total={e.cubicMeter} max={max} hide />
                        </Box>
                    ))}
                </ScrollBody>
            </Box>
        </Box>
    );
}

/** Khối 2: tổng số xe vận tải; mỗi chủng loại bao nhiêu con, chở bao nhiêu Đất / Than. */
export function VehiclePanel({ rows, total, active, trips }: { rows: VehicleTypeRow[]; total: number; active: number; trips: number }) {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const max = Math.max(0, ...rows.map((r) => r.cubicMeter));
    return (
        <Box sx={slabSx(p, 'rotateY(-2.4deg)', 'left center')}>
            <SlabHeader title="Xe vận tải" right={<Legend />} />
            <Box sx={{ display: 'flex', flex: 1, minHeight: 0 }}>
                <ScrollBody>
                    <Box sx={headRow(p, VT_COLS)}>
                        <Head>Chủng loại xe</Head><Head right>Số lượng</Head><Head right>Đất</Head><Head right>Than</Head>
                        <Box component="span" sx={{ display: { xs: 'none', xl: 'block' } }} />
                    </Box>
                    {rows.map((r) => (
                        <Box key={r.model} sx={{ ...ROW, py: 1, fontSize: 14, gridTemplateColumns: VT_COLS, color: p.ink, borderBottom: `1px solid ${p.mode === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(15,23,42,.05)'}`, '&:hover': { bgcolor: p.track } }}>
                            <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', fontWeight: 800 }}>{r.model}</Typography>
                            <Num bold>{r.count}</Num>
                            <Num color={k.land} bold>{landText(r.land)}</Num>
                            <Num color={k.coal} bold>{coalText(r.coal)}</Num>
                            <StackBar land={r.land.cubicMeter} coal={r.coal.cubicMeter} total={r.cubicMeter} max={max} hide />
                        </Box>
                    ))}
                </ScrollBody>
                <Rail side="right" image={IMG.truck} photo big={String(total)} caption={`xe vận tải · ${active} đang chạy`}>
                    <Tile color={p.accent} label="Chuyến trong ngày" value={fmt(trips, 0)} sub={`${rows.length} chủng loại`} />
                </Rail>
            </Box>
        </Box>
    );
}

/** Khối 3: một đơn vị phân xưởng — bao nhiêu máy; rê chuột vào máy để xem máy đó đang xúc cho những xe nào. */
export function UnitPanel({ group }: { group: UnitGroup<BoardExcavator> }) {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const vehicles = new Set(group.excavators.flatMap((e) => e.vehicles.map((v) => v.id))).size;
    const running = group.excavators.filter((e) => excavatorState(e) === 'running').length;
    const land = group.excavators.reduce((s, e) => s + (e.land?.cubicMeter ?? 0), 0);
    const coalTon = group.excavators.reduce((s, e) => s + (e.coal?.ton ?? 0), 0);
    const coalM3 = group.excavators.reduce((s, e) => s + (e.coal?.cubicMeter ?? 0), 0);
    const hasKinds = group.excavators.some((e) => e.land || e.coal);
    return (
        <Box sx={slabSx(p, 'rotateX(1.8deg)', 'center top')}>
            <SlabHeader
                title={group.label}
                right={
                    <>
                        <b style={{ color: p.ink }}>{group.excavators.length}</b> máy · <b style={{ color: p.order[1] }}>{running}</b> chạy · <b style={{ color: p.ink }}>{vehicles}</b> xe VT
                    </>
                }
            />
            {hasKinds && (
                <Box sx={{ display: 'flex', gap: 2, px: 1.5, py: 0.5, fontFamily: SANS, fontSize: 12.5, fontWeight: 700, borderBottom: `1px solid ${p.hudBorder}` }}>
                    <Box component="span" sx={{ color: k.land }}>Đất {fmt(land, 0)} m³</Box>
                    <Box component="span" sx={{ color: k.coal }}>Than {coalTon > 0 ? `${fmt(coalTon, 0)} tấn` : `${fmt(coalM3, 0)} m³`}</Box>
                </Box>
            )}
            <ScrollBody>
                {group.excavators.map((e) => {
                    const on = excavatorState(e) === 'running';
                    return (
                        <Tooltip
                            key={e.id}
                            placement="right-start"
                            enterDelay={120}
                            enterTouchDelay={0}
                            leaveTouchDelay={6000}
                            componentsProps={{ tooltip: { sx: { bgcolor: 'transparent', p: 0, m: 0, maxWidth: 'none' } } }}
                            title={<Box sx={{ width: 480, maxWidth: '92vw' }}><ExcavatorCard e={e} /></Box>}
                        >
                            <Box sx={{ display: 'flex', alignItems: 'center', gap: 0.9, px: 1.5, py: 0.55, fontFamily: SANS, fontSize: 13, color: p.ink, cursor: 'default', borderBottom: `1px solid ${p.mode === 'dark' ? 'rgba(255,255,255,.04)' : 'rgba(15,23,42,.05)'}`, '&:hover': { bgcolor: p.track } }}>
                                <Box title={on ? 'Đang chạy' : 'Chưa chạy'} sx={{ width: 9, height: 9, borderRadius: '50%', flex: 'none', bgcolor: on ? p.order[1] : p.order[0], boxShadow: on ? `0 0 8px ${p.order[1]}` : 'none' }} />
                                <Box component="span" sx={{ fontWeight: 800, whiteSpace: 'nowrap' }}>{e.department?.code ? `${e.department.code} – ` : ''}{e.code}</Box>
                                <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 12, color: p.muted, flex: 1, minWidth: 0 }}>{e.model}</Typography>
                                <Box component="span" sx={{ color: p.soft, fontSize: 12, whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{e.activeCount}/{e.vehicleCount} xe VT</Box>
                                <Box component="span" sx={{ fontWeight: 800, minWidth: 66, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>{fmt(e.cubicMeter, 0)} m³</Box>
                            </Box>
                        </Tooltip>
                    );
                })}
            </ScrollBody>
        </Box>
    );
}
