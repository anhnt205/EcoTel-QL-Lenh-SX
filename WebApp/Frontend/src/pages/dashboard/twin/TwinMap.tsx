// Bản đồ Digital Twin: ảnh mỏ + hình xe/máy chuyển động tượng trưng (chưa có GPS) theo mô phỏng thời gian trong twinSim.
//  - máy xúc đang hoạt động có thẻ thông tin: đang xúc xe nào, xe nào chờ nhận tải; xe được xúc đứng sát máy, xe chờ xếp hàng, xe đã đầy chạy đi rồi quay lại;
//  - xe hoạt động không thuộc máy xúc nào chạy liên tục quanh moong; máy khoan hoạt động thụt cần khoan lên xuống;
//  - thiết bị không hoạt động nằm trong khung "Bãi tập kết / Kho thiết bị" (SC;BD có vạch vàng).
// Vị trí xe được đặt trực tiếp lên phần tử SVG mỗi khung hình (không qua React) để chạy mượt khi có hàng trăm xe; React chỉ vẽ lại khi có xe đổi giai đoạn.
// Bấm vào xe/máy/thẻ để xem chi tiết ở sidebar phải. Người dùng bật "giảm chuyển động" của hệ điều hành → mọi thứ đứng yên.
import { useEffect, useMemo, useRef, useState } from 'react';
import { Box, Typography } from '@mui/material';
import { MONO } from '../overviewShared';
import { StatusDeviceEnum } from '../../../enums';
import { PARKING_AREA, parkingLayout, ROUTE_PATH, TWIN_H, TWIN_IMG, TWIN_W } from './twinLayout';
import { TwinItem } from './twinPlan';
import { cyclePath, cycleTruckAt, Phase, Placed, runTruckAt, simTime } from './twinSim';
import { ART_BOTTOM, ART_TOP, ARM_REST, DozerArt, DrillArt, ExcavatorArt, heapTransform, TruckArt, TwinDefs } from './twinArt';
import { deviceTitle, TwinDevice } from './twinTypes';
import { useSimSnapshot, type TwinState } from './useTwin';

/** Màu theo trạng thái thiết bị (danh sách, vạch trạng thái của thiết bị ở kho). */
export const TWIN_STATUS_COLOR: Record<string, string> = {
    [StatusDeviceEnum.IN_USE]: '#22c55e',
    [StatusDeviceEnum.MAINTENANCE]: '#facc15',
    [StatusDeviceEnum.AVAILABLE]: '#9ca3af',
    [StatusDeviceEnum.RETIRED]: '#4b5563',
};
export const twinColor = (status: string) => TWIN_STATUS_COLOR[status] ?? '#9ca3af';

/** Màu hoạt động (thanh chú thích dưới bản đồ): đang xúc xanh lá, đang vận chuyển xanh lơ, đang khoan xanh dương, chờ nhận tải trắng, dừng/kho xám, bảo dưỡng vàng. */
export const ACT = { load: '#22c55e', haul: '#22d3ee', drill: '#3b82f6', wait: '#e5e7eb', idle: '#9ca3af', maint: '#facc15' };
export const PHASE_COLOR: Record<Phase, string> = { loading: ACT.load, hauling: ACT.haul, running: ACT.haul, waiting: ACT.wait };
export const PHASE_LABEL: Record<Phase, string> = { loading: 'Đang được xúc', hauling: 'Đang vận chuyển', running: 'Đang vận chuyển', waiting: 'Chờ nhận tải' };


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

/** Biển số đặt ngay phía trên đỉnh hình (ART_TOP) cộng một khoảng nhỏ. */
const plateY = (group: string) => (ART_TOP[group] ?? -18) - 2;

