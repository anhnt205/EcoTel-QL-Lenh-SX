// Bản đồ Digital Twin: ảnh mỏ + thiết bị chuyển động tượng trưng (chưa có GPS) + thanh trạng thái dưới ảnh. Bấm thiết bị để xem thông tin ở bảng bên phải.
//  - xe tải hoạt động chạy quanh moong; xe được máy xúc phục vụ thì đứng cạnh máy xúc đó;
//  - máy xúc hoạt động: cần xúc lên xuống; máy khoan hoạt động: cần khoan thụt lên xuống; máy gạt hoạt động: rung nhẹ;
//  - thiết bị không hoạt động: chấm màu ở bãi đỗ cạnh xưởng.
// Người dùng bật "giảm chuyển động" của hệ điều hành → mọi thứ đứng yên.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { MONO, STATUS } from '../overviewShared';
import { StatusDeviceEnum } from '../../../enums';
import { pointOnRoute, ROUTE_PATH, TWIN_H, TWIN_IMG, TWIN_W } from './twinLayout';
import { planTwin, TwinItem } from './twinPlan';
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
const LAP_S = 90; // một vòng quanh moong của xe tải (giây)
const EDGE = '#0b1118';

/** Người dùng đã bật "giảm chuyển động" (Windows: Hiệu ứng động tắt). */
function usePrefersReducedMotion() {
    const [reduce, setReduce] = useState(() => typeof window !== 'undefined' && !!window.matchMedia?.('(prefers-reduced-motion: reduce)').matches);
    useEffect(() => {
        const mq = window.matchMedia?.('(prefers-reduced-motion: reduce)');
        if (!mq) return;
        const on = () => setReduce(mq.matches);
        mq.addEventListener?.('change', on);
        return () => mq.removeEventListener?.('change', on);
    }, []);
    return reduce;
}

/** Biểu tượng nhỏ vẽ theo px màn hình, tâm ở (0,0). `anim`: có chuyển động hay không; `ph`: pha lệch 0..1 để các máy không cử động đồng loạt. */
function TruckIcon({ color }: { color: string }) {
    return (
        <g>
            <rect x={-7.5} y={-4.5} width={9.5} height={7.5} rx={1.3} fill={color} stroke={EDGE} strokeWidth={1} />
            <rect x={2.5} y={-3} width={5} height={6} rx={1.1} fill={color} stroke={EDGE} strokeWidth={1} />
            <circle cx={-4.2} cy={4} r={1.7} fill="#111827" stroke="#e5e7eb" strokeWidth={0.4} />
            <circle cx={4.6} cy={4} r={1.7} fill="#111827" stroke="#e5e7eb" strokeWidth={0.4} />
        </g>
    );
}

function ExcavatorIcon({ color, anim, ph }: { color: string; anim: boolean; ph: number }) {
    return (
        <g>
            <rect x={-9} y={1} width={17} height={4} rx={2} fill="#1f2937" stroke="#e5e7eb" strokeWidth={0.4} />
            <rect x={-7} y={-5} width={10} height={6.5} rx={1.5} fill={color} stroke={EDGE} strokeWidth={1} />
            <g transform="translate(2 -3)">
                <g>
                    {anim && <animateTransform attributeName="transform" type="rotate" values="-22 0 0;20 0 0;-22 0 0" dur="1.8s" begin={`-${(ph * 1.8).toFixed(2)}s`} repeatCount="indefinite" />}
                    <polyline points="0,0 7,-6 12,-1" fill="none" stroke={color} strokeWidth={2.6} strokeLinecap="round" strokeLinejoin="round" />
                    <polyline points="0,0 7,-6 12,-1" fill="none" stroke={EDGE} strokeWidth={0.6} strokeLinecap="round" strokeLinejoin="round" />
                    <path d="M12 -1 l3.2 3.4 l-5.4 0.6 z" fill={color} stroke={EDGE} strokeWidth={0.8} />
                </g>
            </g>
        </g>
    );
}

