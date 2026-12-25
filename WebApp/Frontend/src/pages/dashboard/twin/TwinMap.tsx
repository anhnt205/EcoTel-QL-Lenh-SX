// Bản đồ Digital Twin: ảnh mỏ + hình xe/máy chuyển động tượng trưng (chưa có GPS) + thanh trạng thái dưới ảnh. Bấm vào xe/máy để xem thông tin chi tiết ở sidebar phải.
//  - xe tải hoạt động chạy quanh moong; xe được máy xúc phục vụ thì chu kỳ: đứng cạnh máy xúc (được xúc) → chạy một vòng → quay lại;
//  - máy xúc hoạt động: cần xúc lên xuống; máy khoan hoạt động: cần khoan thụt lên xuống; máy gạt hoạt động: rung nhẹ;
//  - thiết bị không hoạt động: hình xe đứng ở bãi đỗ cạnh xưởng, mờ hơn.
// Màu thân xe luôn là vàng của hãng; TRẠNG THÁI thể hiện bằng vạch màu dưới xe (xanh = hoạt động, vàng = SC;BD, xám = chờ).
// Người dùng bật "giảm chuyển động" của hệ điều hành → mọi thứ đứng yên.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { MONO, STATUS } from '../overviewShared';
import { StatusDeviceEnum } from '../../../enums';
import { pointOnRoute, ROUTE_PATH, TWIN_H, TWIN_IMG, TWIN_W } from './twinLayout';
import { planTwin, TwinItem } from './twinPlan';
import { deviceTitle } from './twinTypes';
import type { TwinState } from './useTwin';

/** Màu theo mockup Digital Twin: hoạt động xanh lá, cảnh báo (SC;BD) vàng, dừng xám. Dùng cho vạch trạng thái, danh sách và thanh chú thích. */
export const TWIN_STATUS_COLOR: Record<string, string> = {
    [StatusDeviceEnum.IN_USE]: '#22c55e',
    [StatusDeviceEnum.MAINTENANCE]: '#facc15',
    [StatusDeviceEnum.AVAILABLE]: '#9ca3af',
    [StatusDeviceEnum.RETIRED]: '#4b5563',
};
export const twinColor = (status: string) => TWIN_STATUS_COLOR[status] ?? '#9ca3af';

const LAP_S = 90; // một vòng quanh moong của xe chạy liên tục (giây)
const CYCLE_S = 110; // một chu kỳ (đứng xúc + chạy vòng) của xe phục vụ máy xúc (giây)
const EDGE = '#1b1b1b';
const BODY = '#f2b705'; // vàng máy công trình
const BODY_DARK = '#b88a00';
const GLASS = '#a9d6ff';
const TIRE = '#111827';
const SCALE_ACTIVE = 1;
const SCALE_IDLE = 0.78;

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

/* ───────── Hình xe / máy (nhìn ngang, hướng sang phải, vẽ theo px màn hình, tâm ở (0,0) — gốc toạ độ nằm giữa thân xe) ───────── */

/** Xe tải tự đổ cỡ lớn (CAT 777…): thùng vát, cabin phía trước, bốn bánh to (hai bánh nhìn thấy). */
function TruckArt() {
    return (
        <g stroke={EDGE} strokeWidth={0.8} strokeLinejoin="round">
            <rect x={-15} y={-1} width={29} height={3.4} rx={1} fill="#4b5563" />
            <path d="M-16 -10 L-1 -10 L3 -2 L-16 -2 Z" fill={BODY} />
            <path d="M-16 -10 L-1 -10 L-0.2 -8.4 L-16 -8.4 Z" fill={BODY_DARK} stroke="none" />
            <rect x={2} y={-8.6} width={8.6} height={7.6} rx={1.4} fill={BODY} />
            <rect x={5} y={-7.6} width={4.6} height={3.4} rx={0.6} fill={GLASS} />
            <rect x={10.6} y={-4} width={4.4} height={3.4} rx={0.8} fill={BODY} />
            <circle cx={-8.5} cy={3.6} r={5} fill={TIRE} />
            <circle cx={-8.5} cy={3.6} r={2} fill="#9ca3af" />
            <circle cx={8} cy={3.6} r={5} fill={TIRE} />
            <circle cx={8} cy={3.6} r={2} fill="#9ca3af" />
        </g>
    );
}