/** Biển chữ nhật nhỏ ghi số xe (biển số, không có thì mã thiết bị) trên đầu xe; viền theo màu giai đoạn. */
function Plate({ text, y, stroke = '#111827' }: { text: string; y: number; stroke?: string }) {
    const w = Math.max(18, text.length * 4.7 + 6);
    return (
        <g transform={`translate(0 ${y})`} pointerEvents="none">
            <rect x={-w / 2} y={-10} width={w} height={10.5} rx={2} fill="rgba(255,255,255,.96)" stroke={stroke} strokeWidth={stroke === '#111827' ? 0.9 : 1.6} />
            <text y={-2.2} fill="#111827" fontSize={7.7} fontWeight="800" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

/** Nhãn nhỏ dạng viên thuốc (ví dụ "Đang vận chuyển") phía trên biển số. */
function Chip({ text, y, color }: { text: string; y: number; color: string }) {
    const w = text.length * 5 + 14;
    return (
        <g transform={`translate(0 ${y})`} pointerEvents="none">
            <rect x={-w / 2} y={-11} width={w} height={11} rx={5.5} fill="rgba(6,24,40,.9)" stroke={color} strokeWidth={1} />
            <text y={-2.8} fill="#e0f2fe" fontSize={7.6} fontWeight="700" textAnchor="middle" fontFamily={MONO}>
                {text}
            </text>
        </g>
    );
}

interface VehicleProps {
    d: TwinDevice;
    /** màu vạch trạng thái dưới chân */
    color: string;
    /** tỉ lệ hình (xe ở kho nhỏ hơn) */
    s?: number;
    anim: boolean;
    plate?: { text: string; stroke?: string } | null;
    flipRef?: (el: SVGGElement | null) => void;
    armRef?: (el: SVGGElement | null) => void;
    heapRef?: (el: SVGPathElement | null) => void;
    flip?: boolean;
}

/** Hình của một thiết bị kèm vạch trạng thái dưới chân và biển số trên đầu. */
function Vehicle({ d, color, s = 1, anim, plate, flipRef, armRef, heapRef, flip }: VehicleProps) {
    const ph = (d.id.charCodeAt(d.id.length - 1) % 10) / 10;
    const noArm = () => undefined;
    const art =
        d.group === 'truck' ? <TruckArt heapRef={heapRef} /> : d.group === 'excavator' ? <ExcavatorArt armRef={armRef ?? noArm} /> : d.group === 'drill' ? <DrillArt anim={anim} ph={ph} /> : <DozerArt anim={anim} ph={ph} />;
    return (
        <g>
            <g transform={`scale(${s})`}>
                <g ref={flipRef} transform={flip ? 'scale(-1 1)' : undefined}>
                    {art}
                </g>
                <rect x={-13} y={ART_BOTTOM + 0.5} width={26} height={2.8} rx={1.4} fill={color} stroke="rgba(6,12,20,.9)" strokeWidth={0.7} />
            </g>
            {plate && <Plate text={plate.text} y={plateY(d.group) * s} stroke={plate.stroke} />}
        </g>
    );
}

/** Vòng nhấp nháy + nhãn của thiết bị đang chọn (đi theo thiết bị kể cả khi nó chạy). */
function Selection({ d }: { d: TwinDevice }) {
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
            <g transform={`translate(${-w / 2} -56)`}>
                <rect width={w} height={20} rx={5} fill="rgba(6,20,40,.92)" stroke="#38bdf8" strokeWidth={1.4} />
                <text x={w / 2} y={14} fill="#fff" fontSize={12} fontWeight="700" textAnchor="middle">
                    {text}
                </text>
            </g>
        </g>
    );
}

/** Thẻ thông tin trên đầu máy xúc đang hoạt động: đang xúc xe nào, xe nào chờ nhận tải. */
function ExCard({ d, q, titleOf }: { d: TwinDevice; q?: { loading: string | null; waiting: string[] }; titleOf: (id: string) => string }) {
    const lines: { t: string; c: string; b?: boolean }[] = [];
    const state = q ? (q.loading ? 'Đang xúc' : 'Chờ xe') : 'Hoạt động';
    lines.push({ t: `${deviceTitle(d)} · ${state}`, c: q && q.loading ? ACT.load : '#fde68a', b: true });
    if (!q) lines.push({ t: 'Chưa gán xe theo lệnh', c: '#cbd5e1' });
    else if (q.loading) lines.push({ t: `Xúc: ${titleOf(q.loading)}`, c: '#e2e8f0' });
    else lines.push({ t: 'Chưa có xe vào xúc', c: '#cbd5e1' });
    if (q && q.waiting.length) lines.push({ t: `Chờ: ${q.waiting.slice(0, 2).map(titleOf).join(', ')}${q.waiting.length > 2 ? ` +${q.waiting.length - 2}` : ''}`, c: '#e2e8f0' });
    const w = Math.max(104, Math.max(...lines.map((l) => l.t.length)) * 5.6 + 22);
    const h = 7 + lines.length * 12;
    return (
        <g pointerEvents="all" style={{ cursor: 'pointer' }}>
            <path d="M0 -22 L0 -34" stroke="#38bdf8" strokeWidth={1.2} />
            <g transform={`translate(-16 ${-34 - h})`}>
                <rect width={w} height={h} rx={5} fill="rgba(6,24,40,.9)" stroke={q && q.loading ? ACT.load : '#38bdf8'} strokeWidth={1.3} />
                <circle cx={9} cy={13} r={3.4} fill={q && q.loading ? ACT.load : ACT.wait} />
                {lines.map((l, i) => (
                    <text key={i} x={i === 0 ? 16 : 9} y={15.5 + i * 12} fill={l.c} fontSize={9.4} fontWeight={l.b ? 800 : 500} fontFamily={MONO}>
                        {l.t}
                    </text>
                ))}
            </g>
        </g>
    );
}

/** Nhãn trên đầu máy khoan đang khoan: tên máy + mũi tên lên xuống. */
function DrillTag({ d }: { d: TwinDevice }) {
    const text = `${deviceTitle(d)} · Đang khoan`;
    const w = text.length * 5.6 + 28;
    return (
        <g transform="translate(0 -36)" pointerEvents="all" style={{ cursor: 'pointer' }}>
            <rect x={-w / 2} y={-14} width={w} height={14} rx={7} fill="rgba(6,24,40,.9)" stroke={ACT.drill} strokeWidth={1.2} />
            <text x={-w / 2 + 8} y={-4} fill="#e0f2fe" fontSize={8.6} fontWeight="700" fontFamily={MONO}>
                {text}
            </text>
            <g transform={`translate(${w / 2 - 9} -7)`} fill={ACT.drill}>
                <animateTransform attributeName="transform" additive="sum" type="translate" values="0 -1.6;0 1.6;0 -1.6" dur="1.1s" repeatCount="indefinite" />
                <path d="M0 -5 L2.6 -1.6 L-2.6 -1.6 Z" />
                <path d="M0 5 L2.6 1.6 L-2.6 1.6 Z" />
            </g>
        </g>
    );
}

const IDLE_RANK = (it: TwinItem) => (it.d.deviceStatus === StatusDeviceEnum.MAINTENANCE ? 0 : it.d.deviceStatus === StatusDeviceEnum.AVAILABLE ? 1 : 2);
const GROUP_RANK: Record<string, number> = { excavator: 0, drill: 1, dozer: 2, truck: 3 };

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

    const { all, plan, selected, select } = twin;
    const items = plan.items;
    const snap = useSimSnapshot(plan);
    // Hình xe, biển số và thẻ vẽ theo px "hình vẽ"; màn nhỏ thì thu nhỏ tới 72% cho đỡ chồng chéo. k = px ảnh / px hình vẽ
    const u = Math.min(1, Math.max(0.72, scale / 0.9));
    const k = u / scale;
    const selId = selected?.id;
    const titleOf = useMemo(() => {
        const m = new Map(all.map((d) => [d.id, deviceTitle(d)]));
        return (id: string) => m.get(id) ?? id;
    }, [all]);

    // Đường đi của từng chu kỳ phụ thuộc cỡ màn hình (khoảng cách hàng xe tính theo px màn hình)
    const paths = useMemo(() => new Map(plan.cycles.map((c) => [c.exId, cyclePath(c, k)])), [plan, k]);

    // Bãi tập kết / kho thiết bị: thiết bị không hoạt động, SC;BD xếp trước
    const idle = useMemo(
        () => items.filter((i) => i.kind === 'idle').sort((a, b) => IDLE_RANK(a) - IDLE_RANK(b) || (GROUP_RANK[a.d.group] ?? 9) - (GROUP_RANK[b.d.group] ?? 9) || deviceTitle(a.d).localeCompare(deviceTitle(b.d))),
        [items],
    );
    const GRID = { dx: 84, dy: 40 }; // lề trong khung (px ảnh): bên trái là nhà kho, bên trên là dòng tiêu đề
    const lot = useMemo(
        () => parkingLayout(idle.length, (PARKING_AREA.w - GRID.dx - 6) / k, (PARKING_AREA.h - GRID.dy - 6) / k),
        [idle.length, k], // eslint-disable-line react-hooks/exhaustive-deps
    );
    const lotItems = useMemo(() => {
        const shown = idle.slice(0, lot.shown);
        const sel = idle.find((i) => i.d.id === selId);
        if (sel && !shown.includes(sel) && shown.length) shown[shown.length - 1] = sel; // thiết bị đang chọn luôn hiện
        return shown;
    }, [idle, lot.shown, selId]);

    const placedOf = (it: TwinItem, T: number): Placed => (it.kind === 'run' || !it.cycle ? runTruckAt(it.d.id, T) : cycleTruckAt(it.cycle.c, it.cycle.i, T, paths.get(it.cycle.c.exId)!, k));
    const movers = useMemo(() => items.filter((i) => i.kind === 'run' || i.kind === 'cycle'), [items]);
    // Vài xe có nhãn "Đang vận chuyển" (chỉ hiện khi xe đó đang chạy) — chọn cố định theo mã để không nhảy nhãn
    const chipIds = useMemo(() => new Set([...movers].sort((a, b) => a.d.id.localeCompare(b.d.id)).filter((_, i) => i % Math.max(1, Math.floor(movers.length / 5)) === 0).slice(0, 5).map((m) => m.d.id)), [movers]);

    // Vòng lặp khung hình: đặt vị trí + chiều quay của xe, góc cần máy xúc (đọc dữ liệu mới nhất qua ref)
    const live = useRef({ movers, placedOf, snap });
    live.current = { movers, placedOf, snap };
    const posRefs = useRef(new Map<string, SVGGElement | null>());
    const flipRefs = useRef(new Map<string, SVGGElement | null>());
    const armRefs = useRef(new Map<string, SVGGElement | null>());
    const heapRefs = useRef(new Map<string, SVGPathElement | null>());
    useEffect(() => {
        if (reduce) return;
        let raf = 0;
        let last = 0;
        const frame = (ts: number) => {
            raf = requestAnimationFrame(frame);
            if (ts - last < 33) return; // ~30 khung/giây là đủ mượt
            last = ts;
            const T = simTime();
            const { movers: ms, placedOf: place, snap: sn } = live.current;
            ms.forEach((it) => {
                const pos = posRefs.current.get(it.d.id);
                if (!pos) return;
                const p = place(it, T);
                pos.setAttribute('transform', `translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`);
                flipRefs.current.get(it.d.id)?.setAttribute('transform', p.flip ? 'scale(-1 1)' : '');
                heapRefs.current.get(it.d.id)?.setAttribute('transform', heapTransform(p.load));
            });
            armRefs.current.forEach((el, id) => {
                if (!el) return;
                const loading = !!sn.byExcavator[id]?.loading;
                const ph = (id.charCodeAt(id.length - 1) % 10) / 10;
                const ang = loading ? -16 + 28 * (0.5 + 0.5 * Math.sin(2 * Math.PI * (T / 2.6 + ph))) : ARM_REST;
                el.setAttribute('transform', `rotate(${(ang * 0.1).toFixed(2)} 0 ${ART_BOTTOM})`); // ảnh máy xúc cố định: chỉ nhún nhẹ khi đang xúc
            });
        };
        raf = requestAnimationFrame(frame);
        return () => cancelAnimationFrame(raf);
    }, [reduce]);

    const T0 = simTime();
    const anim = !reduce;
    const A = PARKING_AREA;
    const nMaint = idle.filter((i) => i.d.deviceStatus === StatusDeviceEnum.MAINTENANCE).length;
    const click = (id: string) => ({ onClick: () => select(id), style: { cursor: 'pointer' } as const });
    const title = (d: TwinDevice) => <title>{`${deviceTitle(d)}${d.department ? ` · ${d.department.code}` : ''}`}</title>;
    const work = items.filter((i) => i.kind === 'work');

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
                <TwinDefs />
                <image href={TWIN_IMG} x="0" y="0" width={TWIN_W} height={TWIN_H} />
                <path d={ROUTE_PATH} fill="none" stroke="rgba(34,211,238,.35)" strokeWidth={1.4 * k} strokeDasharray={`${6 * k} ${8 * k}`} pointerEvents="none">
                    {anim && <animate attributeName="stroke-dashoffset" values={`0;${-28 * k}`} dur="1.6s" repeatCount="indefinite" />}
                </path>

                {/* Bãi tập kết / kho thiết bị */}
                <g pointerEvents="none">
                    <rect x={A.x} y={A.y} width={A.w} height={A.h} rx={10 * k} fill="rgba(7,16,28,.8)" stroke="rgba(56,189,248,.6)" strokeWidth={1.2 * k} strokeDasharray={`${5 * k} ${4 * k}`} />
                    <g transform={`translate(${A.x + 10} ${A.y + 62})`}>
                        <rect width={62} height={50} rx={2} fill="#94a3b8" stroke="#0f172a" strokeWidth={1} />
                        <path d="M-5 0 L31 -20 L67 0 Z" fill="#475569" stroke="#0f172a" strokeWidth={1} />
                        <rect x={9} y={20} width={20} height={30} fill="#334155" />
                        <rect x={36} y={14} width={20} height={14} fill="#bae6fd" opacity={0.85} />
                    </g>
                    <g transform={`translate(${A.x + 10} ${A.y + 6}) scale(${k})`}>
                        <text y={12} fill="#e0f2fe" fontSize={11.5} fontWeight="800" fontFamily={MONO}>
                            BÃI TẬP KẾT / KHO THIẾT BỊ
                        </text>
                        <text x={0} y={25} fill="#94a3b8" fontSize={9.5} fontFamily={MONO}>
                            {idle.length} thiết bị không hoạt động{nMaint ? ` · ${nMaint} bảo dưỡng` : ''}
                        </text>
                    </g>
                    {lot.hidden > 0 && (
                        <g transform={`translate(${A.x + A.w - 8} ${A.y + A.h - 5}) scale(${k})`}>
                            <text textAnchor="end" fill="#fde68a" fontSize={9.5} fontWeight="700" fontFamily={MONO}>
                                +{lot.hidden} thiết bị khác (xem danh sách bên trái)
                            </text>
                        </g>
                    )}
                </g>

                {/* Thiết bị ở kho */}
                {lotItems.map((it, i) => {
                    const pt = lot.pts[i];
                    if (!pt) return null;
                    const { d } = it;
                    const x = A.x + GRID.dx + pt.x * k;
                    const y = A.y + GRID.dy + pt.y * k;
                    const maint = d.deviceStatus === StatusDeviceEnum.MAINTENANCE;
                    const showPlate = lot.s >= 0.7 && idle.length <= 28;
                    return (
                        <g key={d.id} transform={`translate(${x} ${y})`} {...click(d.id)}>
                            {title(d)}
                            <g transform={`scale(${k})`}>
                                <ellipse rx={20} ry={14} fill="transparent" />
                                <Vehicle d={d} color={maint ? ACT.maint : ACT.idle} s={lot.s} anim={false} plate={showPlate ? { text: deviceTitle(d) } : null} />
                                {d.id === selId && <Selection d={d} />}
                            </g>
                        </g>
                    );
                })}

                {/* Vòng đánh dấu khu xúc quanh máy xúc đang hoạt động */}
                {work
                    .filter((i) => i.d.group === 'excavator')
                    .map((it) => (
                        <g key={`zone-${it.d.id}`} transform={`translate(${it.at.x} ${it.at.y}) scale(${k})`} pointerEvents="none">
                            <rect x={-30} y={-28} width={192} height={58} rx={29} fill="rgba(34,211,238,.1)" stroke="rgba(34,211,238,.75)" strokeWidth={1.2} strokeDasharray="5 4" />
                        </g>
                    ))}

                {/* Máy xúc / khoan / gạt đang hoạt động */}
                {work.map((it) => {
                    const { d } = it;
                    const q = d.group === 'excavator' ? snap.byExcavator[d.id] : undefined;
                    const color = d.group === 'excavator' ? (q?.loading ? ACT.load : ACT.wait) : d.group === 'drill' ? ACT.drill : ACT.load;
                    const tagged = d.group === 'excavator' || d.group === 'drill';
                    return (
                        <g key={d.id} transform={`translate(${it.at.x} ${it.at.y})`} {...click(d.id)}>
                            {title(d)}
                            <g transform={`scale(${k})`}>
                                <ellipse rx={24} ry={16} fill="transparent" />
                                <Vehicle d={d} color={color} anim={anim} plate={tagged ? null : { text: deviceTitle(d) }} armRef={(el) => void (el ? armRefs.current.set(d.id, el) : armRefs.current.delete(d.id))} />
                                {d.id === selId && <Selection d={d} />}
                            </g>
                        </g>
                    );
                })}

                {/* Xe chạy / xe theo chu kỳ của máy xúc (vị trí do vòng lặp khung hình cập nhật) */}
                {movers.map((it) => {
                    const { d } = it;
                    const p = placedOf(it, T0);
                    const phase: Phase = snap.phase[d.id] ?? 'running';
                    const color = PHASE_COLOR[phase];
                    const chip = chipIds.has(d.id) && (phase === 'hauling' || phase === 'running');
                    return (
                        <g
                            key={d.id}
                            ref={(el) => void (el ? posRefs.current.set(d.id, el) : posRefs.current.delete(d.id))}
                            transform={`translate(${p.x.toFixed(1)} ${p.y.toFixed(1)})`}
                            {...click(d.id)}
                        >
                            {title(d)}
                            <g transform={`scale(${k})`}>
                                <ellipse rx={24} ry={16} fill="transparent" />
                                <Vehicle
                                    d={d}
                                    color={color}
                                    anim={anim}
                                    flip={p.flip}
                                    flipRef={(el) => void (el ? flipRefs.current.set(d.id, el) : flipRefs.current.delete(d.id))}
                                    heapRef={(el) => void (el ? heapRefs.current.set(d.id, el) : heapRefs.current.delete(d.id))}
                                    plate={{ text: deviceTitle(d), stroke: color }}
                                />
                                {chip && <Chip text="Đang vận chuyển" y={-25} color={ACT.haul} />}
                                {d.id === selId && <Selection d={d} />}
                            </g>
                        </g>
                    );
                })}

                {/* Thẻ thông tin máy xúc + nhãn máy khoan */}
                {work.map((it) => {
                    const { d } = it;
                    if (d.group !== 'excavator' && d.group !== 'drill') return null;
                    return (
                        <g key={`tag-${d.id}`} transform={`translate(${it.at.x} ${it.at.y}) scale(${k})`} onClick={() => select(d.id)}>
                            {d.group === 'excavator' ? <ExCard d={d} q={snap.byExcavator[d.id]} titleOf={titleOf} /> : <DrillTag d={d} />}
                        </g>
                    );
                })}
            </svg>

            <Legend twin={twin} snap={snap} />
        </Box>
    );
}