function DrillIcon({ color, anim, ph }: { color: string; anim: boolean; ph: number }) {
    return (
        <g>
            <rect x={-7} y={3} width={14} height={3.2} rx={1.2} fill="#1f2937" stroke="#e5e7eb" strokeWidth={0.4} />
            <path d="M-5.5 3 L0 -13 L5.5 3" fill="none" stroke={color} strokeWidth={1.9} strokeLinejoin="round" />
            <g>
                {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 6.5;0 0" dur="1.1s" begin={`-${(ph * 1.1).toFixed(2)}s`} repeatCount="indefinite" />}
                <rect x={-1.1} y={-14} width={2.2} height={11} rx={0.6} fill="#e5e7eb" stroke={EDGE} strokeWidth={0.4} />
                <path d="M-2.6 -3 L2.6 -3 L0 1.2 Z" fill="#ffffff" stroke={EDGE} strokeWidth={0.5} />
            </g>
        </g>
    );
}

function DozerIcon({ color, anim, ph }: { color: string; anim: boolean; ph: number }) {
    return (
        <g>
            {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0.9 0.5;0 0;-0.9 -0.5;0 0" dur="0.4s" begin={`-${(ph * 0.4).toFixed(2)}s`} repeatCount="indefinite" />}
            <rect x={-8.5} y={2.2} width={16} height={3.2} rx={1.5} fill="#1f2937" stroke="#e5e7eb" strokeWidth={0.4} />
            <rect x={-7} y={-3.5} width={11.5} height={6.5} rx={1.4} fill={color} stroke={EDGE} strokeWidth={1} />
            <rect x={5} y={-4.5} width={3} height={9.5} rx={0.8} fill="#e5e7eb" stroke={EDGE} strokeWidth={0.6} />
        </g>
    );
}

/** Thân biểu tượng của một mục theo loại + nhóm thiết bị. */
function Body({ it, anim }: { it: TwinItem; anim: boolean }) {
    const color = twinColor(it.d.deviceStatus);
    const ph = (it.d.id.charCodeAt(it.d.id.length - 1) % 10) / 10;
    if (it.kind === 'idle') return <circle r={DOT_PX * 0.8} fill={color} stroke="rgba(6,12,20,.85)" strokeWidth={1.4} />;
    switch (it.d.group) {
        case 'truck':
            return <TruckIcon color={color} />;
        case 'excavator':
            return <ExcavatorIcon color={color} anim={anim} ph={ph} />;
        case 'drill':
            return <DrillIcon color={color} anim={anim} ph={ph} />;
        default:
            return <DozerIcon color={color} anim={anim} ph={ph} />;
    }
}

/** Vòng nhấp nháy + nhãn của thiết bị đang chọn (đi theo thiết bị kể cả khi nó chạy). */
function Selection({ d }: { d: TwinItem['d'] }) {
    const color = twinColor(d.deviceStatus);
    const text = deviceTitle(d);
    const w = text.length * 7.4 + 16;
    return (
        <g pointerEvents="none">
            <circle r={13} fill="none" stroke={color} strokeWidth={1.8} opacity={0.9}>
                <animate attributeName="r" values="10;19" dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values=".95;0" dur="1.6s" repeatCount="indefinite" />
            </circle>
            <circle r={11} fill="none" stroke="#fff" strokeWidth={1.8} />
            <g transform={`translate(${-w / 2} -42)`}>
                <rect width={w} height={20} rx={5} fill="rgba(6,20,40,.92)" stroke="#38bdf8" strokeWidth={1.4} />
                <text x={w / 2} y={14} fill="#fff" fontSize={12} fontWeight="700" textAnchor="middle">
                    {text}
                </text>
            </g>
        </g>
    );
}

export default function TwinMap({ twin }: { twin: TwinState }) {
    const box = useRef<HTMLDivElement>(null);
    const [scale, setScale] = useState(0.6); // px màn hình / px ảnh
    const reduce = usePrefersReducedMotion();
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

    const { all, onMap, selected, select } = twin;
    const items = useMemo(() => planTwin(all, onMap), [all, onMap]);
    const k = 1 / scale; // đổi px màn hình → px ảnh
    const selId = selected?.id;

    // Thứ tự vẽ: thiết bị đứng yên / chấm trước, xe chạy sau cùng để không bị che
    const ordered = useMemo(() => {
        const rank = (i: TwinItem) => (i.kind === 'idle' ? 0 : i.kind === 'work' ? 1 : i.kind === 'beside' ? 2 : 3);
        return [...items].sort((a, b) => rank(a) - rank(b));
    }, [items]);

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

                {/* Đường nối máy xúc → xe đang được xúc */}
                {ordered.map((it) =>
                    it.kind === 'beside' && it.link ? (
                        <line key={`l-${it.d.id}`} x1={it.link.x} y1={it.link.y} x2={it.at.x} y2={it.at.y} stroke="#38bdf8" strokeOpacity={0.75} strokeWidth={1.2 * k} strokeDasharray={`${3 * k} ${3 * k}`} pointerEvents="none" />
                    ) : null,
                )}

                {ordered.map((it) => {
                    const { d } = it;
                    const sel = d.id === selId;
                    const anim = !reduce;
                    const title = (
                        <title>{`${deviceTitle(d)}${d.department ? ` · ${d.department.code}` : ''}`}</title>
                    );
                    const inner = (
                        <g transform={`scale(${k})`}>
                            <circle r={DOT_PX + 5} fill="transparent" />
                            <Body it={it} anim={anim} />
                            {sel && <Selection d={d} />}
                        </g>
                    );
                    if (it.kind === 'run' && anim) {
                        // Chạy quanh moong: pha khởi đầu = vị trí tạm của xe, begin âm → mọi xe đã ở giữa vòng ngay khi mở màn hình
                        return (
                            <g key={d.id} onClick={() => select(d.id)} style={{ cursor: 'pointer' }}>
                                {title}
                                <animateMotion path={ROUTE_PATH} dur={`${LAP_S}s`} begin={`-${(it.t * LAP_S).toFixed(2)}s`} repeatCount="indefinite" />
                                {inner}
                            </g>
                        );
                    }
                    const at = it.kind === 'run' ? pointOnRoute(it.t) : it.at; // giảm chuyển động: xe đứng yên trên đường
                    return (
                        <g key={d.id} transform={`translate(${at.x} ${at.y})`} onClick={() => select(d.id)} style={{ cursor: 'pointer' }}>
                            {title}
                            {inner}
                        </g>
                    );
                })}
            </svg>

            <Legend twin={twin} />
        </Box>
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
                Ảnh địa hình tham khảo · vị trí và chuyển động mang tính tượng trưng, chưa có GPS
            </Typography>
        </Box>
    );
}
