// Thẻ chi tiết một máy xúc (hiện khi rê chuột vào máy trong bảng đơn vị): máy này đang xúc ở đâu, đổ ở đâu, phục vụ những xe
// vận tải nào (mã, kiểu, đơn vị, chuyến, m³) và sản lượng Đất / Than.
import React from 'react';
import { Box, Typography } from '@mui/material';
import { hudPanelSx, useOverviewTheme } from './overviewTheme';
import { BoardExcavator, coalText, fmt, kindColors, landText, SANS } from './boardTypes';

export function StatusDot({ status }: { status: string | null }) {
    const { p } = useOverviewTheme();
    const color = status === 'in_progress' ? p.order[1] : status === 'pending' ? p.order[2] : status === 'warning' ? p.order[3] : p.order[0];
    const label = status === 'in_progress' ? 'Đang chạy' : status === 'pending' ? 'Chưa nhận lệnh' : status === 'warning' ? 'Lỗi' : status === 'completed' ? 'Đã hoàn thành' : '';
    return <Box title={label} sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: color, flex: 'none' }} />;
}

const shortList = (list: string[], n = 2) => (list.length > n ? `${list.slice(0, n).join(', ')} +${list.length - n}` : list.join(', '));

/** full: dùng làm ngăn chi tiết bên phải khi khối mở toàn màn hình (lấp kín chiều cao, không giới hạn 340px). */
export function ExcavatorCard({ e, full }: { e: BoardExcavator; full?: boolean }) {
    const { p } = useOverviewTheme();
    const k = kindColors(p);
    const dump = shortList(e.locations);
    const dig = shortList(e.fromLocations ?? []);
    return (
        <Box sx={{ ...hudPanelSx(p), bgcolor: p.panelBg, overflow: 'hidden', display: 'flex', flexDirection: 'column', minWidth: 0, ...(full ? { flex: 1, minHeight: 0 } : { maxHeight: 340, boxShadow: `0 18px 40px rgba(0,0,0,.55), 0 0 0 1px ${p.cardBorder}` }) }}>
            {/* Đầu thẻ: đơn vị – mã máy xúc, xúc ở đâu → đổ ở đâu, tổng số xe vận tải */}
            <Box sx={{ display: 'flex', alignItems: 'center', gap: 1, px: 1.25, py: 0.75, borderBottom: `2px solid ${p.accent}`, bgcolor: p.cardSolid, flex: 'none' }}>
                <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 14, color: p.ink, whiteSpace: 'nowrap' }}>
                    {e.department?.code ? `${e.department.code} – ` : ''}{e.code}
                </Typography>
                <Typography noWrap title={[...(e.fromLocations ?? []), ...e.locations].join(', ')} sx={{ fontFamily: SANS, fontSize: 12, color: p.soft, flex: 1, minWidth: 0 }}>
                    {dig && <>Xúc: {dig}</>}{dig && dump && ' '}{dump && <>→ Đổ: {dump}</>}
                </Typography>
                <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 13, color: p.accent, whiteSpace: 'nowrap' }}>
                    ⇒ {e.vehicleCount} xe VT
                </Typography>
            </Box>
            <Box sx={{ display: 'flex', minHeight: 0, flex: 1 }}>
                {/* Danh sách xe vận tải đang phục vụ */}
                <Box sx={{ flex: 1, minWidth: 0, overflowY: 'auto', py: 0.5 }}>
                    {e.vehicles.length === 0 && (
                        <Typography sx={{ fontFamily: SANS, fontSize: 12.5, color: p.muted, px: 1.25, py: 1 }}>
                            {e.selfActive ? 'Máy đang làm việc theo lệnh, không phục vụ xe vận tải nào.' : 'Hôm nay máy chưa có lệnh gắn xe vận tải.'}
                        </Typography>
                    )}
                    {e.vehicles.map((v) => (
                        <Box key={v.id} sx={{ display: 'flex', alignItems: 'center', gap: 0.75, px: 1.25, py: 0.25, fontFamily: SANS, fontSize: 12.5, color: p.ink }}>
                            <StatusDot status={v.status} />
                            <Box component="span" sx={{ fontWeight: 700, minWidth: 44 }}>{v.code}</Box>
                            <Typography noWrap component="span" sx={{ fontFamily: 'inherit', fontSize: 'inherit', color: p.soft, flex: 1, minWidth: 0 }} title={v.vehicleNumber || undefined}>
                                {v.model}{v.department?.code ? ` – ${v.department.code}` : ''}
                            </Typography>
                            {v.trips > 0 && (
                                <Box component="span" sx={{ color: p.muted, fontSize: 11, whiteSpace: 'nowrap' }}>
                                    {v.trips} ch · {fmt(v.cubicMeter, 0)} m³
                                </Box>
                            )}
                        </Box>
                    ))}
                </Box>
                {/* Sản lượng */}
                <Box sx={{ flex: 'none', minWidth: 140, borderLeft: `1px solid ${p.hudBorder}`, px: 1.25, py: 1, display: 'flex', flexDirection: 'column', justifyContent: 'center', alignItems: 'flex-end', gap: 0.25 }}>
                    <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 24, lineHeight: 1.1, color: p.ink }}>
                        {fmt(e.cubicMeter, 0)}
                        <Box component="span" sx={{ fontSize: 13, ml: 0.5, color: p.muted }}>m³</Box>
                    </Typography>
                    {e.ton > 0 && (
                        <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 14, color: p.ink }}>
                            {fmt(e.ton, 0)} <Box component="span" sx={{ fontSize: 11, color: p.muted }}>tấn</Box>
                        </Typography>
                    )}
                    {(e.land || e.coal) && (
                        <>
                            <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 12.5, color: k.land }}>Đất {landText(e.land)}</Typography>
                            <Typography sx={{ fontFamily: SANS, fontWeight: 700, fontSize: 12.5, color: k.coal }}>Than {coalText(e.coal)}</Typography>
                        </>
                    )}
                    <Typography sx={{ fontFamily: SANS, fontSize: 11.5, color: p.muted }}>{e.trips} chuyến</Typography>
                    <Typography sx={{ fontFamily: SANS, fontSize: 11, color: p.muted }}>{e.activeCount}/{e.vehicleCount} xe đang chạy</Typography>
                </Box>
            </Box>
        </Box>
    );
}
