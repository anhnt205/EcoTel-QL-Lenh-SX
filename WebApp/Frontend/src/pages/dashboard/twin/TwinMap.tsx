// Bản đồ Digital Twin: ảnh mỏ + chấm thiết bị (xếp tạm, chưa có GPS) + thanh trạng thái dưới ảnh. Bấm chấm để xem thông tin ở bảng bên phải.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { MONO, STATUS } from '../overviewShared';
import { StatusDeviceEnum } from '../../../enums';
import { placeDevice, TWIN_H, TWIN_IMG, TWIN_W } from './twinLayout';
import { deviceTitle } from './twinTypes';
import type { TwinState } from './useTwin';

/** Màu theo mockup Digital Twin: hoạt động xanh lá, cảnh báo (SC;BD) vàng, dừng xám. Chấm nằm trên ảnh tối nên dùng chung ở cả hai nền. */
export const TWIN_STATUS_COLOR: Record<string, string> = {
    [StatusDeviceEnum.IN_USE]: '#22c55e',
    [StatusDeviceEnum.MAINTENANCE]: '#facc15',
    [StatusDeviceEnum.AVAILABLE]: '#9ca3af',
    [StatusDeviceEnum.RETIRED]: '#4b5563',
};
export const twinColor = (status: string) => TWIN_STATUS_COLOR[status] ?? '#9ca3af';

const DOT_PX = 6; // bán kính chấm trên màn hình (px) — giữ cố định dù ảnh co giãn

export default function TwinMap({ twin }: { twin: TwinState }) {
    const box = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0.6); // px màn hình / px ảnh
    useEffect(() => {
        const el = box.current;
        if (!el) return;
        const ro = new ResizeObserver(() => {
            const r = el.getBoundingClientRect();
            if (r.width > 0 && r.height > 0) setScale(Math.min(r.width / TWIN_W, r.height / TWIN_H));
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const { visible, selected, select, group } = twin;
    const dots = useMemo(
        () => visible.map((d) => ({ d, at: placeDevice(d.id, group, d.deviceStatus === StatusDeviceEnum.IN_USE) })),
        [visible, group],
    );
    const k = 1 / scale; // đổi px màn hình → px ảnh
    const sel = selected ? { d: selected, at: placeDevice(selected.id, group, selected.deviceStatus === StatusDeviceEnum.IN_USE) } : null;

    return (
        <Box ref={box} sx={{ position: 'absolute', inset: 0, overflow: 'hidden', bgcolor: '#0b1118' }}>
            {/* Hai bên ảnh: chính ảnh đó làm mờ cho kín khung */}
            <img
                src={TWIN_IMG}
                alt=""
                aria-hidden
                draggable={false}
                style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover', filter: 'blur(14px) saturate(1.1) brightness(.8)', pointerEvents: 'none' }}
            />
            <svg viewBox={`0 0 ${TWIN_W} ${TWIN_H}`} preserveAspectRatio="xMidYMid meet" style={{ position: 'absolute', inset: 0, width: '100%', height: '100%' }} fontFamily={MONO}>
                <image href={TWIN_IMG} x="0" y="0" width={TWIN_W} height={TWIN_H} />
                {dots.map(({ d, at }) => {
                    if (selected && d.id === selected.id) return null; // vẽ sau cùng để nằm trên
                    return (
                        <g key={d.id} onClick={() => select(d.id)} style={{ cursor: 'pointer' }}>
                            <title>{`${deviceTitle(d)}${d.department ? ` · ${d.department.code}` : ''}`}</title>
                            <circle cx={at.x} cy={at.y} r={(DOT_PX + 5) * k} fill="transparent" />
                            <circle cx={at.x} cy={at.y} r={DOT_PX * 0.8 * k} fill={twinColor(d.deviceStatus)} stroke="rgba(6,12,20,.85)" strokeWidth={1.4 * k} />
                        </g>
                    );
                })}
                {sel && (
                    <g onClick={() => select(sel.d.id)} style={{ cursor: 'pointer' }}>
                        <circle cx={sel.at.x} cy={sel.at.y} r={DOT_PX * 2.4 * k} fill="none" stroke={twinColor(sel.d.deviceStatus)} strokeWidth={1.6 * k} opacity=".85">
                            <animate attributeName="r" values={`${DOT_PX * 1.6 * k};${DOT_PX * 2.8 * k}`} dur="1.6s" repeatCount="indefinite" />
                            <animate attributeName="opacity" values=".9;0" dur="1.6s" repeatCount="indefinite" />
                        </circle>
                        <circle cx={sel.at.x} cy={sel.at.y} r={DOT_PX * 1.25 * k} fill={twinColor(sel.d.deviceStatus)} stroke="#fff" strokeWidth={2 * k} />
                        <Tag x={sel.at.x} y={sel.at.y - DOT_PX * 2.2 * k} text={deviceTitle(sel.d)} k={k} />
                    </g>
                )}
            </svg>

            <Legend twin={twin} />
        </Box>
    );
}

/** Nhãn nổi trên thiết bị đang chọn (biển số / mã). Rộng theo số ký tự vì SVG không tự đo chữ. */
function Tag({ x, y, text, k }: { x: number; y: number; text: string; k: number }) {
    const fs = 12 * k;
    const w = (text.length * 7.4 + 16) * k;
    const h = 20 * k;
    return (
        <g transform={`translate(${x - w / 2} ${y - h})`}>
            <rect width={w} height={h} rx={5 * k} fill="rgba(6,20,40,.92)" stroke="#38bdf8" strokeWidth={1.4 * k} />
            <text x={w / 2} y={h / 2 + fs * 0.35} fill="#fff" fontSize={fs} fontWeight="700" textAnchor="middle">
                {text}
            </text>
        </g>
    );
}

/** Thanh trạng thái dưới ảnh: bấm để ẩn/hiện từng trạng thái; ghi chú vị trí tạm. */
function Legend({ twin }: { twin: TwinState }) {
    const { statuses, toggleStatus, statusCounts } = twin;
    return (
        <Box
            sx={{
                position: 'absolute',
                left: '50%',
                bottom: 6,
                transform: 'translateX(-50%)',
                zIndex: 1,
                display: 'flex',
                flexDirection: 'column',
                alignItems: 'center',
                gap: 0.25,
                maxWidth: 'calc(100% - 16px)',
            }}
        >
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 0.75, px: 1, py: 0.5, borderRadius: '8px', bgcolor: 'rgba(6,16,28,.82)', border: '1px solid rgba(56,189,248,.35)' }}>
                {STATUS.map((s) => {
                    const on = statuses.includes(s.key);
                    return (
                        <Box
                            key={s.key}
                            role="button"
                            aria-pressed={on}
                            onClick={() => toggleStatus(s.key)}
                            title={on ? `Ẩn ${s.label}` : `Hiện ${s.label}`}
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.6, cursor: 'pointer', px: 0.75, borderRadius: '5px', opacity: on ? 1 : 0.45, '&:hover': { bgcolor: 'rgba(255,255,255,.1)' } }}
                        >
                            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: twinColor(s.key) }} />
                            <Typography sx={{ fontFamily: MONO, fontSize: 12, color: '#e5e7eb', whiteSpace: 'nowrap' }}>
                                {s.short} <b>{statusCounts[s.key] || 0}</b>
                            </Typography>
                        </Box>
                    );
                })}
            </Box>
            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', textAlign: 'center' }}>
                Ảnh địa hình tham khảo · vị trí chấm tạm thời, chưa có GPS
            </Typography>
        </Box>
    );
}