/** Máy xúc thuỷ lực: xích, thân, cabin, đối trọng, cần + tay + gầu (cần/tay/gầu quay quanh khớp ở thân khi `anim`). */
function ExcavatorArt({ anim, ph }: { anim: boolean; ph: number }) {
    return (
        <g stroke={EDGE} strokeWidth={0.8} strokeLinejoin="round" strokeLinecap="round">
            <rect x={-15} y={2} width={25} height={6} rx={3} fill="#1f2937" />
            <circle cx={-11} cy={5} r={2} fill="#9ca3af" />
            <circle cx={6} cy={5} r={2} fill="#9ca3af" />
            <rect x={-12} y={-7} width={17} height={9.5} rx={1.6} fill={BODY} />
            <rect x={-15} y={-5.5} width={4} height={7} rx={1} fill={BODY_DARK} />
            <rect x={-1} y={-13} width={8} height={7} rx={1.2} fill={BODY} />
            <rect x={1} y={-12} width={4.6} height={4} rx={0.6} fill={GLASS} />
            <g transform="translate(4 -5)">
                <g>
                    {anim && <animateTransform attributeName="transform" type="rotate" values="-14 0 0;12 0 0;-14 0 0" dur="2.2s" begin={`-${(ph * 2.2).toFixed(2)}s`} repeatCount="indefinite" />}
                    <polyline points="0,0 11,-11 21,-4" fill="none" stroke={EDGE} strokeWidth={4.4} />
                    <polyline points="0,0 11,-11 21,-4" fill="none" stroke={BODY} strokeWidth={3} />
                    <path d="M21 -4 L27 -1 L25 4 L19 2.4 Z" fill={BODY_DARK} />
                </g>
            </g>
        </g>
    );
}