/** Thanh chú thích dưới ảnh: màu = giai đoạn hoạt động, số = số thiết bị; bấm để ẩn/hiện nhóm trạng thái tương ứng. */
function Legend({ twin, snap }: { twin: TwinState; snap: ReturnType<typeof useSimSnapshot> }) {
    const { statuses, toggleStatus, plan } = twin;
    const items = plan.items;
    const c = useMemo(() => {
        const q = Object.values(snap.byExcavator);
        return {
            load: q.filter((x) => x.loading).length,
            haul: items.filter((i) => i.kind === 'run' || snap.phase[i.d.id] === 'hauling').length,
            drill: items.filter((i) => i.kind === 'work' && i.d.group === 'drill').length,
            wait: q.reduce((s, x) => s + x.waiting.length, 0),
            idle: items.filter((i) => i.kind === 'idle' && i.d.deviceStatus !== StatusDeviceEnum.MAINTENANCE).length,
            maint: items.filter((i) => i.kind === 'idle' && i.d.deviceStatus === StatusDeviceEnum.MAINTENANCE).length,
        };
    }, [items, snap]);
    const rows: { label: string; hint: string; color: string; n: number; status: string }[] = [
        { label: 'Đang xúc', hint: 'máy xúc – đang tải', color: ACT.load, n: c.load, status: StatusDeviceEnum.IN_USE },
        { label: 'Đang vận chuyển', hint: 'xe tải – di chuyển', color: ACT.haul, n: c.haul, status: StatusDeviceEnum.IN_USE },
        { label: 'Đang khoan', hint: 'máy khoan – khoan', color: ACT.drill, n: c.drill, status: StatusDeviceEnum.IN_USE },
        { label: 'Chờ nhận tải', hint: 'xe tải – xếp hàng', color: ACT.wait, n: c.wait, status: StatusDeviceEnum.IN_USE },
        { label: 'Dừng / kho', hint: 'thiết bị đỗ ở kho', color: ACT.idle, n: c.idle, status: StatusDeviceEnum.AVAILABLE },
        { label: 'Bảo dưỡng', hint: 'đang sửa chữa, bảo trì', color: ACT.maint, n: c.maint, status: StatusDeviceEnum.MAINTENANCE },
    ];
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
            <Box sx={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 0.75, px: 1, py: 0.5, borderRadius: '8px', bgcolor: 'rgba(6,16,28,.86)', border: '1px solid rgba(56,189,248,.35)' }}>
                <Typography sx={{ fontFamily: MONO, fontSize: 11, color: '#7dd3fc', alignSelf: 'center', letterSpacing: 0.8 }}>CHÚ GIẢI</Typography>
                {rows.map((r) => {
                    const on = statuses.includes(r.status);
                    return (
                        <Box
                            key={r.label}
                            role="button"
                            aria-pressed={on}
                            onClick={() => toggleStatus(r.status)}
                            title={`${r.hint} — bấm để ${on ? 'ẩn' : 'hiện'}`}
                            sx={{ display: 'flex', alignItems: 'center', gap: 0.6, cursor: 'pointer', px: 0.75, borderRadius: '5px', opacity: on ? 1 : 0.45, '&:hover': { bgcolor: 'rgba(255,255,255,.1)' } }}
                        >
                            <Box sx={{ width: 10, height: 10, borderRadius: '50%', bgcolor: r.color, boxShadow: `0 0 6px ${r.color}` }} />
                            <Typography sx={{ fontFamily: MONO, fontSize: 12, color: '#e5e7eb', whiteSpace: 'nowrap' }}>
                                {r.label} <b>{r.n}</b>
                            </Typography>
                        </Box>
                    );
                })}
            </Box>
            <Typography sx={{ fontFamily: MONO, fontSize: 10.5, color: 'rgba(229,231,235,.8)', textShadow: '0 1px 3px #000', textAlign: 'center' }}>
                Ai xúc / chờ / chạy lấy theo lệnh điều hành trong ngày; vị trí và chuyển động mang tính mô phỏng, chưa có GPS
            </Typography>
        </Box>
    );
}
