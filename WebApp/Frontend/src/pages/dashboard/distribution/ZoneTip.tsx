// MODULE 5a/5 — Hộp chi tiết khi rê chuột vào một khu (nền sáng cả ở chế độ tối nên dùng màu của LIGHT).
import { Box } from '@mui/material';
import { MONO, STATUS } from '../overviewShared';
import { LIGHT, statusWith } from '../overviewTheme';
import type { ZoneStat } from './layout';

const so = (n: number) => n.toLocaleString('vi-VN');

export default function ZoneTip({ zone, x, y, w, h }: { zone: ZoneStat; x: number; y: number; w: number; h: number }) {
    const st = statusWith(STATUS, LIGHT);
    const tong = Math.max(1, zone.total);
    const maxType = Math.max(1, ...zone.types.map((t) => t.n));
    const W = 300;
    const left = Math.min(Math.max(8, x + 16), Math.max(8, w - W - 8));
    const top = Math.min(Math.max(8, y + 16), Math.max(8, h - 270));
    return (
        <Box
            sx={{
                position: 'absolute',
                left,
                top,
                width: W,
                zIndex: 20,
                bgcolor: 'rgba(255,255,255,.97)',
                border: `2px solid ${zone.def.mau}`,
                borderRadius: '10px',
                boxShadow: '0 8px 28px rgba(0,0,0,.45)',
                p: '9px 12px',
                fontSize: 12.5,
                fontFamily: MONO,
                color: '#1e2f3b',
                pointerEvents: 'none',
            }}
        >
            <Box sx={{ fontWeight: 700, fontSize: 14, display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                <span>{zone.def.ten}</span>
                <span style={{ color: '#0b5cc2' }}>{so(zone.total)} thiết bị</span>
            </Box>
            <Box sx={{ opacity: 0.7, mb: 0.75 }}>{zone.depts.length} đơn vị</Box>
            <Box sx={{ display: 'flex', height: 8, borderRadius: '4px', overflow: 'hidden', bgcolor: '#e5ebf2', mb: 0.5 }}>
                {st.map((s) => (
                    <span key={s.key} style={{ width: `${(zone.totals[s.key] / tong) * 100}%`, background: s.color }} />
                ))}
            </Box>
            <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 1.5, mb: 0.75, fontWeight: 700 }}>
                {st.map((s) => (
                    <span key={s.key} style={{ color: s.color }}>
                        ● {s.short} {so(zone.totals[s.key])}
                    </span>
                ))}
            </Box>
            {zone.types.length > 0 && (
                <>
                    <Box sx={{ fontWeight: 700, fontSize: 11.5, mt: 0.5, mb: '2px', opacity: 0.75 }}>LOẠI THIẾT BỊ</Box>
                    {zone.types.slice(0, 5).map((t) => (
                        <Box key={t.name} sx={{ display: 'grid', gridTemplateColumns: '1fr 34px', gap: 0.75, alignItems: 'center', mb: '2px' }}>
                            <div>
                                <div style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{t.name}</div>
                                <div style={{ height: 4, borderRadius: 2, background: '#e5ebf2' }}>
                                    <div style={{ height: 4, borderRadius: 2, width: `${(t.n / maxType) * 100}%`, background: zone.def.mau }} />
                                </div>
                            </div>
                            <b style={{ textAlign: 'right' }}>{so(t.n)}</b>
                        </Box>
                    ))}
                    {zone.types.length > 5 && <div style={{ opacity: 0.6 }}>… và {zone.types.length - 5} loại khác</div>}
                </>
            )}
            {zone.depts.length > 0 && (
                <>
                    <Box sx={{ fontWeight: 700, fontSize: 11.5, mt: 0.75, mb: '2px', opacity: 0.75 }}>ĐƠN VỊ (hoạt động / tổng)</Box>
                    {zone.depts.map((d) => (
                        <Box key={d.name} sx={{ display: 'flex', justifyContent: 'space-between', gap: 1 }}>
                            <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>{d.name}</span>
                            <span>
                                <span style={{ color: st[1].color }}>{d.totals[st[1].key]}</span>
                                <span style={{ opacity: 0.45 }}> / </span>
                                <b>{so(d.total)}</b>
                            </span>
                        </Box>
                    ))}
                </>
            )}
        </Box>
    );
}