/** Máy khoan xoay cóc: xích, cabin, tháp (mast) cao, cần khoan đi xuống / lên trong tháp khi `anim`. */
function DrillArt({ anim, ph }: { anim: boolean; ph: number }) {
    return (
        <g stroke={EDGE} strokeWidth={0.8} strokeLinejoin="round">
            <rect x={-13} y={3} width={26} height={5.5} rx={2.7} fill="#1f2937" />
            <rect x={-12} y={-4} width={14} height={7.5} rx={1.5} fill={BODY} />
            <rect x={-10} y={-3} width={5} height={3.5} rx={0.6} fill={GLASS} />
            <rect x={3} y={-27} width={4.4} height={31} rx={0.8} fill="#6b7280" />
            <rect x={2} y={-27} width={6.4} height={2.2} rx={0.6} fill={BODY_DARK} />
            <g>
                {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0 13;0 0" dur="1.4s" begin={`-${(ph * 1.4).toFixed(2)}s`} repeatCount="indefinite" />}
                <rect x={4.2} y={-24} width={2} height={20} fill="#e5e7eb" stroke="none" />
                <rect x={2.4} y={-24} width={5.6} height={4} rx={0.8} fill={BODY} />
                <path d="M3.4 -4 L7 -4 L5.2 0 Z" fill="#fff" />
            </g>
        </g>
    );
}

/** Máy gạt (dozer): xích, thân, cabin, ống xả, lưỡi gạt phía trước (rung nhẹ khi `anim`). */
function DozerArt({ anim, ph }: { anim: boolean; ph: number }) {
    return (
        <g stroke={EDGE} strokeWidth={0.8} strokeLinejoin="round">
            {anim && <animateTransform attributeName="transform" type="translate" values="0 0;0.9 0.5;0 0;-0.9 -0.5;0 0" dur="0.45s" begin={`-${(ph * 0.45).toFixed(2)}s`} repeatCount="indefinite" />}
            <rect x={-14} y={1.5} width={24} height={6.5} rx={3.2} fill="#1f2937" />
            <circle cx={-10} cy={4.8} r={1.9} fill="#9ca3af" />
            <circle cx={6} cy={4.8} r={1.9} fill="#9ca3af" />
            <rect x={-11} y={-6} width={17} height={8} rx={1.5} fill={BODY} />
            <rect x={-8} y={-11} width={8} height={6} rx={1} fill={BODY} />
            <rect x={-6.4} y={-10} width={4.6} height={3.2} rx={0.5} fill={GLASS} />
            <rect x={-12.5} y={-11} width={1.8} height={6} rx={0.6} fill="#374151" />
            <path d="M8 -3 L14 -3 L14.5 8 L7.5 8 Z" fill="#9ca3af" />
            <path d="M10 -6 L14 -3 L10 -3 Z" fill={BODY_DARK} />
        </g>
    );
}

/** Chiều cao (px, so với tâm hình) tới đỉnh từng loại xe — biển số đặt ngay phía trên. */
const PLATE_Y: Record<string, number> = { truck: -15, excavator: -22, drill: -32, dozer: -17 };

/** Biển chữ nhật nhỏ ghi số xe (biển số, không có thì mã thiết bị) trên đầu xe. */
function Plate({ text, y }: { text: string; y: number }) {
    const w = Math.max(18, text.length * 5.1 + 6);
    return (
        <g transform={`translate(0 ${y})`} pointerEvents="none">
            <rect x={-w / 2} y={-10} width={w} height={10.5} rx={2} fill="rgba(255,255,255,.96)" stroke="#111827" strokeWidth={0.9} />
            <text y={-2.2} fill="#111827" fontSize={8.2} fontWeight="800" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

/** Hình của một mục (kèm vạch trạng thái dưới chân). */
function Vehicle({ it, anim }: { it: TwinItem; anim: boolean }) {
    const { d } = it;
    const ph = (d.id.charCodeAt(d.id.length - 1) % 10) / 10;
    const idle = it.kind === 'idle';
    const s = idle ? SCALE_IDLE : SCALE_ACTIVE;
    const art =
        d.group === 'truck' ? <TruckArt /> : d.group === 'excavator' ? <ExcavatorArt anim={anim && !idle} ph={ph} /> : d.group === 'drill' ? <DrillArt anim={anim && !idle} ph={ph} /> : <DozerArt anim={anim && !idle} ph={ph} />;
    return (
        <g>
            <g transform={`scale(${s})`} opacity={idle ? 0.88 : 1}>
                {art}
                <rect x={-12} y={9.5} width={24} height={2.6} rx={1.3} fill={twinColor(d.deviceStatus)} stroke="rgba(6,12,20,.9)" strokeWidth={0.7} />
            </g>
            {/* Xe đỗ ở bãi (hàng trăm chiếc, chồng lên nhau) không hiện biển — chọn xe thì nhãn nổi hiện số xe */}
            {!idle && <Plate text={deviceTitle(d)} y={PLATE_Y[d.group] ?? -16} />}
        </g>
    );
}

/** Vòng nhấp nháy + nhãn của thiết bị đang chọn (đi theo thiết bị kể cả khi nó chạy). */
function Selection({ d }: { d: TwinItem['d'] }) {
    const color = twinColor(d.deviceStatus);
    const text = deviceTitle(d);
    const w = text.length * 7.4 + 16;
    return (
        <g pointerEvents="none">
            <circle r={18} fill="none" stroke={color} strokeWidth={1.8} opacity={0.9}>
                <animate attributeName="r" values="14;26" dur="1.6s" repeatCount="indefinite" />
                <animate attributeName="opacity" values=".95;0" dur="1.6s" repeatCount="indefinite" />
            </circle>
            <ellipse cx={0} cy={0} rx={21} ry={14} fill="none" stroke="#fff" strokeWidth={1.8} />
            <g transform={`translate(${-w / 2} -50)`}>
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

    // Thứ tự vẽ: xe đỗ trước, rồi máy làm việc, xe chạy sau cùng để không bị che
    const ordered = useMemo(() => {
        const rank = (i: TwinItem) => (i.kind === 'idle' ? 0 : i.kind === 'work' ? 1 : i.kind === 'shuttle' ? 2 : 3);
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

                {ordered.map((it) => {
                    const { d } = it;
                    const sel = d.id === selId;
                    const anim = !reduce;
                    const title = <title>{`${deviceTitle(d)}${d.department ? ` · ${d.department.code}` : ''}`}</title>;
                    const inner = (
                        <g transform={`scale(${k})`}>
                            <ellipse rx={18} ry={14} fill="transparent" />
                            <Vehicle it={it} anim={anim} />
                            {sel && <Selection d={d} />}
                        </g>
                    );
                    const click = { onClick: () => select(d.id), style: { cursor: 'pointer' } as const };
                    if (anim && it.kind === 'run') {
                        // Chạy liên tục quanh moong; begin âm → mọi xe đã ở giữa vòng ngay khi mở màn hình
                        return (
                            <g key={d.id} {...click}>
                                {title}
                                <animateMotion path={ROUTE_PATH} dur={`${LAP_S}s`} begin={`-${(it.t * LAP_S).toFixed(2)}s`} repeatCount="indefinite" />
                                {inner}
                            </g>
                        );
                    }
                    if (anim && it.kind === 'shuttle' && it.path) {
                        // Chu kỳ: đứng cạnh máy xúc (~30%) → chạy một vòng quanh moong → quay lại chỗ đứng (keyPoints giữ nguyên ở hai đầu path)
                        return (
                            <g key={d.id} {...click}>
                                {title}
                                <animateMotion
                                    path={it.path}
                                    dur={`${CYCLE_S}s`}
                                    begin={`-${(it.t * CYCLE_S).toFixed(2)}s`}
                                    repeatCount="indefinite"
                                    calcMode="linear"
                                    keyPoints="0;0;1;1"
                                    keyTimes="0;0.3;0.93;1"
                                />
                                {inner}
                            </g>
                        );
                    }
                    const at = it.kind === 'run' ? pointOnRoute(it.t) : it.at; // giảm chuyển động: đứng yên
                    return (
                        <g key={d.id} transform={`translate(${at.x} ${at.y})`} {...click}>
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
